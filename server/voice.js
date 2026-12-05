// 嗓子：把主持人的话变成 mp3。没配就不出声，页面上只显示字。
// The voice: turns what the host says into an mp3. Without one, the page just shows the words.
//
//   ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID   ElevenLabs（可以用你自己做的声音；默认 eleven_v4，认 [pause] 这种语气提示）
//   MINIMAX_API_KEY (+ MINIMAX_VOICE_ID)       MiniMax（中文好听，按字数收费，一期几分钱）
//   VOICE_PROVIDER=openai + OPENAI_API_KEY     OpenAI 的 TTS（OpenAI 说 2027-01-06 下线这几个朗读模型）
//   VOICE_PROVIDER=browser                     用手机/电脑自带的朗读声音（免费，但大多比较机械）
//   都没有 → 不出声，只显示字 / nothing set → silent, words only

// 要不要让页面用浏览器自带的声音念：只有明说 VOICE_PROVIDER=browser 才念
export const browserVoice = (env, voice) => !voice && env.VOICE_PROVIDER === 'browser';

// 主持人可以写进台词、但不念出来的语气提示：[pause] 这种方括号、MiniMax 的 <#0.5#> 停顿、(sighs) 这种英文小括号
// Delivery hints the host may write but nobody should see: [pause], MiniMax <#0.5#> pauses, (sighs)-style tags
export const cleanSpoken = (s) => String(s || '')
  .replace(/\[[^\]\n]{1,40}\]/g, ' ')
  .replace(/<#[\d.]+#>/g, ' ')
  .replace(/\((?:breath|sighs|chuckle|laughs|inhale|exhale|emm)\)/gi, ' ')
  .replace(/[ \t]{2,}/g, ' ').replace(/ ([，。！？、,.!?])/g, '$1')
  .replace(/([　-〿぀-ヿ一-鿿＀-￯]) +/g, '$1').replace(/ +([぀-ヿ一-鿿])/g, '$1')   // 中日文里不留空格
  .trim();

export function makeVoice(env) {
  if (env.VOICE_PROVIDER === 'browser') return null;
  if (env.VOICE_PROVIDER === 'none') return null;
  if (env.VOICE_PROVIDER === 'minimax' && env.MINIMAX_API_KEY) return minimax(env);
  if (env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID && !['openai', 'minimax'].includes(env.VOICE_PROVIDER)) return elevenlabs(env);
  if (env.MINIMAX_API_KEY && env.VOICE_PROVIDER !== 'openai') return minimax(env);
  if (env.VOICE_PROVIDER === 'openai' && env.OPENAI_API_KEY) return openai(env);
  return null;
}

function elevenlabs(env) {
  const model = env.ELEVENLABS_MODEL || 'eleven_v4';
  return {
    name: 'elevenlabs',
    style: /v3|v4/.test(model) ? 'elevenlabs-tags' : 'plain',   // v3 / v4 认 [pause] 这种方括号提示
    async speak(text) {
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env.ELEVENLABS_VOICE_ID)}?output_format=mp3_44100_128`, {
        method: 'POST', headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model, voice_settings: { stability: +(env.ELEVENLABS_STABILITY || 0.5), similarity_boost: +(env.ELEVENLABS_SIMILARITY || 0.9) } }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error('ElevenLabs ' + r.status + ' ' + (await r.text()).slice(0, 200));
      return Buffer.from(await r.arrayBuffer());
    },
  };
}

// MiniMax：国际版账号用 api.minimax.io（默认）；国内版账号把 MINIMAX_BASE_URL 设成 https://api.minimaxi.com
// MiniMax: international accounts use api.minimax.io (default); mainland accounts set MINIMAX_BASE_URL=https://api.minimaxi.com
function minimax(env) {
  const base = (env.MINIMAX_BASE_URL || 'https://api.minimax.io').replace(/\/+$/, '');
  const model = env.MINIMAX_MODEL || 'speech-2.6-hd';
  return {
    name: 'minimax',
    style: /^speech-2\.8/.test(model) ? 'minimax-tags' : 'minimax',   // 2.8 认 (sighs) (chuckle) 这种语气标签
    async speak(text) {
      const r = await fetch(base + '/v1/t2a_v2', {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.MINIMAX_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, text, stream: false,
          voice_setting: { voice_id: env.MINIMAX_VOICE_ID || 'male-qn-qingse', speed: +(env.MINIMAX_SPEED || 1), vol: 1, pitch: 0 },
          audio_setting: { format: 'mp3', sample_rate: 32000, bitrate: 128000, channel: 1 },
        }),
        signal: AbortSignal.timeout(120_000),
      });
      const j = await r.json().catch(() => ({}));
      const code = j.base_resp?.status_code;
      if (!r.ok || (code !== undefined && code !== 0) || !j.data?.audio) throw new Error('MiniMax ' + r.status + ' ' + (j.base_resp?.status_msg || JSON.stringify(j).slice(0, 200)));
      return Buffer.from(j.data.audio, 'hex');   // 它把 mp3 用十六进制字符串返回 / audio comes back as a hex string
    },
  };
}

function openai(env) {
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  return {
    name: 'openai', style: 'plain',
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
