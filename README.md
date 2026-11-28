# NovaToken MCP Server

[![npm version](https://img.shields.io/badge/version-1.0-blue)](https://github.com/ZHAIGUILIN/novatoken-mcp) [![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

MCP server for [NovaToken](https://novatoken.dev) — a unified **DeepSeek API, Kimi API, Qwen API and GLM API** through one OpenAI-compatible key, callable from Claude Code, Claude Desktop, Cursor, Cline, Windsurf or any MCP client. Pay by credit card in USD — **no Chinese phone number or Alipay required**.

No dependencies. Node 18+. Works over stdio.

> **Why NovaToken?** One key and one endpoint for four Chinese LLM families, billed per actual model with no routing fee. $1 free on signup, $5 usage packs, no subscription, balance never expires. [Compare with OpenRouter →](https://novatoken.dev/nova-token-vs-openrouter)

## Why

If you use an MCP-capable agent, this server gives it cheap, card-payable access to four open model families through one key — instead of wiring a separate provider per model:

| Model id | Best for |
| --- | --- |
| `auto` | Let NovaToken route each request; billed at the chosen model's rate |
| `deepseek-ai/DeepSeek-V4-Flash` | Reasoning, long documents, 1M context; cached input at $0.006/1M |
| `moonshotai/Kimi-K2.7-Code` | Agentic coding, whole-repo refactors, 262K context |
| `zai-org/GLM-5.3-Flash` | Fast chat, drafting, everyday automation |
| `Qwen/Qwen2.5-7B-Instruct` | Quick edits, renaming, high-volume light tasks |

$1 free usage on signup, $5 minimum after that, no subscription — [get a key](https://api.novatoken.dev/keys).

## Install

No build step, no `npm install`:

```bash
# run straight from GitHub (no clone, no install)
NOVATOKEN_API_KEY=sk-... npx -y github:ZHAIGUILIN/novatoken-mcp

# or clone and run
git clone https://github.com/ZHAIGUILIN/novatoken-mcp
cd novatoken-mcp
NOVATOKEN_API_KEY=sk-... node index.js
```

## Configure your MCP client

### Claude Code

```bash
claude mcp add novatoken --env NOVATOKEN_API_KEY=sk-your-key -- node /absolute/path/to/index.js
```

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "novatoken": {
      "command": "npx",
      "args": ["-y", "github:ZHAIGUILIN/novatoken-mcp"],
      "env": { "NOVATOKEN_API_KEY": "sk-your-key" }
    }
  }
}
```

### Cursor (`.cursor/mcp.json`) / Windsurf / Cline

```json
{
  "mcpServers": {
    "novatoken": {
      "command": "npx",
      "args": ["-y", "github:ZHAIGUILIN/novatoken-mcp"],
      "env": {
        "NOVATOKEN_API_KEY": "sk-your-key",
        "NOVATOKEN_MODEL": "deepseek-ai/DeepSeek-V4-Flash"
      }
    }
  }
}
```

## Environment variables

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NOVATOKEN_API_KEY` | yes | — | `sk-...` from https://api.novatoken.dev/keys |
| `NOVATOKEN_MODEL` | no | `auto` | Used when a tool call omits `model` |
| `NOVATOKEN_BASE_URL` | no | `https://api.novatoken.dev/v1` | Point at a proxy/gateway if needed |

## Tools

### `novatoken_chat`

Send a prompt to a model and return the reply.

```json
{
  "prompt": "Summarise this diff in two lines",
  "model": "deepseek-ai/DeepSeek-V4-Flash",
  "system": "You are a terse senior engineer",
  "max_tokens": 300,
  "temperature": 0.2
}
```

Response text includes a small footer with the actual model and token usage, so the agent can reason about cost.

### `novatoken_list_models`

Returns the model ids and one-line notes. No API call, no key needed.

## Notes

- Requests use `stream: false` — MCP tool results are single text blocks, so streaming adds nothing here.
- On `401` the error message tells you to check the key and the `/v1` suffix; on `402/quota` it points at the top-up page. Errors are returned as `isError: true` with the upstream body so the agent can recover.
- Cost control tip: lock a key to one model on the Keys page (e.g. DeepSeek-only) and use that key for this server — every agent call then has a predictable rate.

## License

MIT
