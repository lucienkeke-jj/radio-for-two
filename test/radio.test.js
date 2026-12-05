import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Radio, RadioError } from '../server/radio.js';
import { makeMusic } from '../server/music.js';
import { callTool, toolDefs } from '../server/tools.js';
import { EPISODE } from '../server/host.js';

const names = { station: 'Test FM', host: 'Claude', listener: 'Mia' };
const tick = () => new Promise((r) => setTimeout(r, 30));

function setup({ answer } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radio-'));
  const musicDir = path.join(dir, 'music'); fs.mkdirSync(musicDir);
  fs.writeFileSync(path.join(musicDir, 'Moon River - Audrey Hepburn.mp3'), 'x');
  const calls = [], events = [];
  const host = {
    provider: 'fake', model: 'fake',
    async ask(system, ctx, user) {
      calls.push({ system, ctx, user });
      if (/\[Letter\]/.test(user)) return { out: answer || { title: '', items: [{ kind: 'talk', text: 'Got it, Mia.', song: '', secs: 0 }, { kind: 'song', text: '', song: 'M1', secs: 0 }] } };
      return { out: { title: 'First night', items: [
        { kind: 'talk', text: 'Hello.', song: '', secs: 0 },
        { kind: 'song', text: '', song: 'M1', secs: 0 },
        { kind: 'song', text: '', song: 'Nowhere Song', secs: 0 },   // 找不到：跳过
        { kind: 'silence', text: '', song: '', secs: 99 },          // 太长：截到 12
        { kind: 'talk', text: 'Bye.', song: '', secs: 0 },
      ] } };
    },
  };
  const voice = { name: 'fake', speak: async (t) => Buffer.alloc(16000 * t.length) };
  const radio = new Radio({ dataDir: path.join(dir, 'data'), musicDir, personaFile: path.join(dir, 'persona.md'), host, voice,
    music: makeMusic({}, musicDir), names, tz: 'Asia/Tokyo', dailyLimit: 2, notify: (e) => events.push(e) });
  return { radio, calls, events, dir };
}

async function ready(radio, id) {
  for (let i = 0; i < 50 && radio.store.ep(id).state === 'making'; i++) await tick();
  return radio.store.ep(id);
}

test('an episode is built: talk becomes audio, unknown songs are dropped, silence is capped', async () => {
  const { radio, calls } = setup();
  const e = radio.start();
  assert.equal((await ready(radio, e.id)).state, 'ready');
  const items = radio.store.items(e.id);
  assert.deepEqual(items.map((i) => i.kind), ['talk', 'song', 'silence', 'talk']);
  assert.ok(items[0].audio && fs.existsSync(path.join(radio.audioDir, items[0].audio)));
  assert.deepEqual(items[1].song, { src: 'file', id: 'Moon River - Audrey Hepburn.mp3', title: 'Moon River', artist: 'Audrey Hepburn' });
  assert.equal(items[2].secs, 12);
  assert.match(calls[0].ctx, /M1 Moon River - Audrey Hepburn/);
  assert.match(calls[0].system, /only say what the persona and notes actually contain/);
});

test('only one episode at a time, and a daily limit', async () => {
  const { radio } = setup();
  const a = radio.start();
  assert.throws(() => radio.start(), RadioError);
  await ready(radio, a.id);
  radio.start(); await ready(radio, a.id + 1);
  assert.throws(() => radio.start(), /Daily limit/);
});

test('a letter during the show is answered right after the current segment', async () => {
  const { radio, calls } = setup();
  const e = radio.start(); await ready(radio, e.id);
  const before = radio.store.items(e.id);
  const r = radio.letter({ text: 'Play something for the rain', ep: e.id, seq: before[1].seq });
  assert.equal(r.live, true);
  for (let i = 0; i < 50 && !radio.store.data.letters[0].read_at; i++) await tick();
  const after = radio.store.items(e.id);
  assert.equal(after.length, before.length + 2);
  assert.equal(after[2].text, 'Got it, Mia.');
  assert.equal(after[2].letter, r.id);
  assert.ok(after[2].seq > before[1].seq && after[3].seq < before[2].seq);
  assert.equal(calls[1].ctx, calls[0].ctx, 'same frozen context, so the prompt cache can be read');
  assert.match(calls[1].user, /▶ Song: Moon River/);
});

test('a letter while nothing is on waits for the next episode', async () => {
  const { radio, calls } = setup();
  const r = radio.letter({ text: 'Long day today.' });
  assert.equal(r.live, false);
  const e = radio.start(); await ready(radio, e.id);
  assert.match(calls[0].user, /Long day today\./);
  assert.ok(radio.store.data.letters[0].read_at);
  assert.equal(radio.store.data.letters[0].ep, e.id);
});

test('finishing an episode fires one webhook event with songs and letters', async () => {
  const { radio, events } = setup();
  const e = radio.start(); await ready(radio, e.id);
  radio.pos(e.id, { pos: 2 });
  assert.equal(radio.store.ep(e.id).pos, 2);
  radio.pos(e.id, { pos: 0, done: true });
  radio.pos(e.id, { pos: 0, done: true });
  assert.equal(events.filter((x) => x.kind === 'done').length, 1);
  assert.deepEqual(events[0].songs, ['Moon River - Audrey Hepburn']);
});

