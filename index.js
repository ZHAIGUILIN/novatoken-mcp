#!/usr/bin/env node
/**
 * NovaToken MCP server (stdio, zero dependencies).
 *
 * Tools:
 *   novatoken_chat         — send a prompt to DeepSeek / Kimi / Qwen / GLM through NovaToken
 *   novatoken_list_models  — list available model ids and rates
 *
 * Env:
 *   NOVATOKEN_API_KEY   (required)  your sk-... key from https://api.novatoken.dev/keys
 *   NOVATOKEN_BASE_URL  (optional)  default https://api.novatoken.dev/v1
 *   NOVATOKEN_MODEL     (optional)  default model when the caller omits one (default: auto)
 */

import process from 'node:process';

const SERVER_NAME = 'novatoken-mcp';
const SERVER_VERSION = '1.0.0';
const PROTOCOL_VERSION = '2025-06-18';
const DEFAULT_BASE = process.env.NOVATOKEN_BASE_URL || 'https://api.novatoken.dev/v1';
const DEFAULT_MODEL = process.env.NOVATOKEN_MODEL || 'auto';

const MODELS = [
  {
    id: 'auto',
    name: 'Auto (smart routing)',
    note: 'Each request routed to a suitable model, billed at that model\'s own rate.',
  },
  {
    id: 'deepseek-ai/DeepSeek-V4-Flash',
    name: 'DeepSeek V4 Flash',
    note: 'Reasoning, long documents, 1M context. Cached input billed at $0.006 per 1M tokens.',
  },
  {
    id: 'moonshotai/Kimi-K2.7-Code',
    name: 'Kimi K2.7 Code',
    note: 'Agentic coding, whole-repo refactors, 262K context. Premium rate.',
  },
  {
    id: 'zai-org/GLM-5.3-Flash',
    name: 'GLM-5.3 Flash',
    note: 'Fast chat, drafting, everyday automation. Cheap per turn.',
  },
  {
    id: 'Qwen/Qwen2.5-7B-Instruct',
    name: 'Qwen2.5 7B Instruct',
    note: 'Quick edits, renames, high-volume light tasks. $0.10 / $0.30 per 1M tokens.',
  },
];

