// 书桌皮肤（可选）：深夜的一张桌子，桌上每样东西就是一个按钮。
// 镜头不动；按播放，台灯慢慢变暖（两张图淡入淡出），磁带转、喇叭跟着轻轻鼓。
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
  };
  const RATIO = 1170 / 2532;   // 图的宽高比

  const scene = document.createElement('div'); scene.className = 'scene';
  scene.innerHTML = `<div class="box" id="deskBox">
    <img class="still" src="desk/wide.jpg" alt="">
    <img class="still warm" src="desk/wide-on.jpg" alt="">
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
  addEventListener('resize', layout); layout();

  // ── 能点的东西 ──
  const act = {
    radio: () => $('play').click(),
    key0: () => $('prev').click(), key1: () => $('play').click(), key2: () => $('next').click(),
    tapes: () => $('openSheet').click(),
    note: () => { $('openSheet').click(); document.querySelector('[data-tab="notes"]').click(); },
    letter: () => $('letter').focus(),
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
})();
