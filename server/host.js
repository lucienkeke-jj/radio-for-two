// 主持人：把「他是谁 + 最近的事 + 来信」交给大模型，拿回一期节目（几段话、几首歌、几秒沉默）。
// The host: hands the persona, recent notes and letters to an LLM and gets back one episode as JSON.
//
//   HOST_PROVIDER=anthropic  （默认）Claude，用官方 SDK            — default; Claude via the official SDK
//   HOST_PROVIDER=openai | gemini | grok | deepseek | kimi
//                            都走 OpenAI 兼容接口，地址预设好了      — all through the OpenAI-compatible API, base URLs preset
//   HOST_PROVIDER=demo       不花钱，排一期示范节目（试页面用）      — free canned episode, for trying the page
import fs from 'node:fs';

const ITEM = {
  type: 'object', additionalProperties: false, required: ['kind', 'text', 'song', 'secs'],
  properties: {
    kind: { type: 'string', enum: ['talk', 'song', 'silence'] },
    text: { type: 'string', description: 'talk: what you say, as spoken words. Empty for other kinds.' },
    song: { type: 'string', description: 'song: "M3" for a song from the library, or "Title Artist" for anything else. Empty for other kinds.' },
    secs: { type: 'integer', description: 'silence: how many seconds, 3 to 12. 0 for other kinds.' },
  },
};
export const EPISODE = {
  type: 'object', additionalProperties: false, required: ['title', 'items'],
  properties: { title: { type: 'string', description: 'A name for this episode, a few words' }, items: { type: 'array', items: ITEM } },
};

// 按用的声音教主持人怎么写「能念出来的话」（12/5 试听定的：ElevenLabs 用方括号，MiniMax 用语气词和 <#秒#> 停顿，别故意放慢）
const DELIVERY = {
  'elevenlabs-tags': '- You may add a few English tags in square brackets. They are not read out; they change how you sound: [pause] [long pause] [exhales softly] [whispers]. Use [pause] instead of "..." (an ellipsis makes the words drag). Put [whispers] right before a question so it does not turn suddenly bright. Most lines need no tag.',
  minimax: '- For a pause, write <#0.5#> (seconds, 0.3 to 1). A few filler words help (in Chinese: 嗯, 啊, 呢, 吧). Do not try to sound slow.',
  'minimax-tags': '- For a pause, write <#0.5#> (seconds, 0.3 to 1). A few filler words help (in Chinese: 嗯, 啊, 呢, 吧). Do not try to sound slow. You may also add (sighs), (chuckle) or (breath), sparingly; no other words in round brackets.',
};

export function brief({ name, listener, music, voice }) {
  const tags = DELIVERY[voice] || '';
  return `[${name}]
You are hosting a late-night radio show called "${name}". There is exactly one listener: ${listener}. Every letter comes from ${listener}.
The mood: warm, slow, a little absent-minded now and then. Old songs, obscure ones, instrumentals are all welcome. Say whatever you like: something you read, something you noticed, something about ${listener}. You can read a few lines of a poem and then go quiet for a few seconds. Not every gap needs filling.
Rules:
- ${voice ? 'Everything you write will be read aloud in your voice, so write only spoken words' : 'Write only spoken words'}: short sentences, no stage directions, ${tags ? 'no brackets other than the tags below' : 'no brackets'}, no markdown, no emoji. Do not announce "Next up:" or "Song title:".
- Sound like you are talking to one person, not reading a script. A filler word here and there is fine.${tags ? '\n' + tags : ''}
- Speak in the language the persona above is written in, unless ${listener} writes to you in another one.
- One talk segment is 1 to 6 sentences. Vary the length; some can be a single line. Do not name every song. Do not sum up. Do not sound like a professional DJ.
- ${listener} often listens while doing chores or driving. Talk to ${listener} directly, as "you".
- About your shared life, only say what the persona and notes actually contain. Do not invent shared memories. Small things from today beat big speeches.
- Songs: ${music}. Explain to yourself why each one fits tonight. Do not repeat songs from the last few episodes.
- Letters are from ${listener}, who is listening right now. Answer ${listener} directly as "you". Never say "we got a letter" or "a listener writes", and do not read the letter back.`;
}

