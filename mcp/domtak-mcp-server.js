#!/usr/bin/env node
/**
 * DomTak.ai Official Model Context Protocol (MCP) Server
 * Supports:
 *  - Creators & Production Studios (via DOMTAK_API_KEY = X-DomTak-API-Key)
 *  - Admin Copilot Mode (via DOMTAK_ADMIN_TOKEN = Bearer JWT)
 *
 * Transport: Standard MCP JSON-RPC 2.0 over stdio (zero external dependencies)
 * Compatible with: Antigravity, Gemini CLI, Claude Desktop, Cursor, and any MCP client.
 */

import readline from 'readline';

const BASE_URL = (process.env.DOMTAK_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
const CREATOR_API_KEY = (process.env.DOMTAK_API_KEY || '').trim();
const ADMIN_TOKEN = (process.env.DOMTAK_ADMIN_TOKEN || '').trim();

const TOOLS = [
  {
    name: 'domtak_list_content',
    description: 'List all audio and video releases for this Creator or Studio on DomTak.ai (includes hashtags, visibility, schedule, COPPA flag, plays, likes).',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'domtak_edit_content',
    description: 'Edit a release on DomTak.ai: title, description, hashtags, lyrics, visibility (public|unlisted|private|scheduled), scheduledAt, commentsEnabled, or isMadeForKids.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Track/Release ID' },
        title: { type: 'string' },
        description: { type: 'string' },
        hashtags: { type: 'string', description: 'Space-separated hashtags e.g. #DomTak #ArabicPop' },
        lyrics: { type: 'string' },
        visibility: { type: 'string', enum: ['public', 'unlisted', 'private', 'scheduled'] },
        scheduledAt: { type: 'string', description: 'ISO 8601 date for scheduled release' },
        commentsEnabled: { type: 'boolean' },
        isMadeForKids: { type: 'boolean' }
      }
    }
  },
  {
    name: 'domtak_delete_content',
    description: 'Delete a release from DomTak.ai by ID.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } }
    }
  },
  {
    name: 'domtak_list_comments',
    description: 'Fetch all fan comments and threaded replies across all audio and video releases.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'domtak_reply_comment',
    description: 'Post an official verified Creator or Studio reply to a fan comment.',
    inputSchema: {
      type: 'object',
      required: ['commentId', 'body'],
      properties: {
        commentId: { type: 'string', description: 'ID of the fan comment to reply to' },
        body: { type: 'string', description: 'Official reply text (Arabic or English)' },
        authorName: { type: 'string', description: 'Optional display name override' }
      }
    }
  },
  {
    name: 'domtak_moderate_comment',
    description: 'Pin/unpin or hide/unhide a fan comment.',
    inputSchema: {
      type: 'object',
      required: ['commentId'],
      properties: {
        commentId: { type: 'string' },
        isPinned: { type: 'boolean' },
        isHidden: { type: 'boolean' }
      }
    }
  },
  {
    name: 'domtak_list_custom_requests',
    description: 'List incoming fan custom gift requests ($50 song, $100 video greeting, $200 song + music video).',
    inputSchema: {
      type: 'object',
      properties: {
        artistId: { type: 'string', description: 'Optional Artist ID filter' }
      }
    }
  },
  {
    name: 'domtak_list_characters',
    description: 'List saved CINA Studio Character Identities and their call names.',
    inputSchema: {
      type: 'object',
      properties: {
        artistId: { type: 'string', description: 'Optional Artist ID filter' }
      }
    }
  },
  {
    name: 'domtak_get_analytics',
    description: 'Fetch live audience analytics (Video views, Audio plays, Car Mode streams, top countries).',
    inputSchema: { type: 'object', properties: {} }
  }
];

if (ADMIN_TOKEN) {
  TOOLS.push(
    {
      name: 'domtak_admin_list_emails',
      description: '[Admin] List DomTak-only inbound and outbound Resend emails.',
      inputSchema: { type: 'object', properties: {} }
    },
    {
      name: 'domtak_admin_send_email',
      description: '[Admin] Send a branded DomTak AR/EN email or reply via Resend.',
      inputSchema: {
        type: 'object',
        required: ['to', 'subject', 'text'],
        properties: {
          to: { type: 'string' },
          subject: { type: 'string' },
          text: { type: 'string' },
          inReplyTo: { type: 'string' }
        }
      }
    }
  );
}

async function apiRequest(path, { method = 'GET', body = null, useAdmin = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (useAdmin && ADMIN_TOKEN) {
    headers.Authorization = `Bearer ${ADMIN_TOKEN}`;
  } else if (CREATOR_API_KEY) {
    headers['X-DomTak-API-Key'] = CREATOR_API_KEY;
  } else if (ADMIN_TOKEN) {
    headers.Authorization = `Bearer ${ADMIN_TOKEN}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let parsed = text;
  try { parsed = JSON.parse(text); } catch { /* raw text */ }
  if (!res.ok) {
    throw new Error(`DomTak API ${res.status}: ${typeof parsed === 'string' ? parsed : JSON.stringify(parsed)}`);
  }
  return parsed;
}

async function callTool(name, args = {}) {
  switch (name) {
    case 'domtak_list_content':
      return apiRequest('/api/v1/creator/content');
    case 'domtak_edit_content': {
      const { id, ...patch } = args;
      return apiRequest(`/api/v1/creator/content/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
    }
    case 'domtak_delete_content':
      return apiRequest(`/api/v1/creator/content/${encodeURIComponent(args.id)}`, { method: 'DELETE' });
    case 'domtak_list_comments':
      return apiRequest('/api/v1/creator/comments');
    case 'domtak_reply_comment':
      return apiRequest(`/api/v1/creator/comments/${encodeURIComponent(args.commentId)}/reply`, {
        method: 'POST',
        body: { body: args.body, authorName: args.authorName }
      });
    case 'domtak_moderate_comment':
      return apiRequest(`/api/v1/creator/comments/${encodeURIComponent(args.commentId)}`, {
        method: 'PATCH',
        body: { isPinned: args.isPinned, isHidden: args.isHidden }
      });
    case 'domtak_list_custom_requests': {
      const qs = args.artistId ? `?artistId=${encodeURIComponent(args.artistId)}` : '';
      return apiRequest(`/api/custom-requests${qs}`);
    }
    case 'domtak_list_characters': {
      const qs = args.artistId ? `?artistId=${encodeURIComponent(args.artistId)}` : '';
      return apiRequest(`/api/lora/jobs${qs}`);
    }
    case 'domtak_get_analytics':
      return apiRequest('/api/creator/analytics');
    case 'domtak_admin_list_emails':
      return apiRequest('/api/admin/emails', { useAdmin: true });
    case 'domtak_admin_send_email':
      return apiRequest('/api/admin/emails/send', {
        method: 'POST',
        useAdmin: true,
        body: { to: args.to, subject: args.subject, text: args.text, inReplyTo: args.inReplyTo }
      });
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  const { id, method, params } = req;

  if (method === 'notifications/initialized') return;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'domtak-mcp-server', version: '1.0.0' }
      }
    });
    return;
  }

  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }

  if (method === 'tools/call') {
    try {
      const data = await callTool(params?.name, params?.arguments || {});
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }]
        }
      });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }]
        }
      });
    }
    return;
  }

  if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
