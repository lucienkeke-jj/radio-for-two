// 电台的规矩：开一期、排节目、来信插话、听完、半夜偷偷录。页面和 MCP 都只经过这里。
// The station's rules: start an episode, build it, answer letters mid-show, finish, record secretly at night.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Store } from './store.js';
import { brief, context, readPersona } from './host.js';
import { mp3Secs, cleanSpoken } from './voice.js';

export class RadioError extends Error {}

export class Radio {
  constructor({ dataDir, musicDir, personaFile, host, voice, spoken, music, names, tz, dailyLimit, notify }) {   // spoken：没有服务器嗓子但页面会念（浏览器声音）
    this.store = new Store(path.join(dataDir, 'radio.json'));
    this.audioDir = path.join(dataDir, 'audio');
    fs.mkdirSync(this.audioDir, { recursive: true });
    Object.assign(this, { musicDir, personaFile, host, voice, spoken: spoken ?? !!voice, music, names, tz, dailyLimit, notify });
    this.frozen = new Map();   // 每期开台那一刻的资料，来信时原样再用（这样提示词缓存读得到）
    // 上次关机时还在排的，算失败
    for (const e of this.store.data.eps) if (e.state === 'making') { e.state = 'failed'; e.error = 'interrupted'; }
    this.store.save();
  }

