// 页面上的字：中文浏览器显示中文，其他显示英文。/ Chinese for Chinese browsers, English otherwise.
window.T = (() => {
  const zh = /^zh/i.test(navigator.language || '');
  const S = {
    episodes: ['Episodes', '往期'], notes: ['Notes', '近况'], send: ['Send', '寄出'], save: ['Save', '留下'], enter: ['Enter', '进去'],
    letter: ['Write to the radio…', '写信给电台…'],
    secret: ['Let the host secretly record one at night (only if you heard the last one)', '让主持人半夜偷偷录一期（上一期你听过才会录）'],
    notesHelp: ['What has been happening? The host reads the latest notes before each episode. Your AI can leave notes here too, through MCP.', '最近发生了什么？主持人每期开台前会读最新的几条。你的 AI 也能通过 MCP 在这里留。'],
    newEp: ['New episode', '开一期新的'], left: ['left today', '今天还能开'],
    off: ['Press play to switch the radio on.', '按一下播放，电台就开了。'],
    resume: ['Pick up where you stopped: ', '上次听到一半：'],
    unheard: ['Not heard yet: ', '还没听：'], secretNew: ['The host secretly recorded one. Press play.', '他偷偷录了一期。按播放听。'],
    making: ['The host is putting tonight together…', '主持人在排今晚的节目……'], makingAgain: ['Still making one. Press play to wait.', '他正在排一期。按播放等他。'],
    failed: ['This one did not come together: ', '这期没排成：'], tooLong: ['The host took too long. Check Episodes later.', '他想得太久了，晚点去往期看看。'],
    end: ['That was the whole episode.', '这一期放完了。'], silence: ['silence', '沉默'], says: ['says', '在说'],
    mailed: ['Sent. The host will answer in a moment.', '寄出了，他马上回你。'], queued: ['Sent. The host will answer next episode.', '寄出了，下一期念。'],
    songFail: ['This song cannot play here.', '这首放不了。'], openIt: ['Open it', '去听'], skip: ['Skip', '跳过'],
    spotifyTap: ['Tap play inside the Spotify box to start the song.', '在下面 Spotify 的小框里点一下播放。'],
    none: ['No episodes yet.', '还没有节目。'], songs: ['songs', '首歌'], letters: ['letters', '封信'], secretTag: ['secret', '偷录'],
    unseen: ['new', '新'], done: ['heard', '听完'], partly: ['half', '一半'], fail: ['failed', '没成'],
    noNotes: ['No notes yet.', '还没有近况。'], byAi: ['from your AI', 'AI 留的'], byYou: ['from you', '你留的'],
    deskSkin: ['Desk view (a desk at night instead of the cassette deck)', '书桌（换成深夜的一张书桌，代替磁带机）'],
    allEps: ['All episodes & settings', '全部往期 · 设置'],
    wrongKey: ['Wrong key', '钥匙不对'], keyPh: ['Key (HUMAN_KEY)', '钥匙（HUMAN_KEY）'],
  };
  const t = (k) => (S[k] ? S[k][zh ? 1 : 0] : k);
  t.zh = zh;
  return t;
})();
