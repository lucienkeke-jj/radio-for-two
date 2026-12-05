// 歌从哪来：三条路，可以同时开。主持人点的歌按顺序找：歌库编号 → 网易云 → Spotify。
// Where songs come from. Any mix of three sources; a request is tried in this order: library id → NetEase → Spotify.
//
//   music/ 文件夹    自己的 mp3/m4a，文件名「歌名 - 歌手.mp3」          — your own files, "Title - Artist.mp3"
//   NETEASE_API      你自己跑的 NeteaseCloudMusicApi 的地址（非官方）    — your own NeteaseCloudMusicApi (unofficial)
//   SPOTIFY_CLIENT_ID + SPOTIFY_CLIENT_SECRET   只用来搜歌；页面用 Spotify 嵌入播放器放 — search only; the page plays via Spotify's embed
import fs from 'node:fs';
import path from 'node:path';

const AUDIO = /\.(mp3|m4a|aac|ogg|wav|flac)$/i;

export function makeMusic(env, dir) {
  const netease = env.NETEASE_API ? env.NETEASE_API.replace(/\/+$/, '') : '';
  const spotify = env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET;
  let token = null;

  // 歌库：music/ 里的文件，编号按文件名排好后固定成 M1、M2……（加歌不会打乱旧编号太多：按修改时间排）
  function library() {
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => AUDIO.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })); } catch { /* 没有文件夹 */ }
    return files.sort((a, b) => a.t - b.t || a.f.localeCompare(b.f)).map(({ f }, i) => {
      const base = f.replace(AUDIO, ''), cut = base.lastIndexOf(' - ');
      return { id: 'M' + (i + 1), file: f, title: cut > 0 ? base.slice(0, cut) : base, artist: cut > 0 ? base.slice(cut + 3) : '' };
    });
  }

  async function neteaseGet(p, q) {
    const u = new URL(netease + p);
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    if (env.NETEASE_COOKIE) u.searchParams.set('cookie', env.NETEASE_COOKIE);
    if (env.NETEASE_REAL_IP) u.searchParams.set('realIP', env.NETEASE_REAL_IP);   // 在国外时假装国内 IP，不然很多歌放不了
    u.searchParams.set('timestamp', Date.now());
    const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error('NetEase ' + r.status);
    return r.json();
  }
  async function neteaseFind(q) {
    const j = await neteaseGet('/cloudsearch', { keywords: q, limit: 5 });
    const s = j.result?.songs?.[0];
    return s ? { src: 'netease', id: String(s.id), title: s.name, artist: (s.ar || []).map((a) => a.name).join(' / '), secs: Math.round((s.dt || 0) / 1000) } : null;
  }
  // 播放地址会过期，所以放的时候才去要
  async function neteaseUrl(id) {
    const j = await neteaseGet('/song/url/v1', { id, level: 'standard' });
    const url = j.data?.[0]?.url;
    return url ? url.replace(/^http:/, 'https:') : null;   // https 页面里放 http 的歌会被浏览器拦
  }

  async function spotifyToken() {
    if (token && token.until > Date.now()) return token.value;
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(env.SPOTIFY_CLIENT_ID + ':' + env.SPOTIFY_CLIENT_SECRET).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials', signal: AbortSignal.timeout(15_000),
    });
    const j = await r.json();
    if (!r.ok) throw new Error('Spotify token ' + r.status);
    token = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    return token.value;
  }
  async function spotifyFind(q) {
    const r = await fetch('https://api.spotify.com/v1/search?type=track&limit=1&q=' + encodeURIComponent(q), { headers: { Authorization: 'Bearer ' + await spotifyToken() }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error('Spotify search ' + r.status);
    const t = (await r.json()).tracks?.items?.[0];
    return t ? { src: 'spotify', id: t.id, title: t.name, artist: t.artists.map((a) => a.name).join(' / '), secs: Math.round(t.duration_ms / 1000) } : null;
  }

  // 主持人写的「M3」或者「歌名 歌手」→ 一首能放的歌；找不到就是 null（这一首跳过）
  async function find(ask) {
    const q = String(ask || '').trim();
    if (!q) return null;
    const m = /^M(\d+)$/i.exec(q);
    if (m) { const s = library().find((x) => x.id.toUpperCase() === q.toUpperCase()); return s ? { src: 'file', id: s.file, title: s.title, artist: s.artist } : null; }
    for (const [on, fn] of [[netease, neteaseFind], [spotify, spotifyFind]]) {
      if (!on) continue;
      try { const s = await fn(q); if (s) return s; } catch (e) { console.warn('music:', e.message); }
    }
    return null;
  }

  const sources = [library().length || fs.existsSync(dir) ? 'files' : '', netease ? 'netease' : '', spotify ? 'spotify' : ''].filter(Boolean);
  const describe = () => {
    const can = [netease && 'NetEase Cloud Music', spotify && 'Spotify'].filter(Boolean);
    if (!can.length) return 'you can only play songs from the library below, by id like "M3". If the library is empty, use talk and silence only.';
    return `the whole of ${can.join(' and ')} is open: write "Title Artist" and it will be found. The library below (ids like "M3") shows songs the listener owns; take at most one from it per episode and spend the rest finding things the listener may not know: old songs, other languages, instrumentals, jazz, film scores.`;
  };
  return { library, find, neteaseUrl, sources, describe };
}