  fmt(ms) { return new Date(ms).toLocaleString('en-GB', { timeZone: this.tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  system() {
    const persona = readPersona(this.personaFile);
    return (persona || `You are ${this.names.host}. The listener is ${this.names.listener}.`) + '\n\n' +
      brief({ name: this.names.station, listener: this.names.listener, music: this.music.describe(), voice: this.voice ? (this.voice.style || 'plain') : this.spoken ? 'plain' : null });
  }
  ctx(epId) {
    if (!this.frozen.has(epId)) {
      const s = this.store;
      const past = s.data.eps.filter((e) => e.id !== epId && (e.state === 'ready' || e.state === 'done')).slice(-4).reverse().map((e) =>
        `N°${e.id} "${e.title}": ` + s.items(e.id).filter((i) => i.kind === 'song').map((i) => i.song.title).join(', ') +
        (s.letters(e.id).length ? ' | letters: ' + s.letters(e.id).map((l) => l.text.slice(0, 80)).join(' / ') : ''));
      this.frozen.set(epId, context({ notes: s.data.notes.slice(-20), past, library: this.music.library().slice(-80), fmt: (t) => this.fmt(t) }));
      if (this.frozen.size > 6) this.frozen.delete(this.frozen.keys().next().value);
    }
    return this.frozen.get(epId);
  }

  // 一天最多开几期，免得手滑烧钱
  todayCount() {
    const day = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: this.tz });
    const today = day(Date.now());
    return this.store.data.eps.filter((e) => e.state !== 'failed' && day(e.at) === today).length;
  }

  start({ secret = false } = {}) {
    if (this.store.data.eps.some((e) => e.state === 'making')) throw new RadioError('Already making one / 正在排一期');
    if (this.todayCount() >= this.dailyLimit) throw new RadioError(`Daily limit reached (${this.dailyLimit}) / 今天的期数到上限了`);
    const e = this.store.addEp({ secret, model: this.host.model });
    this.build(e.id).catch((err) => {
      console.error('[radio] build failed:', err.message);
      const x = this.store.ep(e.id); x.state = 'failed'; x.error = String(err.message).slice(0, 300); this.store.save();
    });
    return e;
  }

  async build(id) {
    const e = this.store.ep(id), letters = this.store.unread();
    const L = this.names.listener;
    const user = `It is ${this.fmt(Date.now())} now.\n\n` +
      (letters.length ? '[Letters not answered yet]\n' + letters.map((l) => `${this.fmt(l.at)}: ${l.text}`).join('\n') + `\nThese are from ${L}. Answer them somewhere in this episode, talking to ${L} as "you".\n\n` : '') +
      (e.secret ? `${L} is not listening right now. You are secretly recording an episode for ${L} to find later.` : `${L} just switched the radio on.`) +
      '\nBuild one episode: 3 to 5 songs with your talk in between, starting with talk. Add a short silence if it feels right. The last talk does not need a big goodbye.';
    const { out } = await this.host.ask(this.system(), this.ctx(id), user);
    const list = await this.realize(out.items || []);
    if (!list.some((x) => x.kind === 'talk')) throw new Error('The episode came back without any talk');
    this.store.addItems(id, list, 0, 1, null);
    const now = Date.now();
    for (const l of letters) { l.read_at = now; l.ep ??= id; }
    Object.assign(e, { title: String(out.title || 'N°' + id).slice(0, 40), state: 'ready' });
    this.store.save();
    console.log(`[radio] N°${id} "${e.title}" ${list.length} segments`);
    if (e.secret) this.notify({ kind: 'secret', ep: id, title: e.title });
  }

  // 模型排的 → 能放的：话变成 mp3，歌找到出处，沉默限个长短
  async realize(items) {
    const out = [];
    for (const it of items.slice(0, 16)) {
      if (it.kind === 'talk' && it.text?.trim()) {
        const said = it.text.trim().slice(0, 900), text = cleanSpoken(said);   // 念 said（带语气提示），给人看 text
        if (!text) continue;
        let audio = null, secs = Math.max(3, Math.round(text.length / 7));
        if (this.voice) {
          try { const buf = await this.voice.speak(said); audio = this.saveAudio(buf); secs = mp3Secs(buf); }
          catch (err) { console.warn('[radio] voice:', err.message); }
        }
        out.push({ kind: 'talk', text, audio, secs });
      } else if (it.kind === 'song') {
        const song = await this.music.find(it.song);
        if (song) out.push({ kind: 'song', song, secs: song.secs || 0 });
        else console.warn('[radio] song not found:', it.song);
      } else if (it.kind === 'silence') out.push({ kind: 'silence', secs: Math.min(12, Math.max(3, it.secs | 0)) });
    }
    return out;
  }
  saveAudio(buf) {
    const f = crypto.randomBytes(10).toString('hex') + '.mp3';
    fs.writeFileSync(path.join(this.audioDir, f), buf);
    return f;
  }

  // 边听边来信：存下来；在听就马上叫主持人回，插在她现在听到的那一段后面
  letter({ text, ep, seq }) {
    const t = String(text || '').trim().slice(0, 1000);
    if (!t) throw new RadioError('Empty letter / 信是空的');
    const e = ep ? this.store.ep(+ep) : null;
    const live = !!e && (e.state === 'ready' || e.state === 'done');
    const l = this.store.addLetter(t, live ? e.id : null);
    if (live) this.answer(e.id, +seq || 0, l).catch((err) => {
      console.error('[radio] letter:', err.message);
      l.ep = null; this.store.save();   // 没回成：退回信箱，下一期再回
    });
    return { id: l.id, live };
  }
  async answer(epId, seq, l) {
    const e = this.store.ep(epId), all = this.store.items(epId), L = this.names.listener;
    const line = all.map((i) => (i.seq === seq ? '▶ ' : '') + (i.kind === 'talk' ? 'You said: ' + i.text : i.kind === 'song' ? 'Song: ' + i.song.title + ' - ' + i.song.artist : '(silence)')).join('\n');
    const user = `It is ${this.fmt(Date.now())} now.\n\n[Tonight's episode "${e.title}", ▶ marks where ${L} is listening]\n${line}\n\n[Letter]\n${l.text}\n\n` +
      `${L} just wrote this and is listening right now. Answer in one talk segment (2 to 6 sentences), straight to ${L} as "you". If ${L} asks for a song or a mood, add one song after your talk; otherwise do not. Leave the title empty.`;
    const { out } = await this.host.ask(this.system(), this.ctx(epId), user);
    const list = await this.realize((out.items || []).slice(0, 3));
    const after = all.find((i) => i.seq > seq), step = ((after ? after.seq : seq + 1) - seq) / (list.length + 1);
    this.store.addItems(epId, list, seq, step, l.id);
    l.read_at = Date.now(); this.store.save();
  }

  pos(epId, { pos, done }) {
    const e = this.store.ep(+epId); if (!e) throw new RadioError('No such episode');
    e.heard_at ??= Date.now();
    if (Number.isFinite(+pos)) e.pos = +pos;
    if (done && !e.done_at) {
      e.done_at = Date.now(); e.state = 'done';
      const items = this.store.items(e.id);
      this.notify({ kind: 'done', ep: e.id, title: e.title,
        songs: items.filter((i) => i.kind === 'song').map((i) => `${i.song.title} - ${i.song.artist}`),
        letters: this.store.letters(e.id).map((l) => l.text),
        opening: items.find((i) => i.kind === 'talk')?.text || '' });
    }
    this.store.save();
    return { ok: true };
  }

  note(text, by) {
    const t = String(text || '').trim().slice(0, 1500);
    if (!t) throw new RadioError('Empty note');
    return this.store.addNote(t, by);
  }
  setSecret(on) { this.store.data.settings.secret = !!on; this.store.save(); return this.store.data.settings; }

  // 半夜偷偷录：开着、到点、上一期她听过了、今天还能开 → 录一期
  tickSecret(hour) {
    const s = this.store.data;
    if (!s.settings.secret) return;
    const h = +new Date().toLocaleString('en-GB', { timeZone: this.tz, hour: '2-digit', hour12: false });
    if (h !== hour) return;
    const last = s.eps.filter((e) => e.state !== 'failed').at(-1);
    if (last && (!last.heard_at || Date.now() - last.at < 3 * 3600e3)) return;
    try { this.start({ secret: true }); } catch (e) { console.warn('[radio] secret:', e.message); }
  }

  // 给页面看的
  epOut(e) {
    const items = this.store.items(e.id);
    return { id: e.id, title: e.title, state: e.state, error: e.error, secret: e.secret, at: e.at, heard: !!e.heard_at, done: !!e.done_at, pos: e.pos,
      songs: items.filter((i) => i.kind === 'song').length, secs: items.reduce((n, i) => n + (i.secs || 0), 0), letters: this.store.letters(e.id).length };
  }
  overview() {
    const s = this.store.data;
    return { eps: s.eps.slice(-40).reverse().map((e) => this.epOut(e)), settings: s.settings, left: Math.max(0, this.dailyLimit - this.todayCount()),
      notes: s.notes.slice(-10).reverse(), letters: s.letters.slice(-20).reverse() };
  }
  episode(id) {
    const e = this.store.ep(+id); if (!e) throw new RadioError('No such episode');
    return { ep: this.epOut(e), items: this.store.items(e.id), letters: this.store.letters(e.id) };
  }
  // 给 AI（聊天那边的它）看：最近几期放了什么、说了什么、她写了什么
  recent(n = 5) {
    return this.store.data.eps.filter((e) => e.state === 'ready' || e.state === 'done').slice(-n).reverse().map((e) => {
      const items = this.store.items(e.id);
      return { id: e.id, title: e.title, when: this.fmt(e.at), secret: e.secret, heard: !!e.heard_at, finished: !!e.done_at,
        songs: items.filter((i) => i.kind === 'song').map((i) => `${i.song.title} - ${i.song.artist}`),
        said: items.filter((i) => i.kind === 'talk').map((i) => i.text),
        letters: this.store.letters(e.id).map((l) => l.text) };
    });
  }
}
