// 主持人：把「他是谁 + 最近的事 + 来信」交给大模型，拿回一期节目（几段话、几首歌、几秒沉默）。
// The host: hands the persona, recent notes and letters to an LLM and gets back one episode as JSON.
//
//   HOST_PROVIDER=anthropic  （默认）Claude，用官方 SDK            — default; Claude via the official SDK
//   HOST_PROVIDER=openai     ChatGPT，或任何 OpenAI 兼容接口       — ChatGPT or any OpenAI-compatible API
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

export function brief({ name, listener, music, voice }) {
  return `[${name}]
You are hosting a late-night radio show called "${name}". There is exactly one listener: ${listener}. Every letter comes from ${listener}.
The mood: warm, slow, a little absent-minded now and then. Old songs, obscure ones, instrumentals are all welcome. Say whatever you like: something you read, something you noticed, something about ${listener}. You can read a few lines of a poem and then go quiet for a few seconds. Not every gap needs filling.
Rules:
- ${voice ? 'Everything you write will be read aloud in your voice, so write only spoken words' : 'Write only spoken words'}: short sentences, no stage directions, no brackets, no markdown, no emoji. Do not announce "Next up:" or "Song title:".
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
  if (provider === 'openai') return openaiHost(env);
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

// ── ChatGPT / OpenAI 兼容 ──
function openaiHost(env) {
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = env.HOST_MODEL;   // 必填，比如 OpenAI 的模型名或 deepseek-chat / required
  if (!model) throw new Error('HOST_PROVIDER=openai needs HOST_MODEL (the model name your provider uses)');
  // 有的兼容接口不认 json_schema，只认 json_object：OPENAI_JSON=object
  const loose = env.OPENAI_JSON === 'object';
  return {
    provider: 'openai', model,
    async ask(system, ctx, user) {
      const body = {
        model,
        messages: [
          { role: 'system', content: system + (loose ? '\n\nReply with one JSON object only, shaped like this schema:\n' + JSON.stringify(EPISODE) : '') },
          { role: 'user', content: ctx + '\n\n' + user },
        ],
        response_format: loose ? { type: 'json_object' } : { type: 'json_schema', json_schema: { name: 'episode', strict: true, schema: EPISODE } },
      };
      const r = await fetch(base + '/chat/completions', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(300_000),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error?.message || 'OpenAI ' + r.status);
      const msg = j.choices?.[0]?.message;
      if (msg?.refusal) throw new Error('The model declined to write this one.');
      return { out: JSON.parse(msg?.content || '{}'), usage: j.usage };
    },
  };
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