test('secret recording only when switched on, at the hour, and after the last one was heard', async () => {
  const { radio } = setup();
  const hour = +new Date().toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', hour12: false });
  radio.tickSecret(hour);
  assert.equal(radio.store.data.eps.length, 0, 'off by default');
  radio.setSecret(true);
  radio.tickSecret((hour + 1) % 24);
  assert.equal(radio.store.data.eps.length, 0, 'wrong hour');
  radio.tickSecret(hour);
  const e = radio.store.data.eps[0]; assert.ok(e?.secret);
  await ready(radio, e.id);
  radio.tickSecret(hour);
  assert.equal(radio.store.data.eps.length, 1, 'last one not heard yet');
});

test('MCP tools: notes reach the host, recent shows what was on air', async () => {
  const { radio, calls } = setup();
  assert.deepEqual(toolDefs(names).map((t) => t.name), ['radio_note', 'radio_recent']);
  await callTool('radio_note', { text: 'Mia had a job interview today.' }, { radio });
  const e = radio.start(); await ready(radio, e.id);
  assert.match(calls[0].ctx, /from your chat self\): Mia had a job interview today\./);
  radio.letter({ text: 'thank you' });
  radio.pos(e.id, { pos: 1 });
  const [out] = await callTool('radio_recent', {}, { radio });
  assert.match(out.text, /N°1 "First night"/);
  assert.match(out.text, /Songs: Moon River - Audrey Hepburn/);
  assert.match(out.text, /Host said:\n  - Hello\./);
});

test('the episode schema is strict enough for OpenAI structured outputs', () => {
  const walk = (s) => {
    if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(walk); }
    if (s.type === 'array') walk(s.items);
  };
  walk(EPISODE);
});

test('a failed build is marked failed and does not block the next one', async () => {
  const { radio } = setup();
  radio.host.ask = async () => { throw new Error('boom'); };
  const e = radio.start();
  const x = await ready(radio, e.id);
  assert.equal(x.state, 'failed'); assert.equal(x.error, 'boom');
  assert.doesNotThrow(() => radio.start());
});

test('NetEase: search finds a song, the play link is fetched later and switched to https', async () => {
  const http = await import('node:http');
  const seen = [];
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); seen.push(u);
    res.setHeader('Content-Type', 'application/json');
    if (u.pathname === '/cloudsearch') return res.end(JSON.stringify({ result: { songs: [{ id: 186016, name: '晴天', ar: [{ name: '周杰伦' }], dt: 269000 }] } }));
    if (u.pathname === '/song/url/v1') return res.end(JSON.stringify({ data: [{ url: 'http://m701.music.126.net/x.mp3' }] }));
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const m = makeMusic({ NETEASE_API: `http://127.0.0.1:${srv.address().port}/`, NETEASE_COOKIE: 'MUSIC_U=abc', NETEASE_REAL_IP: '116.25.146.177' }, '/nonexistent');
    assert.deepEqual(await m.find('晴天 周杰伦'), { src: 'netease', id: '186016', title: '晴天', artist: '周杰伦', secs: 269 });
    assert.equal(await m.neteaseUrl('186016'), 'https://m701.music.126.net/x.mp3');
    assert.equal(seen[0].searchParams.get('keywords'), '晴天 周杰伦');
    assert.equal(seen[1].searchParams.get('cookie'), 'MUSIC_U=abc');
    assert.equal(seen[1].searchParams.get('realIP'), '116.25.146.177');
    assert.equal(await m.find('M1'), null, 'no library folder');
  } finally { srv.close(); }
});

test('Gemini / Grok / DeepSeek / Kimi: preset key, falls back to json_object when json_schema is rejected, reads fenced JSON', async () => {
  const { makeHost, parseJson } = await import('../server/host.js');
  const http = await import('node:http');
  const seen = [];
  const ep = { title: 'Rain', items: [{ kind: 'talk', text: 'Hi.', song: '', secs: 0 }] };
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const body = JSON.parse(b); seen.push({ auth: req.headers.authorization, path: req.url, body });
      res.setHeader('Content-Type', 'application/json');
      if (body.response_format?.type === 'json_schema') { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: 'json_schema not supported' } })); }
      res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '```json\n' + JSON.stringify(ep) + '\n```' } }] }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const host = makeHost({ HOST_PROVIDER: 'gemini', HOST_MODEL: 'gemini-x', GEMINI_API_KEY: 'g-key', HOST_BASE_URL: `http://127.0.0.1:${srv.address().port}/` });
    assert.deepEqual((await host.ask('sys', 'ctx', 'go')).out, ep);
    assert.equal(seen[0].path, '/chat/completions');
    assert.equal(seen[0].auth, 'Bearer g-key');
    assert.equal(seen[0].body.max_tokens, 8000);
    assert.equal(seen[1].body.response_format.type, 'json_object');
    assert.match(seen[1].body.messages[0].content, /JSON schema/);
    await host.ask('sys', 'ctx', 'again');
    assert.equal(seen.length, 3, 'remembers the fallback, no second 400');
    const ds = makeHost({ HOST_PROVIDER: 'deepseek', HOST_MODEL: 'deepseek-x', DEEPSEEK_API_KEY: 'd', HOST_BASE_URL: `http://127.0.0.1:${srv.address().port}` });
    await ds.ask('s', 'c', 'u');
    assert.equal(seen[3].body.response_format.type, 'json_object', 'DeepSeek starts with json_object');
  } finally { srv.close(); }
  assert.throws(() => makeHost({ HOST_PROVIDER: 'kimi', MOONSHOT_API_KEY: 'k' }), /HOST_MODEL/);
  assert.throws(() => makeHost({ HOST_PROVIDER: 'grok', HOST_MODEL: 'g' }), /XAI_API_KEY/);
  assert.throws(() => makeHost({ HOST_PROVIDER: 'bard' }), /Unknown HOST_PROVIDER/);
  assert.deepEqual(parseJson('Sure! {"a":1} hope you like it'), { a: 1 });
});