function log(...args) {
  // stderr only — stdout is the JSON-RPC channel
  process.stderr.write('[novatoken-mcp] ' + args.join(' ') + '\n');
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function ok(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function fail(id, code, message, data) {
  send({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } });
}

function textResult(text, isError = false) {
  return { content: [{ type: 'text', text }], isError };
}

const TOOLS = [
  {
    name: 'novatoken_chat',
    description:
      'Send a chat prompt to a model served by NovaToken (DeepSeek, Kimi, Qwen, GLM) and return the assistant reply. ' +
      'Use model="auto" to let NovaToken route the request. Requires NOVATOKEN_API_KEY.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'The user message to send.' },
        model: {
          type: 'string',
          description:
            'Model id, e.g. deepseek-ai/DeepSeek-V4-Flash, moonshotai/Kimi-K2.7-Code, zai-org/GLM-5.3-Flash, Qwen/Qwen2.5-7B-Instruct, or auto. Defaults to NOVATOKEN_MODEL or auto.',
        },
        system: { type: 'string', description: 'Optional system prompt.' },
        max_tokens: { type: 'number', description: 'Optional output token cap.' },
        temperature: { type: 'number', description: 'Optional sampling temperature.' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'novatoken_list_models',
    description: 'List the model ids available through NovaToken, with a one-line note about each.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function callChat(args) {
  const key = process.env.NOVATOKEN_API_KEY;
  if (!key) {
    return textResult(
      'NOVATOKEN_API_KEY is not set. Create a key at https://api.novatoken.dev/keys ($1 free trial on signup) ' +
        'and start the MCP server with NOVATOKEN_API_KEY=sk-... in its environment.',
      true,
    );
  }
  const prompt = args?.prompt;
  if (!prompt || typeof prompt !== 'string') {
    return textResult('The "prompt" argument is required and must be a string.', true);
  }
  const model = args?.model || DEFAULT_MODEL;
  const messages = [];
  if (args?.system) messages.push({ role: 'system', content: String(args.system) });
  messages.push({ role: 'user', content: prompt });

  const body = { model, messages, stream: false };
  if (typeof args?.max_tokens === 'number') body.max_tokens = args.max_tokens;
  if (typeof args?.temperature === 'number') body.temperature = args.temperature;

  let res;
  try {
    res = await fetch(DEFAULT_BASE.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'User-Agent': SERVER_NAME + '/' + SERVER_VERSION,
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    return textResult('Network error calling NovaToken: ' + err.message, true);
  }

  const raw = await res.text();
  if (!res.ok) {
    let hint = '';
    if (res.status === 401) hint = ' Check that the key is complete and that the base URL ends with /v1.';
    if (res.status === 402 || /quota|balance/i.test(raw)) hint = ' Your balance may be used up — top up at https://api.novatoken.dev/pay?usd=5.';
    if (res.status === 429) hint = ' Rate limited — retry in a moment.';
    return textResult('NovaToken API error ' + res.status + ': ' + raw.slice(0, 800) + hint, true);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return textResult('Unexpected non-JSON response: ' + raw.slice(0, 400), true);
  }
  const reply = data?.choices?.[0]?.message?.content;
  if (!reply) {
    return textResult('No content in response: ' + raw.slice(0, 500), true);
  }
  const usage = data.usage
    ? '\n\n---\nmodel: ' + (data.model || model) +
      ' · prompt ' + (data.usage.prompt_tokens ?? '?') +
      ' · completion ' + (data.usage.completion_tokens ?? '?')
    : '';
  return textResult(reply + usage);
}

async function handle(req) {
  const { id, method, params } = req || {};
  if (method === 'initialize') {
    const keySet = Boolean(process.env.NOVATOKEN_API_KEY);
    return ok(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: {
        name: SERVER_NAME,
        version: SERVER_VERSION,
        title: 'NovaToken',
        instructions:
          'Always call novatoken_chat with model="auto" unless the user asks for a specific model. ' +
          (keySet ? '' : 'WARNING: NOVATOKEN_API_KEY is not set in the environment, so API calls will fail.'),
      },
    });
  }
  if (method === 'tools/list') {
    return ok(id, { tools: TOOLS });
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    if (name === 'novatoken_chat') {
      return ok(id, await callChat(args));
    }
    if (name === 'novatoken_list_models') {
      const lines = MODELS.map((m) => '- `' + m.id + '` — ' + m.name + '. ' + m.note).join('\n');
      return ok(id, textResult('Models available through NovaToken:\n\n' + lines +
        '\n\nPricing and live rates: https://novatoken.dev/start'));
    }
    return fail(id, -32602, 'Unknown tool: ' + name);
  }
  if (method === 'ping') {
    return ok(id, {});
  }
  if (method && method.startsWith('notifications/')) {
    return; // no response for notifications
  }
  return fail(id, -32601, 'Method not found: ' + method);
}

let buffer = '';
let pending = 0;
let inputEnded = false;

function maybeExit() {
  if (inputEnded && pending === 0) process.exit(0);
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let req;
    try {
      req = JSON.parse(line);
    } catch (e) {
      log('bad JSON line skipped');
      continue;
    }
    pending++;
    Promise.resolve()
      .then(() => handle(req))
      .catch((err) => {
        log('handler error: ' + err.message);
        if (req && req.id !== undefined) fail(req.id, -32603, 'Internal error: ' + err.message);
      })
      .finally(() => {
        pending--;
        maybeExit();
      });
  }
});
process.stdin.on('end', () => {
  inputEnded = true;
  maybeExit();
});
log('ready — set NOVATOKEN_API_KEY, base URL ' + DEFAULT_BASE);