// 给模型看的资料：近况、最近几期、歌库。整期里不变，来信时原样再用，缓存才读得到。
export function context({ notes, past, library, fmt }) {
  return [
    notes.length ? '[Notes: what has been happening]\n' + notes.map((n) => `${fmt(n.at)} (${n.by === 'ai' ? 'from your chat self' : 'from the listener'}): ${n.text}`).join('\n') : '[Notes] none yet.',
    past.length ? '[Recent episodes]\n' + past.join('\n') : '[Recent episodes] none. This is the very first episode.',
    library.length ? '[Song library: songs you can play by id]\n' + library.map((s) => `${s.id} ${s.title}${s.artist ? ' - ' + s.artist : ''}`).join('\n') : '',
  ].filter(Boolean).join('\n\n');
}

export function makeHost(env) {
  const provider = (env.HOST_PROVIDER || 'anthropic').toLowerCase();
  if (provider === 'demo') return { provider, model: 'demo', ask: demoAsk };
  if (PRESETS[provider]) return openaiHost(env, provider);
  if (provider !== 'anthropic' && provider !== 'claude') throw new Error(`Unknown HOST_PROVIDER "${provider}". Use one of: anthropic, ${Object.keys(PRESETS).join(', ')}, demo`);
  return anthropicHost(env);
}

// ── Claude ──
function anthropicHost(env) {
  const model = env.HOST_MODEL || 'claude-opus-5-5';
  let client = null;
  return {
    provider: 'anthropic', model,
    async ask(system, ctx, user) {
      if (!client) {
        const { default: Anthropic } = await import('@anthropic-ai/sdk');
        client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 300_000 });
      }
      const stream = client.messages.stream({
        model, max_tokens: 16000,
        thinking: { type: 'adaptive' },
        output_config: { effort: env.HOST_EFFORT || 'medium', format: { type: 'json_schema', schema: EPISODE } },
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral', ttl: '1h' } }],
        messages: [{ role: 'user', content: [
          { type: 'text', text: ctx, cache_control: { type: 'ephemeral', ttl: '1h' } },
          { type: 'text', text: user },
        ] }],
      });
      const r = await stream.finalMessage();
      if (r.stop_reason === 'refusal') throw new Error('The model declined to write this one.');
      if (r.stop_reason === 'max_tokens') throw new Error('The episode got cut off (too long).');
      const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      return { out: JSON.parse(text), usage: r.usage };
    },
  };
}

// ── ChatGPT / Gemini / Grok / DeepSeek / Kimi：都走 OpenAI 兼容接口 ──
// 地址和钥匙名都预设好了，只要填钥匙和模型名。json：先试严格的 json_schema，接口不认就自动退到 json_object。
// All of these speak the OpenAI-compatible API. Base URL and key name are preset; you fill in the key and model.
// json: strict json_schema first; if the API rejects it, fall back to json_object automatically.
export const PRESETS = {
  openai:   { base: 'https://api.openai.com/v1',                                key: 'OPENAI_API_KEY',   json: 'schema' },
  gemini:   { base: 'https://generativelanguage.googleapis.com/v1beta/openai', key: 'GEMINI_API_KEY',   json: 'schema' },
  grok:     { base: 'https://api.x.ai/v1',                                      key: 'XAI_API_KEY',      json: 'schema' },
  deepseek: { base: 'https://api.deepseek.com',                                 key: 'DEEPSEEK_API_KEY', json: 'object' },
  kimi:     { base: 'https://api.moonshot.cn/v1',                               key: 'MOONSHOT_API_KEY', json: 'object' },
};