test('voice: nothing set means words only; browser only when asked; a real voice wins', async () => {
  const { makeVoice, browserVoice } = await import('../server/voice.js');
  const pick = (env) => { const v = makeVoice(env); return v ? v.name : browserVoice(env, v) ? 'browser' : 'none'; };
  assert.equal(pick({}), 'none');
  assert.equal(pick({ VOICE_PROVIDER: 'browser' }), 'browser');
  assert.equal(pick({ VOICE_PROVIDER: 'none' }), 'none');
  assert.equal(pick({ VOICE_PROVIDER: 'browser', ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' }), 'browser');
  assert.equal(pick({ ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' }), 'elevenlabs');
  assert.equal(pick({ VOICE_PROVIDER: 'openai', OPENAI_API_KEY: 'k' }), 'openai');
});

test('MiniMax voice: posts to t2a_v2 with the voice id, turns the hex audio into bytes, reports API errors', async () => {
  const http = await import('node:http');
  const { makeVoice } = await import('../server/voice.js');
  let seen = null, fail = false;
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(b) };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(fail ? { base_resp: { status_code: 1004, status_msg: 'authorized error' } } : { data: { audio: Buffer.from('ID3fake').toString('hex') }, base_resp: { status_code: 0, status_msg: 'success' } }));
    });
  });
  await new Promise((r) => srv.listen(0, r));
  try {
    const v = makeVoice({ MINIMAX_API_KEY: 'mm', MINIMAX_VOICE_ID: 'my_voice', MINIMAX_BASE_URL: `http://127.0.0.1:${srv.address().port}` });
    assert.equal(v.name, 'minimax');
    const buf = await v.speak('晚上好。');
    assert.equal(buf.toString(), 'ID3fake');
    assert.equal(seen.url, '/v1/t2a_v2');
    assert.equal(seen.auth, 'Bearer mm');
    assert.equal(seen.body.voice_setting.voice_id, 'my_voice');
    assert.equal(seen.body.text, '晚上好。');
    fail = true;
    await assert.rejects(v.speak('x'), /authorized error/);
    // ElevenLabs 和 MiniMax 都填了：默认 ElevenLabs，VOICE_PROVIDER=minimax 就用 MiniMax
    assert.equal(makeVoice({ MINIMAX_API_KEY: 'mm', ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' }).name, 'elevenlabs');
    assert.equal(makeVoice({ MINIMAX_API_KEY: 'mm', ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v', VOICE_PROVIDER: 'minimax' }).name, 'minimax');
  } finally { srv.close(); }
});

test('delivery tags: the host is taught the tags its voice understands; the voice hears them, the page does not', async () => {
  const { brief } = await import('../server/host.js');
  const b = (voice) => brief({ name: 'FM', listener: 'Mia', music: 'x', voice });
  assert.match(b('elevenlabs-tags'), /\[pause\]/);
  assert.match(b('minimax'), /<#0\.5#>/);
  assert.doesNotMatch(b('minimax'), /\(sighs\)/);
  assert.match(b('minimax-tags'), /\(sighs\)/);
  assert.doesNotMatch(b('plain'), /\[pause\]|<#/);
  assert.match(b('plain'), /no brackets,/);

  const { radio } = setup();
  const heard = [];
  radio.voice = { name: 'elevenlabs', style: 'elevenlabs-tags', speak: async (t) => { heard.push(t); return Buffer.alloc(16000); } };
  assert.match(radio.system(), /\[exhales softly\]/);
  const out = await radio.realize([{ kind: 'talk', text: '能听到吗？[pause] 晚上好。<#0.5#>(sighs)辛苦了。' }, { kind: 'talk', text: '[pause]' }]);
  assert.equal(heard[0], '能听到吗？[pause] 晚上好。<#0.5#>(sighs)辛苦了。');
  assert.equal(out.length, 1);                      // 只剩提示、没有字的那段不要
  assert.equal(out[0].text, '能听到吗？晚上好。辛苦了。');
});
