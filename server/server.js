// radio-for-two · 一个小服务：磁带页面 + API + 给 AI 的 MCP。Node 22+。
// One small server: the cassette page, its API, and an MCP endpoint for your AI. Node 22+.
//
//   npm install      （只装一个：Claude 官方 SDK / one dependency: the official Claude SDK）
//   npm start
//
// 两把钥匙 / two keys:
//   HUMAN_KEY  人在页面上输一次，之后记在 cookie 里       — typed once on the page, then kept in a cookie
//   AI_KEY     给 AI 的 MCP 用（Bearer，或者 /mcp/<AI_KEY>） — for your AI's MCP connection
// 没设的话第一次启动自动生成，存在 data/keys.json，打印在终端里。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Radio, RadioError } from './radio.js';
import { makeHost } from './host.js';
import { makeVoice, browserVoice } from './voice.js';
import { makeMusic } from './music.js';
import { toolDefs, callTool } from './tools.js';

const env = process.env;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.resolve(ROOT, env.RADIO_DATA || 'data');
const MUSIC = path.resolve(ROOT, env.RADIO_MUSIC || 'music');
const WEB = path.join(ROOT, 'web');
const PORT = +(env.PORT || 8025);
const HOST = env.HOST || '127.0.0.1';
const NAMES = { station: env.STATION_NAME || 'Late Night Radio', host: env.HOST_NAME || 'Claude', listener: env.LISTENER_NAME || 'you' };
const WEBHOOK = env.RADIO_WEBHOOK || '';
fs.mkdirSync(DATA, { recursive: true });

// ── 钥匙 ──
function loadKeys() {
  const f = path.join(DATA, 'keys.json');
  const saved = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  const keys = { human: env.HUMAN_KEY || saved.human, ai: env.AI_KEY || saved.ai };
  let made = false;
  for (const r of ['human', 'ai']) if (!keys[r]) { keys[r] = crypto.randomBytes(18).toString('base64url'); made = true; }
  if (made) {
    fs.writeFileSync(f, JSON.stringify(keys, null, 1), { mode: 0o600 });
    console.log(`\n  新钥匙已生成 / new keys saved to ${f}\n    HUMAN_KEY = ${keys.human}\n    AI_KEY    = ${keys.ai}\n`);
  }
  if (keys.human === keys.ai) throw new Error('HUMAN_KEY and AI_KEY must differ');
  return keys;
}
const KEYS = loadKeys();
const COOKIE = crypto.createHash('sha256').update('radio-cookie:' + KEYS.human).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ── 有事往外发一声（可选）：她听完一期、偷偷录好了一期。可以接到你们的聊天里。
// Optional webhook: fires when an episode is finished or a secret one is ready.
function notify(ev) {
  console.log(new Date().toISOString(), '[radio]', ev.kind, 'N°' + ev.ep, ev.title || '');
  if (!WEBHOOK) return;
  fetch(WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: NAMES.station, ...ev }) }).catch((e) => console.warn('webhook:', e.message));
}

const host = makeHost(env), voice = makeVoice(env), music = makeMusic(env, MUSIC);
const BROWSER_VOICE = browserVoice(env, voice);
const radio = new Radio({
  dataDir: DATA, musicDir: MUSIC, personaFile: path.resolve(ROOT, env.PERSONA_FILE || 'persona.md'),
  host, voice, spoken: !!voice || BROWSER_VOICE, music, names: NAMES, tz: env.RADIO_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone,
  dailyLimit: +(env.DAILY_LIMIT || 6), notify,
});
const SECRET_HOUR = +(env.SECRET_HOUR ?? 1);
setInterval(() => radio.tickSecret(SECRET_HOUR), 10 * 60 * 1000);

