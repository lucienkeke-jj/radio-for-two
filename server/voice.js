// 嗓子：把主持人的话变成 mp3。没配就不出声，页面上只显示字。
// The voice: turns what the host says into an mp3. Without one, the page just shows the words.
//
//   ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID   ElevenLabs（可以用你自己做的声音）
//   VOICE_PROVIDER=openai + OPENAI_API_KEY     OpenAI 的 TTS（OpenAI 说 2027-01-06 下线这几个朗读模型）
//   都没有 → 浏览器自己念（免费，不用 key，音质看手机/电脑自带的声音）
//   VOICE_PROVIDER=none → 不出声，只显示字
// Nothing set → the browser reads it aloud (free, no key). VOICE_PROVIDER=none → silent, words only.

// 没有服务器上的嗓子时，要不要让页面用浏览器自带的声音念
export const browserVoice = (env, voice) => !voice && env.VOICE_PROVIDER !== 'none';

export function makeVoice(env) {
  if (env.VOICE_PROVIDER === 'browser') return null;
  if (env.VOICE_PROVIDER === 'none') return null;
  if (env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID && env.VOICE_PROVIDER !== 'openai') return elevenlabs(env);
  if (env.VOICE_PROVIDER === 'openai' && env.OPENAI_API_KEY) return openai(env);
  return null;
}

function elevenlabs(env) {
  const model = env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
  return {
    name: 'elevenlabs',
    async speak(text) {
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}?output_format=mp3_44100_128`, {
        method: 'POST', headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model }), signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error('ElevenLabs ' + r.status + ' ' + (await r.text()).slice(0, 200));
      return Buffer.from(await r.arrayBuffer());
    },
  };
}

function openai(env) {
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  return {
    name: 'openai',
    async speak(text) {
      const r = await fetch(base + '/audio/speech', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts', voice: env.OPENAI_TTS_VOICE || 'alloy', input: text, response_format: 'mp3' }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error('OpenAI TTS ' + r.status + ' ' + (await r.text()).slice(0, 200));
      return Buffer.from(await r.arrayBuffer());
    },
  };
}

// 128 kbps 的 mp3：字节数 × 8 ÷ 128000 ≈ 秒数（够用来排进度条）
export const mp3Secs = (buf) => Math.max(1, Math.round(buf.length * 8 / 128_000));
