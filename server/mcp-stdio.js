#!/usr/bin/env node
// 给只认 stdio 的 MCP 客户端（Claude Desktop / Claude Code 本地配置）用的小桥：把消息转给 server.js 的 /mcp。
// A tiny stdio → HTTP bridge for MCP clients that only speak stdio.
//
//   RADIO_URL=http://127.0.0.1:8025 AI_KEY=... node server/mcp-stdio.js
import readline from 'node:readline';

const BASE = (process.env.RADIO_URL || 'http://127.0.0.1:8025').replace(/\/+$/, '');
const KEY = process.env.AI_KEY;
if (!KEY) { console.error('AI_KEY is required'); process.exit(1); }

const rl = readline.createInterface({ input: process.stdin });
let chain = Promise.resolve();
rl.on('line', (line) => { chain = chain.then(() => handle(line)); });   // 按顺序一条一条转 / one at a time, in order

async function handle(line) {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  try {
    const r = await fetch(BASE + '/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(msg) });
    if (r.status === 202) return;
    process.stdout.write(JSON.stringify(await r.json()) + '\n');
  } catch (e) {
    if (msg.id != null) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: 'radio server unreachable: ' + e.message } }) + '\n');
  }
}
