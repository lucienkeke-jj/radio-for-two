// 磁带机页面：一段一段往下放（话 / 歌 / 沉默），来信插话，记住听到哪儿。
// The cassette page: plays an episode segment by segment, takes letters mid-show, remembers where you stopped.
(() => {
  const T = window.T, $ = (id) => document.getElementById(id);
  const audio = $('audio');
  const S = { list: null, ep: null, items: [], idx: -1, playing: false, phase: 'off', timer: 0, waitLetter: 0, poll: 0, sp: null, spStarted: false, msg: '' };

  // ── 跟服务器说话 ──
  async function api(p, body) {
    const r = await fetch(p, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 401) { showLogin(); throw new Error('login'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.status);
    return j;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // iPhone 要在点一下的那一刻先让 <audio> 出过声，之后才肯自己接着放：放 0.1 秒没声音的
  let unlocked = false;
  function unlock() {
    if (unlocked) return; unlocked = true;
    const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    audio.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    audio.play().catch(() => {});
    try { if (TTS) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; TTS.speak(u); } } catch { /* 念不了就算了，还有字 */ }   // 浏览器朗读也要先在点的那一刻开个口
  }

  // ── 浏览器自己念（没配 ElevenLabs / OpenAI 时，免费）──
  // Chrome 一口气念太长会自己停，所以按句子切开排队念；暂停就整段重念。
  const TTS = window.speechSynthesis || null;
  let ttsRun = 0;
  const ttsOn = () => !!(TTS && S.list?.browserVoice);
  function pickVoice(text) {
    const nav = (navigator.language || 'en').slice(0, 2).toLowerCase();
    const want = /[぀-ヿ]/.test(text) ? 'ja' : /[一-鿿]/.test(text) ? 'zh' : /[가-힯]/.test(text) ? 'ko' : ['zh', 'ja', 'ko'].includes(nav) ? 'en' : nav;   // 没有中日韩字：按浏览器语言，是中日韩就用英文
    const all = TTS.getVoices(), named = S.list.browserVoice.name;
    if (named) { const v = all.find((x) => x.name.toLowerCase().includes(named.toLowerCase())); if (v) return v; }
    const mine = all.filter((v) => v.lang.toLowerCase().startsWith(want));
    // 好听一点的先挑：微软的 Natural、苹果的 Premium/Enhanced、Google 的
    const score = (v) => (/natural|neural|premium|enhanced|增强|優化|优化/i.test(v.name) ? 3 : 0) + (/google/i.test(v.name) ? 2 : 0) + (/zh-cn|cmn/i.test(v.lang) && want === 'zh' ? 1 : 0);
    return mine.sort((a, b) => score(b) - score(a))[0] || null;
  }
  function speak(text) {
    const me = S.idx, run = ++ttsRun;
    // 按句子切：中文标点、换行，或者后面跟空格的英文句点（.env 这种不切）
    const parts = text.split(/(?<=[。！？!?；;…\n]|\.(?=\s))/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return go(me + 1);
    const voice = pickVoice(text);
    const alive = () => run === ttsRun && S.idx === me;
    // 有的浏览器念不出来也不报错：按字数估一个上限，到点就往下走
    const guard = setTimeout(() => { if (alive()) { TTS.cancel(); go(me + 1); } }, (6 + text.length / 2.5) * 1000 / S.list.browserVoice.rate);
    TTS.cancel();
    parts.forEach((t, i) => {
      const u = new SpeechSynthesisUtterance(t);
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = S.list.browserVoice.rate;
      u.onend = () => { if (i === parts.length - 1 && alive()) { clearTimeout(guard); go(me + 1); } };
      u.onerror = (e) => { if (alive() && e.error !== 'interrupted' && e.error !== 'canceled') { clearTimeout(guard); S.timer = setTimeout(() => go(me + 1), 3000); } };
      TTS.speak(u);
    });
  }
  if (TTS) TTS.onvoiceschanged = () => {};   // 有的浏览器要碰一下才去加载声音列表

  // ── 画面 ──
  const cur = () => S.items[S.idx];
  function render() {
    document.body.classList.toggle('on', S.phase === 'play' || S.phase === 'pause');
    $('deck').classList.toggle('playing', S.playing);
    $('playIcon').innerHTML = S.playing ? '<rect x="3" y="2" width="3.5" height="12" rx="1"/><rect x="9.5" y="2" width="3.5" height="12" rx="1"/>' : '<path d="M4 2l10 6-10 6z"/>';
    $('prev').disabled = $('next').disabled = !S.ep || S.phase === 'making';
    $('epTitle').textContent = S.ep ? `N°${S.ep.ep.id} · ${S.ep.ep.title}` : S.list?.names?.station || '';
    // 卷轴：放得越多，左边的带子越少、右边越多
    const frac = S.items.length ? Math.max(0, S.idx) / S.items.length : 0;
    $('reelL').style.setProperty('--fill', (1 - frac * .8).toFixed(2));
    $('reelR').style.setProperty('--fill', (.2 + frac * .8).toFixed(2));
    const it = cur(), now = $('now');
    if (it?.kind === 'song') now.innerHTML = `<b>${esc(it.song.title)}</b><em>${esc(it.song.artist || '')}</em>`;
    else if (it?.kind === 'talk') now.innerHTML = `<b>${esc(S.list?.names?.host || '')}</b><em>${T('says')}</em>`;
    else if (it?.kind === 'silence') now.innerHTML = `<b>· · ·</b><em>${T('silence')}</em>`;
    else now.innerHTML = `<b>${esc(S.list?.names?.station || '')}</b><em></em>`;
    $('dots').innerHTML = S.items.map((x, i) => `<i class="d-${x.kind}${i < S.idx ? ' d-past' : ''}${i === S.idx ? ' d-cur' : ''}${x.letter ? ' d-mail' : ''}"></i>`).join('');
    words();
    media();
  }
  function words() {
    const w = $('words'), it = cur();
    if (S.phase === 'play' || S.phase === 'pause') {
      if (it?.kind === 'talk') w.innerHTML = `<p class="say">${esc(it.text)}</p>`;
      else if (it?.kind === 'song') w.innerHTML = `<p class="who">${esc(it.song.artist || '')}</p><p class="say">${esc(it.song.title)}</p>`;
      else w.innerHTML = '<p class="hint">· · ·</p>';
      if (S.msg) w.insertAdjacentHTML('beforeend', `<p class="note">${S.msg}</p>`);
      return;
    }
    let hint = S.msg;
    if (!hint) {
      if (S.phase === 'making') hint = T('making');
      else if (S.list?.eps?.some((e) => e.state === 'making')) hint = T('makingAgain');
      else { const e = waiting(); hint = !e ? T('off') : e.secret && !e.heard ? T('secretNew') : (e.heard ? T('resume') : T('unheard')) + e.title; }
    }
    w.innerHTML = `<p class="hint">${hint}</p>`;
  }
  // 锁屏上显示正在放什么，耳机按键也能用
  function media() {
    if (!('mediaSession' in navigator) || !S.ep) return;
    const it = cur();
    navigator.mediaSession.metadata = new MediaMetadata({ title: it?.kind === 'song' ? it.song.title : S.ep.ep.title, artist: it?.kind === 'song' ? it.song.artist : S.list?.names?.host || '', album: S.list?.names?.station || '' });
    navigator.mediaSession.playbackState = S.playing ? 'playing' : 'paused';
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const waiting = () => S.list?.eps?.find((e) => e.state === 'ready' && !e.done);

  // ── 放 ──
  function stopAll() {
    clearTimeout(S.timer); S.timer = 0;
    audio.onended = audio.onerror = null; audio.pause();
    if (TTS) { ttsRun++; TTS.cancel(); }
    if (S.sp) S.sp.pause?.();
    $('embed').hidden = true;
  }
  function go(i) {
    stopAll(); S.msg = '';
    if (i >= S.items.length) return finish();
    S.idx = Math.max(0, i); S.phase = 'play'; S.playing = true;
    api(`api/ep/${S.ep.ep.id}/pos`, { pos: S.idx }).catch(() => {});
    const it = cur(); render();
    if (it.kind === 'talk') {
      if (it.audio) playUrl('media/talk/' + encodeURIComponent(it.audio));
      else if (ttsOn()) speak(it.text);
      else S.timer = setTimeout(() => go(S.idx + 1), Math.max(4, it.secs) * 1000);   // 没有声音：字停一会儿
    } else if (it.kind === 'silence') S.timer = setTimeout(() => go(S.idx + 1), it.secs * 1000);
    else if (it.song.src === 'file') playUrl('media/music/' + encodeURIComponent(it.song.id));
    else if (it.song.src === 'netease') netease(it);
    else if (it.song.src === 'spotify') spotify(it);
    else go(S.idx + 1);
  }
  function playUrl(src) {
    const me = S.idx;
    audio.src = src;
    audio.onended = () => { if (S.idx === me) go(me + 1); };
    audio.onerror = () => { if (S.idx === me) cannot(); };
    audio.play().catch(() => { S.playing = false; render(); });   // 浏览器不让自己放：等她按一下
  }
  async function netease(it) {
    const me = S.idx;
    try { const { url } = await api('api/netease-url?id=' + encodeURIComponent(it.song.id)); if (S.idx !== me) return; if (url) return playUrl(url); } catch { /* 下面 */ }
    if (S.idx === me) cannot('https://music.163.com/#/song?id=' + encodeURIComponent(it.song.id));
  }
  // 放不了：给个链接，自己点跳过
  function cannot(link) {
    S.playing = false;
    S.msg = T('songFail') + (link ? ` <a href="${link}" target="_blank" rel="noopener">${T('openIt')}</a>` : '') + ` <button type="button" data-skip>${T('skip')}</button>`;
    render();
  }

  // Spotify：用它的嵌入播放器（登录了 Spotify 的浏览器放整首，没登录只有 30 秒试听）
  let spReady = null;
  function loadSpotify() {
    if (!spReady) spReady = new Promise((res) => {
      window.onSpotifyIframeApiReady = (API) => {
        const el = document.createElement('div'); $('embed').appendChild(el);
        API.createController(el, { width: '100%', height: 80 }, (c) => {
          c.addListener('playback_update', (e) => {
            const d = e.data, it = cur();
            if (!it || it.song?.src !== 'spotify') return;
            if (!d.isPaused && d.position > 0) { S.spStarted = true; if (S.msg) { S.msg = ''; words(); } }
            if (S.spStarted && d.duration > 0 && d.position >= d.duration - 1200) { S.spStarted = false; go(S.idx + 1); }
          });
          res(c);
        });
      };
      const s = document.createElement('script'); s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true; document.head.appendChild(s);
    });
    return spReady;
  }
  async function spotify(it) {
    const me = S.idx; S.spStarted = false;
    $('embed').hidden = false;
    S.sp = await loadSpotify();
    if (S.idx !== me) return;
    S.sp.loadUri('spotify:track:' + it.song.id);
    S.sp.play();
    setTimeout(() => { if (S.idx === me && !S.spStarted) { S.msg = T('spotifyTap'); words(); } }, 3500);
  }

  function finish() {
    stopAll(); S.phase = 'off'; S.playing = false; S.idx = S.items.length; S.msg = T('end');
    const id = S.ep.ep.id;
    api(`api/ep/${id}/pos`, { pos: 0, done: true }).then(refresh).catch(() => {});
    S.ep = null; S.items = []; S.idx = -1; render();
  }
  function toggle() {
    const it = cur();
    if (S.playing) {
      S.playing = false; S.phase = 'pause';
      clearTimeout(S.timer); audio.pause(); if (it?.song?.src === 'spotify') S.sp?.pause();
      if (TTS) { ttsRun++; TTS.cancel(); }
    } else {
      S.playing = true; S.phase = 'play';
      if (it?.kind === 'talk' && !it.audio || it?.kind === 'silence') go(S.idx);          // 计时的那种：这一段重来
      else if (it?.song?.src === 'spotify') S.sp?.resume();
      else audio.play().catch(() => go(S.idx));
    }
    render();
  }

  // ── 开一期 / 接着听 ──
  async function openEp(id) {
    const j = await api('api/ep/' + id);
    S.ep = j; S.items = j.items;
    go(j.ep.done || j.ep.pos >= j.items.length - 1 ? 0 : j.ep.pos);
    pollLoop();
  }
  async function startNew() {
    stopAll(); S.ep = null; S.items = []; S.idx = -1; S.phase = 'making'; S.msg = ''; render();
    try {
      const e = S.list?.eps?.find((x) => x.state === 'making') || await api('api/start', {});
      for (let k = 0; k < 120; k++) {
        await wait(2500);
        const j = await api('api/ep/' + e.id);
        if (j.ep.state === 'failed') throw new Error(T('failed') + (j.ep.error || ''));
        if (j.ep.state === 'ready' || j.ep.state === 'done') { refresh(); return openEp(e.id); }
      }
      throw new Error(T('tooLong'));
    } catch (err) { S.phase = 'off'; S.msg = esc(err.message); render(); }
  }
  function onPlay() {
    unlock();
    if (S.ep) return toggle();
    if (S.phase === 'making') return;
    const w = waiting();
    if (w && !S.list.eps.some((e) => e.state === 'making')) openEp(w.id).catch((e) => { S.msg = esc(e.message); render(); });
    else startNew();
  }

  // 在听的时候每隔几秒看一眼：信的回话插进来了没有
  async function pollLoop() {
    const id = S.ep?.ep.id; if (!id || S.poll === id) return; S.poll = id;
    let last = Date.now();
    while (S.ep?.ep.id === id) {
      await wait(1000);
      if (S.ep?.ep.id !== id) break;
      if (Date.now() - last < (S.waitLetter ? 3000 : 15000)) continue;   // 等回信时 3 秒看一次，平时 15 秒
      last = Date.now();
      try {
        const j = await api('api/ep/' + id);
        if (j.items.length !== S.items.length) {
          const keep = cur()?.id;
          S.items = j.items; S.ep.letters = j.letters;
          S.idx = Math.max(0, S.items.findIndex((x) => x.id === keep));
          if (j.items.some((x) => x.letter === S.waitLetter)) { S.waitLetter = 0; S.msg = ''; }
          render();
        }
      } catch { /* 下次再看 */ }
    }
    S.poll = 0;
  }

  // ── 信 ──
  $('letter').placeholder = T('letter');
  $('letter').addEventListener('input', (e) => { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; });
  $('mail').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('letter').value.trim(); if (!text) return;
    const btn = e.submitter; btn.disabled = true;
    try {
      const r = await api('api/letter', S.ep ? { text, ep: S.ep.ep.id, seq: cur()?.seq || 0 } : { text });
      $('letter').value = ''; $('letter').style.height = 'auto';
      S.msg = r.live ? T('mailed') : T('queued');
      if (r.live) S.waitLetter = r.id;
      render(); if (!r.live) setTimeout(() => { if (S.msg === T('queued')) { S.msg = ''; render(); } }, 5000);
    } catch (err) { S.msg = esc(err.message); render(); }
    btn.disabled = false;
  });

  // ── 往期 / 近况 ──
  async function refresh() {
    try { S.list = await api('api/radio'); } catch { return; }
    document.title = S.list.names.station; $('station').textContent = $('loginTitle').textContent = S.list.names.station;
    $('secret').checked = !!S.list.settings.secret;
    sheet(); render();
  }
  function sheet() {
    const L = S.list; if (!L) return;
    $('newEp').textContent = `${T('newEp')} · ${T('left')} ${L.left}`;
    $('newEp').disabled = !L.left || L.eps.some((e) => e.state === 'making');
    $('epList').innerHTML = L.eps.length ? L.eps.map((e) => {
      const tag = e.state === 'failed' ? T('fail') : e.state === 'making' ? '…' : e.done ? T('done') : e.heard ? T('partly') : T('unseen');
      return `<button type="button" class="row" data-ep="${e.id}" ${e.state === 'ready' || e.state === 'done' ? '' : 'disabled'}><b>N°${e.id}</b><span>${esc(e.title || '…')}<small>${new Date(e.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${e.songs} ${T('songs')}${e.letters ? ` · ${e.letters} ${T('letters')}` : ''}${e.secret ? ' · ' + T('secretTag') : ''}</small></span><em class="${!e.heard && e.state === 'ready' ? 'new-tag' : ''}">${tag}</em></button>`;
    }).join('') : `<p class="empty">${T('none')}</p>`;
    $('noteList').innerHTML = L.notes.length ? L.notes.map((n) => `<div class="noteRow">${esc(n.text)}<small>${new Date(n.at).toLocaleString()} · ${n.by === 'ai' ? T('byAi') : T('byYou')}</small></div>`).join('') : `<p class="empty">${T('noNotes')}</p>`;
  }
  const tab = (t) => { document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); $('tab-eps').hidden = t !== 'eps'; $('tab-notes').hidden = t !== 'notes'; };
  $('openSheet').onclick = () => { $('sheet').hidden = false; tab('eps'); refresh(); };
  $('closeSheet').onclick = () => { $('sheet').hidden = true; };
  $('sheet').onclick = (e) => { if (e.target === $('sheet')) $('sheet').hidden = true; };
  document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => tab(b.dataset.tab); });
  $('epList').onclick = (e) => { const b = e.target.closest('[data-ep]'); if (!b) return; $('sheet').hidden = true; unlock(); stopAll(); openEp(+b.dataset.ep).catch((err) => { S.msg = esc(err.message); render(); }); };
  $('newEp').onclick = () => { $('sheet').hidden = true; unlock(); startNew(); };
  $('secret').onchange = (e) => api('api/settings', { secret: e.target.checked }).then(refresh).catch(() => {});
  $('noteForm').onsubmit = async (e) => { e.preventDefault(); const t = $('noteText').value.trim(); if (!t) return; await api('api/note', { text: t }).catch(() => {}); $('noteText').value = ''; refresh(); };

  // ── 按钮 ──
  $('play').onclick = onPlay;
  $('next').onclick = () => S.ep && go(S.idx + 1);
  $('prev').onclick = () => S.ep && go(audio.currentTime > 4 && !audio.paused ? S.idx : S.idx - 1);
  $('words').onclick = (e) => { if (e.target.closest('[data-skip]')) go(S.idx + 1); };
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => { if (!S.playing) toggle(); });
    navigator.mediaSession.setActionHandler('pause', () => { if (S.playing) toggle(); });
    navigator.mediaSession.setActionHandler('nexttrack', () => S.ep && go(S.idx + 1));
  }

  // ── 登录 ──
  function showLogin() { $('login').hidden = false; $('key').placeholder = T('keyPh'); }
  $('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const r = await fetch('api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: $('key').value.trim() }) });
    if (!r.ok) { $('loginErr').textContent = T('wrongKey'); return; }
    $('login').hidden = true; refresh();
  };

  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
  document.documentElement.lang = T.zh ? 'zh' : 'en';
  render(); refresh();
})();
