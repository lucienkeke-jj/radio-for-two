// 书桌皮肤（可选）：深夜的一张桌子，桌上每样东西就是一个按钮。
// 镜头不动；按播放，台灯慢慢变暖（两张图 3 秒淡入淡出），磁带转、喇叭跟着轻轻鼓。
// 开关：往期里勾「书桌」，或者网址后面加 ?skin=desk（?skin=tape 换回磁带机）。
// The desk skin (optional): a desk at night where each object is a button. Play = the lamp warms up, reels spin, speakers pulse.
(() => {
  const q = new URLSearchParams(location.search).get('skin');
  if (q === 'desk' || q === 'tape') localStorage.setItem('radioSkin', q);
  const on = localStorage.getItem('radioSkin') === 'desk';

  // 往期里的开关（两种皮肤都显示）
  const sw = document.createElement('label'); sw.className = 'sw';
  sw.innerHTML = `<input type="checkbox" ${on ? 'checked' : ''}> <span>${T('deskSkin')}</span>`;
  sw.querySelector('input').onchange = (e) => { localStorage.setItem('radioSkin', e.target.checked ? 'desk' : 'tape'); location.reload(); };
  document.getElementById('tab-eps').appendChild(sw);
  if (!on) return;

  document.documentElement.classList.add('desk');
  const $ = (id) => document.getElementById(id);

  // 每样东西在画面上的位置：占整张图宽、高的百分比 [左, 上, 右, 下]。由 Blender 算出来（desk2.py `anim coords`）。
  const AT = {
    radio: [40.2, 53.7, 98.5, 68.8],
    keys: [[59.4, 53, 64.7, 54.3], [66.1, 53, 71.6, 54.3], [72.9, 53, 78.5, 54.3]],
    tapes: [29.3, 59.7, 40, 67.6], letter: [16.8, 61.9, 34.1, 68.8], note: [19.6, 32, 41.6, 44.6],
    reels: [[62.86, 60.58, 68.04, 62.98], [70.81, 60.58, 76.01, 62.98]],
    speakers: [[43.21, 58.49, 59.13, 65.86], [79.58, 58.49, 95.65, 65.86]],
    noteQuad: [[22.66, 32.05], [41.54, 33.12], [38.53, 44.61], [19.69, 43.54]],   // 便签的四个角：左上、右上、右下、左下
    wall: [216 / 11.7, 785 / 25.32, 503 / 11.7, 1165 / 25.32],
    // 窗外会闪的几颗星：[中心 x, 中心 y, 大小]（占图宽/高的 %）
    stars: [[80.98, 24.56, 0.51], [61.56, 22.52, 0.65], [50.73, 10.71, 1.05], [69.07, 10.9, 0.5], [85.43, 16.62, 0.84], [56.38, 22.09, 0.65], [48.45, 28.22, 1.05], [50.45, 17.64, 1.05]],                      // wall.jpg 在整张图上的位置（像素 216,785 – 503,1165）
  };
  const RATIO = 1170 / 2532;   // 图的宽高比

  const scene = document.createElement('div'); scene.className = 'scene';
  scene.innerHTML = `<div class="box" id="deskBox">
    <img class="still" src="desk/wide.jpg" alt="">
    <img class="still warm" src="desk/wide-on.jpg" alt="">
    <div class="patches"><img class="still" src="desk/wall.jpg" alt=""><img class="still warm" src="desk/wall-on.jpg" alt=""></div>
    <img class="still dark" src="desk/wide-dark.jpg" alt="">
    <div class="stars"></div>
    <div class="hot" id="deskHot"></div>
  </div>`;
  document.body.prepend(scene);
  const box = $('deskBox');

  // 会动的东西：把「亮灯」那张图上的一圈剪下来盖在原处，转它或者让它鼓一下
  const cut = (r, cls) => {
    const d = document.createElement('div'); d.className = 'cut ' + cls;
    d.innerHTML = '<img src="desk/wide-on.jpg" alt="">';
    d.dataset.r = r.join(','); box.appendChild(d); return d;
  };
  AT.reels.forEach((r) => cut(r, 'reel'));
  const spks = AT.speakers.map((r) => cut(r, 'spk'));

  // ── 画面大小：尽量铺满，最多裁掉一点点边 ──
  function layout() {
    const w = innerWidth, h = innerHeight;
    let bw, bh;
    if (w / h > RATIO) { bw = w; bh = w / RATIO; if (bh > h * 1.15) { bh = h * 1.15; bw = bh * RATIO; } }
    else { bh = h; bw = h * RATIO; if (bw > w * 1.3) { bw = w * 1.3; bh = bw / RATIO; } }
    const bx = (w - bw) / 2, by = (h - bh) / 2;
    Object.assign(box.style, { width: bw + 'px', height: bh + 'px', left: bx + 'px', top: by + 'px' });
    document.documentElement.style.setProperty('--bw', Math.min(bw, w) + 'px');
    for (const d of box.querySelectorAll('.cut')) {
      const [x0, y0, x1, y1] = d.dataset.r.split(',').map(Number);
      Object.assign(d.style, { left: x0 + '%', top: y0 + '%', width: (x1 - x0) + '%', height: (y1 - y0) + '%' });
      Object.assign(d.querySelector('img').style, { width: bw + 'px', height: bh + 'px', left: -x0 / 100 * bw + 'px', top: -y0 / 100 * bh + 'px' });
    }
  }
  { const [x0, y0, x1, y1] = AT.wall; Object.assign(box.querySelector('.patches').style, { left: x0 + '%', top: y0 + '%', width: x1 - x0 + '%', height: y1 - y0 + '%' }); }
  addEventListener('resize', layout); layout();

  // ── 能点的东西 ──
  const act = {
    radio: () => $('play').click(),
    key0: () => $('prev').click(), key1: () => $('play').click(), key2: () => $('next').click(),
    tapes: () => openTapes(),
    note: () => openNote(),
    letter: () => openLetter(),
  };
  const label = { radio: 'Play', key0: 'Back', key1: 'Play', key2: 'Skip', tapes: T('episodes'), note: T('notes'), letter: T('send') };
  const list = [['radio', AT.radio], ...AT.keys.map((k, i) => ['key' + i, k]), ['tapes', AT.tapes], ['letter', AT.letter], ['note', AT.note]];
  $('deskHot').innerHTML = list.map(([k, [x0, y0, x1, y1]]) => {
    const pad = k.startsWith('key') ? 1.2 : 0;   // 按键太小，手指点的范围放大一点
    return `<button type="button" data-k="${k}" aria-label="${label[k]}" style="left:${x0 - pad}%;top:${y0 - pad}%;width:${x1 - x0 + pad * 2}%;height:${y1 - y0 + pad * 2}%"></button>`;
  }).join('');
  $('deskHot').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) act[b.dataset.k](); };

  // ── 播放的时候：灯暖起来、磁带转。app.js 放歌时会给 #deck 加 playing，这里跟着它走 ──
  const sync = () => scene.classList.toggle('playing', $('deck').classList.contains('playing'));
  new MutationObserver(sync).observe($('deck'), { attributes: true, attributeFilter: ['class'] });
  sync();

  // ── 喇叭：放的时候轻轻地一鼓一鼓（几条快慢不同的波叠起来，像说话和音乐的起伏；不接真音量，接了网易云外链会没声）──
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = performance.now();
  (function beat(now) {
    const playing = scene.classList.contains('playing') && !calm;
    const t = (now - t0) / 1000;
    const level = playing ? Math.max(0, Math.sin(t * 7.1) * 0.5 + Math.sin(t * 3.3 + 1) * 0.35 + Math.sin(t * 13.7) * 0.25) : 0;
    for (const s of spks) s.style.transform = `scale(${(1 + level * 0.03).toFixed(4)})`;
    requestAnimationFrame(beat);
  })(t0);
  // ── 信：点信封，信纸从信封里抽出来，飞到上面变成写信的纸；寄出后对折两下，塞回信封 ──
  // 写信框（app.js 的 #mail）整个搬进这张纸里，送信还是 app.js 管；书桌样子下面就不再有那条写信框。
  const mail = $('mail'), letter = $('letter');
  const lp = document.createElement('div'); lp.className = 'lp'; lp.hidden = true;
  lp.innerHTML = '<div class="lp-scrim"></div><div class="lp-slot"><div class="lp-paper"><button type="button" class="lp-x" aria-label="×">×</button></div></div>';
  document.body.appendChild(lp);
  const scrim = lp.querySelector('.lp-scrim'), slot = lp.querySelector('.lp-slot'), paper = lp.querySelector('.lp-paper');
  paper.appendChild(mail);

  // 信封在屏幕上的位置；信纸比信封窄一点，竖着，藏在信封口下面
  function envelope() {
    const b = box.getBoundingClientRect(), [x0, y0, x1, y1] = AT.letter;
    const x = b.left + x0 / 100 * b.width, y = b.top + y0 / 100 * b.height, w = (x1 - x0) / 100 * b.width, h = (y1 - y0) / 100 * b.height;
    const pw = w * 0.74;
    return { edge: y + h * 0.1, x: x + w * 0.13, w: pw, h: pw * 1.3 };
  }
  // 写信时那张纸：屏幕上半部分（手机键盘从下面弹出来，不挡）
  function writing() {
    const w = Math.min(innerWidth * 0.88, 380), h = Math.min(innerHeight * 0.44, 340);
    return { x: (innerWidth - w) / 2, y: Math.max(56, innerHeight * 0.08), w, h, r: 0 };
  }
  const css = (r) => ({ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', transform: `rotate(${r.r || 0}deg)` });
  let at = null, state = 'in';
  function go(to, ms, easing) {
    const a = paper.animate([css(at), css(to)], { duration: calm ? 1 : ms, easing });
    at = to; Object.assign(paper.style, css(to));
    return a.finished;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, calm ? 0 : ms));

  async function openLetter() {
    if (state !== 'in') return; state = 'moving';
    const e = envelope();
    lp.hidden = false; slot.style.height = e.edge + 'px';      // 信封口以下的部分看不见 → 像是从信封里出来
    at = { x: e.x, y: e.edge + 2, w: e.w, h: e.h, r: -3 }; Object.assign(paper.style, css(at));
    letter.focus({ preventScroll: true });                       // 在手指点的那一下聚焦，手机键盘才会弹出来
    await go({ ...at, y: e.edge - e.h * 0.62 }, 520, 'cubic-bezier(.3,.7,.4,1)');   // 往上抽出一大半
    slot.style.height = '100%'; scrim.classList.add('on');
    await go(writing(), 640, 'cubic-bezier(.5,0,.2,1)');        // 拿起来，展开成写信的纸
    lp.classList.add('writing'); state = 'out';
  }
  async function closeLetter(sent) {
    if (state !== 'out') return; state = 'moving';
    lp.classList.remove('writing'); scrim.classList.remove('on'); letter.blur();
    await wait(200);
    if (sent) {                                                  // 寄出：先对折两下
      paper.classList.add('folded');
      await go({ ...at, h: at.h / 2 }, 240, 'ease-in');
      await go({ ...at, h: at.h / 2 }, 240, 'ease-in');
    }
    const e = envelope(), h = sent ? e.h * 0.45 : e.h;
    await go({ x: e.x, y: e.edge - h * 0.62, w: e.w, h, r: -3 }, 560, 'cubic-bezier(.5,0,.2,1)');
    slot.style.height = e.edge + 'px';
    await go({ ...at, y: e.edge + 2 }, 420, 'cubic-bezier(.6,0,.8,.4)');   // 塞回信封
    lp.hidden = true; paper.classList.remove('folded'); state = 'in';
  }
  scrim.onclick = () => closeLetter(false);
  lp.querySelector('.lp-x').onclick = () => closeLetter(false);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLetter(false); });
  addEventListener('resize', () => { if (state === 'out') { at = writing(); Object.assign(paper.style, css(at)); } });
  // 寄出成功时 app.js 会清空信纸；等它清空了再折起来（没寄成就留着，字也还在）
  mail.addEventListener('submit', () => {
    if (!letter.value.trim()) return;
    const t0 = Date.now();
    const check = () => { if (!letter.value) closeLetter(true); else if (Date.now() - t0 < 15000) setTimeout(check, 150); };
    setTimeout(check, 150);
  });
  // ── 磁带：点那摞磁带，一盒盒从那摞里拿出来，立在桌子前沿排成一排（多了可以左右滑）；
  //    挑中的那盒飞进收音机，其余的叠回那一摞 ──
  // 每盒磁带就是 app.js 往期列表（#epList）里的一行，点它等于点那一行。最左边一盒空白带 = 录新的一期。
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const onScreen = (r) => { const b = box.getBoundingClientRect(); return { x: b.left + r[0] / 100 * b.width, y: b.top + r[1] / 100 * b.height, w: (r[2] - r[0]) / 100 * b.width, h: (r[3] - r[1]) / 100 * b.height, r: 0 }; };
  const FLOOR = 74;   // 磁带立在哪儿：图上桌面靠前的那条线（占图高的 %）
  const tp = document.createElement('div'); tp.className = 'tp'; tp.hidden = true;
  tp.innerHTML = `<div class="tp-scrim"></div><div class="tp-row"></div><button type="button" class="tp-all">${T('allEps')}</button><div class="tp-fly"></div>`;
  document.body.appendChild(tp);
  const row = tp.querySelector('.tp-row'), tpAll = tp.querySelector('.tp-all'), fly = tp.querySelector('.tp-fly');
  let tpState = 'in', tapes = [];

  function move(el, from, to, ms, easing, delay = 0) {
    Object.assign(el.style, css(to));
    return el.animate([css(from), css(to)], { duration: calm ? 1 : ms, easing, delay: calm ? 0 : delay, fill: 'backwards' }).finished;
  }
  // 随手立着的样子：每盒歪一点、有的靠后一点（小一点、高一点）、有的挤在一起（按第几盒固定，不是每次乱变）
  const MESS = [[-4, 0, 0], [2.5, -7, -10], [-1.5, 2, 6], [3.5, -11, -14], [-3, -2, 4], [1.5, 1, -8], [-2.5, -8, 2]];
  const mess = (i) => { const [rot, dy, ml] = MESS[i % MESS.length]; return { rot, dy, ml, s: 1 + dy * 0.008 }; };
  // 一盒在屏幕上的位置（排好的布局位置 + 上面那点歪斜；替身飞的时候要落到一模一样的地方）
  function rectOf(el) {
    const rr = row.getBoundingClientRect(), m = mess(+el.dataset.i), w = el.offsetWidth * m.s, h = el.offsetHeight * m.s;
    return { x: rr.left + el.offsetLeft - row.scrollLeft + (el.offsetWidth - w) / 2, y: rr.top + el.offsetTop + m.dy + (el.offsetHeight - h), w, h, r: m.rot };
  }
  const seen = (r) => r.x < innerWidth && r.x + r.w > 0;
  // 飞的时候用一个替身：排好的那排在一个能左右滑的框里，飞出框会被切掉
  const stunt = (el) => { const c = el.cloneNode(true); c.classList.remove('wait'); fly.appendChild(c); return c; };
  // 在那摞磁带里的位置：从下往上一盒一层
  const inStack = (i, n) => { const s = onScreen(AT.tapes), h = s.h / n; return { x: s.x, y: s.y + s.h - (n - i) * h, w: s.w, h, r: 0 }; };
  // 那一排的大小：一盒约占屏宽四分之一多一点，立在桌子前沿
  function layoutRow() {
    const b = box.getBoundingClientRect(), w = Math.min(innerWidth * 0.28, 120), h = w * 0.64, floor = b.top + FLOOR / 100 * b.height;
    Object.assign(row.style, { top: floor - h - 28 + 'px', height: h + 38 + 'px' });   // 上面多留点地方：歪着、靠后的那几盒和小标签不会被切掉
    row.style.setProperty('--tw', w + 'px'); row.style.setProperty('--th', h + 'px'); row.style.setProperty('--fs', (w * 0.095).toFixed(1) + 'px');
    tpAll.style.top = floor + 18 + 'px';
  }
  // 一盒磁带的样子（SVG，拉伸着画：在那摞里是细细的盒脊，立起来是正面）
  const SHELL = `<svg class="tp-shell" viewBox="0 0 100 64" preserveAspectRatio="none" aria-hidden="true">
    <rect x="1" y="1" width="98" height="62" rx="5" fill="var(--e)" stroke="#2a1d14" stroke-width="1.2" vector-effect="non-scaling-stroke"/>
    <rect x="8" y="6" width="84" height="36" rx="2" fill="#ece2cd"/>
    <rect x="28" y="22" width="44" height="15" rx="7.5" fill="#2a2420"/>
    <circle cx="39" cy="29.5" r="5" fill="#d9c7a8"/><circle cx="61" cy="29.5" r="5" fill="#d9c7a8"/>
    <circle cx="39" cy="29.5" r="2" fill="#2a2420"/><circle cx="61" cy="29.5" r="2" fill="#2a2420"/>
    <path d="M22 63 L28 49 H72 L78 63" fill="rgba(0,0,0,.18)"/>
    <circle cx="6" cy="57" r="1.4" fill="rgba(0,0,0,.3)"/><circle cx="94" cy="57" r="1.4" fill="rgba(0,0,0,.3)"/>
  </svg>`;
  function build() {
    const nb = $('newEp');
    const rows = [...$('epList').querySelectorAll('[data-ep]')].slice(0, 6).map((r) => ({
      k: r.dataset.ep, n: r.querySelector('b').textContent, t: r.querySelector('span').firstChild.textContent,
      tag: r.querySelector('em').textContent, fresh: r.querySelector('em').classList.contains('new-tag'), off: r.disabled }));
    const [nt, nleft = ''] = nb.textContent.split(' · ');   // 「开一期新的 · 今天还能开 5」→ 标签写前半句，后半句贴成小标签
    const data = [{ k: 'new', n: '+', t: nt, tag: nleft, off: nb.disabled }, ...rows];
    row.innerHTML = data.map((d, i) => { const m = mess(i); return `<button type="button" class="tp-tape wait c${i % 4}${d.k === 'new' ? ' blank' : ''}" data-k="${d.k}" data-i="${i}" style="--rot:${m.rot}deg;--dy:${m.dy}px;--ml:${m.ml}px;--s:${m.s};z-index:${20 + m.dy}" ${d.off ? 'disabled' : ''} aria-label="${esc(d.n + ' ' + d.t)}">${SHELL}
      <span class="tp-label"><b>${esc(d.n)}</b> ${esc(d.t)}</span>${d.tag ? `<em class="tp-tag${d.fresh ? ' fresh' : ''}">${esc(d.tag)}</em>` : ''}</button>`; }).join('');
    return [...row.children];
  }
  async function openTapes() {
    if (tpState !== 'in') return; tpState = 'moving';
    $('openSheet').click(); $('sheet').hidden = true;   // 顺便让 app.js 去取一次最新的往期
    tapes = build(); const n = tapes.length;
    tp.hidden = false; layoutRow(); row.scrollLeft = 0;
    requestAnimationFrame(() => tp.classList.add('open'));
    // 从那摞最上面开始，一盒接一盒拿下来，立到桌子前面
    await Promise.all(tapes.map((el, i) => {
      const to = rectOf(el);
      if (!seen(to)) { el.classList.remove('wait'); return null; }
      const c = stunt(el);
      return move(c, inStack(i, n), to, 720, 'cubic-bezier(.3,.8,.3,1)', i * 110).then(() => { el.classList.remove('wait'); c.remove(); });
    }));
    tpState = 'out';
  }
  async function closeTapes(pick) {
    if (tpState !== 'out') return; tpState = 'moving';
    tp.classList.remove('open'); const n = tapes.length;
    const radio = onScreen([AT.reels[0][0], AT.reels[0][1], AT.reels[1][2], AT.reels[1][3]]);   // 收音机的磁带窗
    await Promise.all(tapes.map((el, i) => {
      const from = rectOf(el); el.classList.add('wait');
      if (!seen(from)) return null;
      const c = stunt(el);
      if (el === pick) return move(c, from, radio, 620, 'cubic-bezier(.5,0,.3,1)').then(() => c.remove());   // 挑中的：塞进收音机
      return move(c, from, inStack(i, n), 520, 'cubic-bezier(.5,0,.6,1)', (n - 1 - i) * 60).then(() => c.remove());   // 其余：叠回去
    }));
    tp.hidden = true; row.innerHTML = ''; tpState = 'in';
  }
  row.onclick = (e) => {
    const b = e.target.closest('[data-k]'); if (!b || tpState !== 'out') return;
    // 先让 app.js 开始放（要在手指点的那一下里调用，手机才肯出声），再做动画
    if (b.dataset.k === 'new') $('newEp').click();
    else $('epList').querySelector(`[data-ep="${b.dataset.k}"]`)?.click();
    closeTapes(b);
  };
  tp.querySelector('.tp-scrim').onclick = () => closeTapes(null);
  tpAll.onclick = () => closeTapes(null).then(() => $('openSheet').click());
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTapes(null); });
  addEventListener('resize', () => { if (state === 'out' || tpState === 'out') layoutRow(); });
  // ── 便签：点墙上的便签，它从图钉上取下来，拿到眼前变成「近况」；看完再钉回墙上 ──
  // 近况的内容（说明、写一条的框、列表）是 app.js 在「往期」面板里的那几样，打开时借过来，放回去时还回去。
  const nt = document.createElement('div'); nt.className = 'nt'; nt.hidden = true;
  nt.innerHTML = `<div class="nt-scrim"></div><div class="nt-note"><div class="nt-img"><img alt=""></div>
    <div class="nt-card"><i class="nt-pin"></i><button type="button" class="nt-x" aria-label="×">×</button><b class="nt-title">${T('notes')}</b><div class="nt-body"></div></div></div>`;
  document.body.appendChild(nt);
  const ntNote = nt.querySelector('.nt-note'), ntImg = nt.querySelector('.nt-img'), ntCard = nt.querySelector('.nt-card'), ntBody = nt.querySelector('.nt-body');
  const tabNotes = $('tab-notes'), borrowed = [...tabNotes.children];
  let ntState = 'in', ntAt = null;
  {  // 便签那一块图：把整张图放大、挪好，再按四个角剪出便签的形状
    const [x0, y0, x1, y1] = AT.note, w = x1 - x0, h = y1 - y0;
    Object.assign(ntImg.querySelector('img').style, { width: 100 / w * 100 + '%', height: 100 / h * 100 + '%', left: -x0 / w * 100 + '%', top: -y0 / h * 100 + '%' });
    ntImg.style.clipPath = `polygon(${AT.noteQuad.map(([x, y]) => `${(x - x0) / w * 100}% ${(y - y0) / h * 100}%`).join(',')})`;
  }
  const TILT = 7;   // 便签在墙上歪了 7 度
  function ntGo(to, ms, easing, cardFrom, cardTo) {
    const a = ntNote.animate([css(ntAt), css(to)], { duration: calm ? 1 : ms, easing });
    if (cardFrom) ntCard.animate([cardFrom, cardTo], { duration: calm ? 1 : ms, easing, fill: 'forwards' });
    ntAt = to; Object.assign(ntNote.style, css(to));
    return a.finished;
  }
  // 拿到眼前时那张的大小：跟墙上便签一样的长宽比，放在屏幕上半部分
  function reading() {
    const b = box.getBoundingClientRect(), [x0, y0, x1, y1] = AT.note, ratio = ((x1 - x0) * b.width) / ((y1 - y0) * b.height);
    let w = Math.min(innerWidth * 0.86, 360), h = w / ratio;
    if (h > innerHeight * 0.8) { h = innerHeight * 0.8; w = h * ratio; }
    return { x: (innerWidth - w) / 2, y: Math.max(56, (innerHeight - h) * 0.35), w, h, r: 0 };
  }
  const onWall = (lift = 0) => { const r = onScreen(AT.note); return { x: r.x - r.w * lift, y: r.y - r.h * lift + (lift ? 4 : 0), w: r.w * (1 + 2 * lift), h: r.h * (1 + 2 * lift), r: 0 }; };
  const cardSmall = { opacity: 0, transform: `rotate(${TILT}deg) scale(.86)` }, cardBig = { opacity: 1, transform: 'rotate(0deg) scale(1)' };
  async function openNote() {
    if (ntState !== 'in') return; ntState = 'moving';
    $('openSheet').click(); $('sheet').hidden = true;   // 让 app.js 去取一次最新的近况
    ntBody.append(...borrowed);
    ntImg.querySelector('img').src = scene.classList.contains('playing') ? 'desk/wide-on.jpg' : 'desk/wide.jpg';
    ntAt = onWall(); Object.assign(ntNote.style, css(ntAt)); ntCard.getAnimations().forEach((a) => a.cancel());
    nt.hidden = false; scene.classList.add('note-off');            // 墙上换成空的那块
    await ntGo(onWall(0.04), 260, 'ease-out');                       // 从图钉上取下来：稍微抬起、往前一点
    nt.classList.add('open');
    await ntGo(reading(), 700, 'cubic-bezier(.5,0,.2,1)', cardSmall, cardBig);   // 拿到眼前，摆正
    nt.classList.add('reading'); ntState = 'out';
  }
  async function closeNote() {
    if (ntState !== 'out') return; ntState = 'moving';
    nt.classList.remove('reading', 'open'); document.activeElement?.blur();
    await ntGo(onWall(0.04), 640, 'cubic-bezier(.5,0,.2,1)', cardBig, cardSmall);   // 拿回墙边
    await ntGo(onWall(), 200, 'ease-in');                            // 按回图钉上
    scene.classList.remove('note-off'); nt.hidden = true;
    tabNotes.append(...borrowed); ntState = 'in';
  }
  nt.querySelector('.nt-scrim').onclick = closeNote;
  nt.querySelector('.nt-x').onclick = closeNote;
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNote(); });
  addEventListener('resize', () => { if (ntState === 'out') { ntAt = reading(); Object.assign(ntNote.style, css(ntAt)); } });
  // ── 打开页面：先是灯还没开的桌子，台灯闪一下亮起来；窗外的星星一直慢慢地一闪一闪 ──
  {
    const dark = box.querySelector('.dark'), wide = box.querySelector('.still');
    const stars = box.querySelector('.stars');
    stars.innerHTML = AT.stars.map(([x, y, sz], i) => {
      const d = 3.5 + (i * 1.37) % 3.5, delay = -((i * 2.3) % d);   // 每颗快慢、早晚都不一样
      return `<i style="left:${x}%;top:${y}%;--sz:${Math.max(sz * 2.6, 2.2)}%;--d:${d.toFixed(2)}s;--dl:${delay.toFixed(2)}s;--o:${(0.55 + (i % 3) * 0.15).toFixed(2)}"></i>`;
    }).join('');
    const loaded = (img) => img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; });
    if (calm) dark.remove();
    else {
      scene.classList.add('boot');   // 图都到了再露出来，免得先看到亮的再变暗
      Promise.race([Promise.all([loaded(dark), loaded(wide)]), new Promise((r) => setTimeout(r, 3000))]).then(async () => {
        scene.classList.remove('boot');
        await new Promise((r) => setTimeout(r, 700));
        // 老台灯：先闪两下，再慢慢亮稳
        await dark.animate([{ opacity: 1 }, { opacity: 0.45, offset: 0.08 }, { opacity: 0.9, offset: 0.16 }, { opacity: 0.55, offset: 0.26 }, { opacity: 0 }],
          { duration: 1600, easing: 'ease-out', fill: 'forwards' }).finished;
        dark.remove();
      });
    }
  }
})();