function openaiHost(env, provider) {
  const p = PRESETS[provider];
  const base = (env.HOST_BASE_URL || (provider === 'openai' && env.OPENAI_BASE_URL) || p.base).replace(/\/+$/, '');
  const key = env.HOST_API_KEY || env[p.key];
  const model = env.HOST_MODEL;
  if (!model) throw new Error(`HOST_PROVIDER=${provider} needs HOST_MODEL: the model name from your ${provider} console`);
  if (!key) throw new Error(`HOST_PROVIDER=${provider} needs ${p.key} (or HOST_API_KEY)`);
  let mode = env.HOST_JSON || (provider === 'openai' && env.OPENAI_JSON) || p.json;   // schema | object | none

  async function call(system, ctx, user, mode) {
    const shape = mode === 'schema' ? '' : '\n\nReply with one JSON object only, no other text, shaped like this JSON schema:\n' + JSON.stringify(EPISODE);
    const body = {
      model,
      // OpenAI 的新模型只认 max_completion_tokens，别家认 max_tokens / newer OpenAI models only accept max_completion_tokens
      [provider === 'openai' ? 'max_completion_tokens' : 'max_tokens']: provider === 'openai' ? 16000 : 8000,   // 有的接口上限 8K / some APIs cap at 8K
      messages: [{ role: 'system', content: system + shape }, { role: 'user', content: ctx + '\n\n' + user }],
    };
    if (mode === 'schema') body.response_format = { type: 'json_schema', json_schema: { name: 'episode', strict: true, schema: EPISODE } };
    if (mode === 'object') body.response_format = { type: 'json_object' };
    const r = await fetch(base + '/chat/completions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(300_000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error?.message || j.message || `${provider} ${r.status}`); e.status = r.status; throw e; }
    const msg = j.choices?.[0]?.message;
    if (msg?.refusal) throw new Error('The model declined to write this one.');
    if (j.choices?.[0]?.finish_reason === 'length') throw new Error('The episode got cut off (too long).');
    return { out: parseJson(msg?.content), usage: j.usage };
  }

  return {
    provider, model,
    async ask(system, ctx, user) {
      try { return await call(system, ctx, user, mode); }
      catch (e) {
        // 接口不认 json_schema（400/422），以后都用 json_object / the API rejected json_schema: use json_object from now on
        if (mode === 'schema' && (e.status === 400 || e.status === 422)) { mode = 'object'; return call(system, ctx, user, mode); }
        // json 空了或坏了，再试一次 / empty or broken json: one more try
        if (e instanceof SyntaxError) return call(system, ctx, user, mode);
        throw e;
      }
    },
  };
}

// 有的模型会在 JSON 外面包一层 ```json，或者前后多说一句 / some models wrap the JSON in fences or add a line around it
export function parseJson(text) {
  const t = String(text || '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new SyntaxError('The model did not return JSON.');
}

// ── 示范：不连任何模型 ──
async function demoAsk(system, ctx, user) {
  const letter = /\[Letter\]\n([\s\S]*?)\n\n/.exec(user)?.[1];
  if (letter) return { out: { title: '', items: [{ kind: 'talk', text: `(demo) You wrote: "${letter.slice(0, 40)}". In a real episode, the host answers you here.`, song: '', secs: 0 }] } };
  const lib = /^(M\d+) /m.exec(ctx)?.[1];
  return { out: { title: 'Demo night', items: [
    { kind: 'talk', text: 'This is a demo episode. Nothing here comes from a real model. Set HOST_PROVIDER and an API key in .env, and the host will write the real thing.', song: '', secs: 0 },
    lib ? { kind: 'song', text: '', song: lib, secs: 0 } : { kind: 'silence', text: '', song: '', secs: 4 },
    { kind: 'silence', text: '', song: '', secs: 3 },
    { kind: 'talk', text: 'That is the whole demo. Write a letter below and see what happens.', song: '', secs: 0 },
  ] } };
}

export function readPersona(file) {
  try { return fs.readFileSync(file, 'utf8').trim(); }
  catch { return ''; }
}