// ── 小工具 ──
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac' };
function send(res, code, body, headers = {}) {
  const raw = typeof body === 'string';
  res.writeHead(code, { 'Content-Type': raw ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(raw ? body : JSON.stringify(body));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > 1024 * 1024) { reject(new RadioError('Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const b = Buffer.concat(chunks); resolve(b.length ? JSON.parse(b) : {}); } catch { reject(new RadioError('Bad JSON')); } });
    req.on('error', reject);
  });
}
const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
const isHuman = (req) => same(cookies(req).radio || '', COOKIE);
const bearer = (req) => (/^Bearer\s+(.+)$/i.exec(req.headers.authorization || '') || [])[1] || '';
const isAi = (req, pathKey) => same(bearer(req) || pathKey || '', KEYS.ai);

// 音频要支持 Range（iPhone 的 Safari 不给 Range 就不肯放）
function serveFile(req, res, file, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'not found');
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let start = m[1] ? +m[1] : st.size - +m[2], end = m[1] && m[2] ? +m[2] : st.size - 1;
      if (start >= st.size || start > end) return send(res, 416, '', { 'Content-Range': `bytes */${st.size}` });
      end = Math.min(end, st.size - 1);
      res.writeHead(206, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': cache });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  });
}

// ── MCP（JSON-RPC over HTTP，一问一答）──
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
async function rpc(msg) {
  const { id, method, params = {} } = msg || {};
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (id === undefined || id === null) return null;
  if (method === 'initialize') return ok({
    protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
    capabilities: { tools: {} }, serverInfo: { name: 'radio-for-two', version: '1.0.0' },
    instructions: `"${NAMES.station}" is a late-night radio where another instance of you hosts for ${NAMES.listener}. Leave notes with radio_note so the host knows what is going on; read radio_recent when ${NAMES.listener} talks about the radio.`,
  });
  if (method === 'ping') return ok({});
  if (method === 'resources/list') return ok({ resources: [] });
  if (method === 'resources/templates/list') return ok({ resourceTemplates: [] });
  if (method === 'prompts/list') return ok({ prompts: [] });
  if (method === 'tools/list') return ok({ tools: toolDefs(NAMES) });
  if (method === 'tools/call') {
    try { return ok({ content: await callTool(params.name, params.arguments || {}, { radio }) }); }
    catch (e) { return ok({ content: [{ type: 'text', text: e.message }], isError: true }); }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } };
}

// ── 路由 ──
async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  const m = /^\/mcp(?:\/([\w-]+))?\/?$/.exec(p);
  if (m) {
    if (!isAi(req, m[1])) return send(res, 401, { error: 'bad key' });
    if (req.method !== 'POST') return send(res, 405, '', { Allow: 'POST' });
    const body = await readJson(req);
    if (Array.isArray(body)) { const out = (await Promise.all(body.map(rpc))).filter(Boolean); return out.length ? send(res, 200, out) : send(res, 202, ''); }
    const out = await rpc(body);
    return out ? send(res, 200, out) : send(res, 202, '');
  }

  if (p === '/api/login' && req.method === 'POST') {
    const { key } = await readJson(req);
    if (!same(key || '', KEYS.human)) return send(res, 401, { error: 'Wrong key / 钥匙不对' });
    const secure = req.headers['x-forwarded-proto'] === 'https' || env.COOKIE_SECURE === '1' ? '; Secure' : '';
    return send(res, 200, { ok: true }, { 'Set-Cookie': `radio=${COOKIE}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${90 * 86400}${secure}` });
  }

  // 声音和歌：登录了才给
  const media = /^\/media\/(talk|music)\/(.+)$/.exec(p);
  if (media) {
    if (!isHuman(req)) return send(res, 401, 'login');
    const dir = media[1] === 'talk' ? radio.audioDir : MUSIC;
    const file = path.resolve(dir, decodeURIComponent(media[2]));
    if (!file.startsWith(dir + path.sep)) return send(res, 404, 'not found');
    return serveFile(req, res, file, 'private, max-age=86400');
  }

  if (p.startsWith('/api/')) {
    if (!isHuman(req)) return send(res, 401, { error: 'login' });
    const body = req.method === 'POST' ? await readJson(req) : {};
    if (p === '/api/radio' && req.method === 'GET') return send(res, 200, { ...radio.overview(), names: NAMES, voice: !!voice, browserVoice: BROWSER_VOICE ? { name: env.BROWSER_VOICE || '', rate: +(env.BROWSER_VOICE_RATE || 0.95) } : null, sources: music.sources, model: host.model });
    if (p === '/api/start' && req.method === 'POST') return send(res, 200, radio.start());
    const ep = /^\/api\/ep\/(\d+)(\/pos)?$/.exec(p);
    if (ep && !ep[2] && req.method === 'GET') return send(res, 200, radio.episode(ep[1]));
    if (ep && ep[2] && req.method === 'POST') return send(res, 200, radio.pos(ep[1], body));
    if (p === '/api/letter' && req.method === 'POST') return send(res, 200, radio.letter(body));
    if (p === '/api/note' && req.method === 'POST') return send(res, 200, radio.note(body.text, 'human'));
    if (p === '/api/settings' && req.method === 'POST') return send(res, 200, radio.setSecret(body.secret));
    if (p === '/api/netease-url' && req.method === 'GET') {
      try { return send(res, 200, { url: await music.neteaseUrl(url.searchParams.get('id')) }); }
      catch (e) { return send(res, 200, { url: null, error: e.message }); }
    }
    return send(res, 404, { error: 'not found' });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '');
  const rel = p === '/' ? 'index.html' : decodeURIComponent(p).replace(/^\/+/, '');
  const file = path.resolve(WEB, rel);
  if (!file.startsWith(WEB + path.sep)) return send(res, 404, 'not found');
  return serveFile(req, res, file, rel === 'index.html' ? 'no-cache' : 'public, max-age=3600');
}

http.createServer((req, res) => {
  route(req, res).catch((e) => {
    if (e instanceof RadioError) return send(res, 400, { error: e.message });
    console.error(e); send(res, 500, { error: 'server error' });
  });
}).listen(PORT, HOST, () => {
  console.log(`radio-for-two · http://${HOST}:${PORT}  "${NAMES.station}" · host: ${host.provider}/${host.model} · voice: ${voice?.name || (BROWSER_VOICE ? 'browser' : 'none')} · music: ${music.sources.join(', ') || 'none'}`);
  console.log(`  MCP: POST http://${HOST}:${PORT}/mcp  (Authorization: Bearer AI_KEY, or /mcp/<AI_KEY>)`);
});
