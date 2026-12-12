# DomTak.ai Official MCP Server (`domtak-mcp-server`)

Connect any MCP-compatible AI agent (**Antigravity, Gemini CLI, Claude Desktop, Cursor, OpenAI Agents**) directly to **DomTak.ai** for Creators, Studios, and Admin operations.

## 1. Creator / Studio Configuration (`mcpServers`)
Generate your `X-DomTak-API-Key` inside **DomTak Pro Studio → Content, Comments & API**, then paste this into your AI agent's MCP config:

```json
{
  "mcpServers": {
    "domtak": {
      "command": "node",
      "args": ["/Users/mohdismail/.gemini/antigravity/scratch/ai-music-platform/mcp/domtak-mcp-server.js"],
      "env": {
        "DOMTAK_API_URL": "http://localhost:4000",
        "DOMTAK_API_KEY": "dtk_live_YOUR_CREATOR_API_KEY"
      }
    }
  }
}
```

## 2. Admin Copilot Configuration (Adds Resend Mail & Replies Tools)
Add `DOMTAK_ADMIN_TOKEN` (your Admin JWT token) in `env` to unlock `domtak_admin_list_emails` and `domtak_admin_send_email`.

## 3. Available Tools
- `domtak_list_content` / `domtak_edit_content` / `domtak_delete_content`
- `domtak_list_comments` / `domtak_reply_comment` / `domtak_moderate_comment`
- `domtak_list_custom_requests`
- `domtak_list_characters`
- `domtak_get_analytics`
- *(Admin Mode)* `domtak_admin_list_emails` / `domtak_admin_send_email`
