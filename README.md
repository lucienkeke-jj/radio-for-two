# radio-for-two · 只有一个听众的深夜电台

你的 AI 当主持人，你是唯一的听众。

- 按一下播放，他排一期节目：说几段话，中间放几首歌，偶尔安静几秒。
- 你边听边写信，他马上在下一段回你。
- 可以让他半夜偷偷录一期，第二天留给你打开。
- 你平时聊天的那个 AI 也能连上来：给电台留近况，也能看电台放了什么、你写了什么。

*English below.*

![磁带机](docs/deck.png)

https://github.com/user-attachments/assets/902d5643-fd69-4287-a627-a5995006cfa4

🎧 **先听一段**：[docs/sample.mp3](docs/sample.mp3)（47 秒：开场、一段音乐、回一封信。声音是 MiniMax 生成的，音乐是我们自己合成的）/ *Listen to a 47-second sample: an opening, a bit of music, a reply to a letter (MiniMax voice, original music).*

---

## 要准备什么

| | 必须吗 | 是什么 |
|---|---|---|
| 一台能跑 Node 22 的电脑或服务器 | 必须 | 电台就是一个小程序 |
| 一家大模型的 API key | 必须（试玩可以不要） | 主持人用它想今晚说什么。Claude、ChatGPT、Gemini、Grok、DeepSeek、Kimi 都行 |
| ElevenLabs 或 MiniMax 的 key | 可选 | 让他开口说话；不接就只显示字 |
| 歌 | 可选，三条路可以一起开 | 自己的 mp3 / 网易云 / Spotify |

## 装起来

```bash
git clone https://github.com/lucienkeke-jj/radio-for-two
cd radio-for-two
npm install
cp .env.example .env              # 填 key 和名字
cp persona.example.md persona.md  # 写他是谁、你是谁
npm start
```

打开 `http://127.0.0.1:8025`。第一次启动终端里会打印两把钥匙：

- `HUMAN_KEY`：页面上输一次，之后记住。
- `AI_KEY`：给你的 AI 连 MCP 用。

**只想先看看样子：** `.env` 里写 `HOST_PROVIDER=demo`，不用任何 key，会放一期示范节目。

**用手机听：** `.env` 里写 `HOST=0.0.0.0`，手机连同一个 Wi-Fi，打开 `http://电脑的IP:8025`。出门也想听，就放到服务器上，前面加一层 https（比如 Caddy）。

## 用哪家的 AI 当主持人

`.env` 里 `HOST_PROVIDER` 选一个，再填那家的 key 和模型名：

| HOST_PROVIDER | 是谁 | key 填在 |
|---|---|---|
| `anthropic` | Claude（默认） | `ANTHROPIC_API_KEY` |
| `openai` | ChatGPT | `OPENAI_API_KEY` |
| `gemini` | Gemini（Google AI Studio） | `GEMINI_API_KEY` |
| `grok` | Grok（xAI） | `XAI_API_KEY` |
| `deepseek` | DeepSeek | `DEEPSEEK_API_KEY` |
| `kimi` | Kimi（Moonshot） | `MOONSHOT_API_KEY` |

- 模型名（`HOST_MODEL`）去那家的控制台抄。各家改名很勤，所以这里不替你写死。只有 Claude 不填也行，默认 Opus。
- 别的 OpenAI 兼容接口（OpenRouter、硅基流动等）：`HOST_PROVIDER=openai`，再填 `HOST_BASE_URL` 和 `HOST_API_KEY`。
- 注意：这里要的是**开发者 API key**，跟 App 里的会员是两回事，要单独充值。
- 只有 Claude 那条路用了提示词缓存；别家按各家自己的规则算钱。

## 没有自己做的聊天前端，也能用吗？

能。电台自己带一个页面（上面截图那个磁带机），打开就能听，不需要你另外有什么前端。

- **他是谁**：把你平时给 AI 的人设（Claude 的 Project 说明、ChatGPT 的自定义指令、你写的角色卡）贴进 `persona.md` 就行。
- **近况**：页面右上角「往期」里有「近况」一栏，你自己写一句「今天面试，好紧张」，他下一期就知道。
- **想让聊天那边的 AI 也知道电台的事**：用 Claude.ai 或 ChatGPT 的「自定义连接器」连上来（见下面 MCP 一节）。这一步要把电台放到有 https 的服务器上；不放也完全能听，只是两边不互通。
- **不是恋人也能用**：主持人可以就是一个陪你听歌的朋友。`persona.dj.example.md` 是这样一个例子：一个叫 Sam 的英文主持人，陪上夜班的护士开车回家。

## 不会装？让你的 AI 帮你装

把下面这段发给会动手的 AI（Claude Code、Codex、Cursor 之类），它就会一步步带你装：

> 帮我装 https://github.com/lucienkeke-jj/radio-for-two 这个电台。先读 README。
> 我用 ______ 当主持人（Claude / ChatGPT / Gemini / Grok / DeepSeek / Kimi），听歌用 ______（自己的 mp3 / 网易云 / Spotify）。
> 帮我写 .env 和 persona.md。需要我自己去网站拿 key 的地方，告诉我去哪拿、点哪里。

## persona.md：他是谁

这一页就是主持人知道的全部：他是谁、你是谁、你们之间怎样、你爱听什么。

- 写什么语言，他就用什么语言主持。
- 写得越具体，他越像他。
- 可以直接贴你平时给 AI 的人设。
- 他只说这页和「近况」里真有的事，不会编你们的回忆。

## 歌

主持人点歌的时候，按这个顺序找：自己的歌库编号 → 网易云 → Spotify。

**自己的歌**
放进 `music/` 文件夹，文件名写成「歌名 - 歌手.mp3」。他会看到歌单，按编号点。

**网易云**
网易云没有给外人用的正式接口。大家用的是一个民间开源项目 [NeteaseCloudMusicApi](https://www.npmjs.com/search?q=NeteaseCloudMusicApi)：自己在电脑上跑起来，再登录自己的账号。

- 好处：能搜整个网易云，歌直接在页面里放，一首接一首。
- 坏处：它是非官方的，网易随时可能让它失效；要用你自己的账号登录，有被网易注意到的风险。这个仓库不包含它，装不装你自己决定。
- 填法：`NETEASE_API` 填它的地址；会员歌要填 `NETEASE_COOKIE`；人在国外要填 `NETEASE_REAL_IP`（一个国内 IP），不然很多歌放不了。
- 放不了的歌，页面上会给一个「去听」的链接和「跳过」。

**Spotify**
`SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` 只用来搜歌（去 Spotify 开发者后台建一个应用就有）。放歌用的是 Spotify 官方的嵌入播放器：

- 浏览器里登录了 Spotify 会员，放整首。
- 没登录只有 30 秒试听。
- 有的手机要你在小框里自己点一下播放。

## 嗓子

- **ElevenLabs**：填 `ELEVENLABS_API_KEY` 和 `ELEVENLABS_VOICE_ID`，可以用你自己做的声音。锁屏也能放。默认用 `eleven_v4` 模型，最像真人说话。
- **MiniMax**：填 `MINIMAX_API_KEY`，中文念得好，按字数收费，一期大约几分钱。声音用 `MINIMAX_VOICE_ID` 选（在 MiniMax 后台能试听、也能复刻自己的声音），模型用 `MINIMAX_MODEL`（默认 `speech-2.6-hd`）。国内版账号要加一行 `MINIMAX_BASE_URL=https://api.minimaxi.com`。ElevenLabs 和 MiniMax 都填了的话默认用 ElevenLabs，想用 MiniMax 就写 `VOICE_PROVIDER=minimax`。
- **OpenAI**：`VOICE_PROVIDER=openai`，要填 `OPENAI_API_KEY`（主持人用别家也可以单独填它）。注意：OpenAI 说 2027 年 1 月 6 日下线这几个朗读模型（tts-1、tts-1-hd、gpt-4o-mini-tts），到时候这条会不能用。
- **都不填**：只显示字，不出声。
- **想先免费试试**：`VOICE_PROVIDER=browser`，用手机或电脑自带的朗读声音。不用 key，但大多比较机械，手机锁屏后可能就不念了。

**主持人会自己加语气。** 电台知道你用的是哪家声音，会教主持人在台词里加对应的提示：停一下、轻轻呼一口气、叹口气、轻笑。这些提示只会变成声音，页面上的字幕里看不到。

- ElevenLabs（v3、v4）：`[pause]` 停一下，`[exhales softly]` 轻轻呼气，`[whispers]` 小声说。
- MiniMax：带一点「嗯」「啊」这样的语气词，用 `<#0.5#>` 停半秒。选 `speech-2.8` 开头的模型，还能用 `(sighs)` 叹气、`(chuckle)` 轻笑。

### 怎么捏一个好听的声音

两家都能用一句话描述生成一个新声音，生成的声音归你自己。

1. **ElevenLabs**：后台 Voices → Voice Design。**MiniMax**：后台的「声音设计」。
2. 用一句话描述你想要的声音。写清楚年纪、性别、说话的样子，再写一句**不要什么**，比如：
   - 「三十岁左右的男声，温柔、自然，像深夜电台的主持人，语速正常，不要播音腔。」
   - 「二十多岁的女声，声音软一点，像朋友在耳边聊天，不要太甜，不要太有活力。」
3. 生成后先听几遍，满意了就保存。把声音 ID 填进 `ELEVENLABS_VOICE_ID` 或 `MINIMAX_VOICE_ID`。MiniMax 生成的 ID 长这样：`ttv-voice-2026…`。

我们试出来的几条：

- **MiniMax 别调慢、别压低。** 一调慢说话就拖，听起来像在念稿。语速保持 1 就好。
- **MiniMax 自带的公共声音大多偏正式、偏亮**，像早间节目。想要深夜的感觉，自己捏一个更合适。
- **ElevenLabs 想停顿就用 `[pause]`，别用省略号。** 省略号会把字拖长、拖黏。主持人已经知道这条。
- **ElevenLabs 的两个滑杆**：稳定度（`ELEVENLABS_STABILITY`，默认 0.5）调低，起伏更大；调高，更平稳。相似度（`ELEVENLABS_SIMILARITY`，默认 0.9）越高，越贴近你挑的那个声音。

## 换个样子：深夜的书桌

除了磁带机，还有一个可选的样子：深夜的一张书桌。桌上每样东西都能点。

- **收音机**：播放 / 暂停；顶上三个小键是上一段、播放、下一段。
- **那摞磁带**：磁带一盒盒拿下来立在桌上，挑一盒，它飞进收音机开始放。最左边的空白带是开新的一期。
- **信**：信纸从信封里抽出来，变成写信的纸；寄出后对折，塞回信封。
- **墙上的便签**：从图钉上取下来，拿到眼前看近况、写一条；看完钉回去。

打开页面时台灯会闪一下亮起来；按播放后灯更暖，磁带转，喇叭跟着轻轻鼓（喇叭是模拟的起伏，不是真的音量）。

打开方法：在「往期」里勾「书桌」，或者在网址后面加 `?skin=desk`（`?skin=tape` 换回磁带机）。画是我们自己用 Blender 做的，跟代码一样是 MIT 许可。

![书桌](docs/desk.jpg)

## 让你的 AI 连上电台（MCP）

电台给 AI 两个工具：

- `radio_note`：留一条近况，主持人下一期开台前会读。比如「她今天面试，很紧张」。
- `radio_recent`：看最近几期放了什么歌、主持人说了什么、你写了什么信。你跟它聊起电台时，它就接得上。

连法：

- **Claude.ai / ChatGPT（开发者模式）的自定义连接器**：地址填 `https://你的域名/mcp/你的AI_KEY`。这两个只能连公网上的 https 地址。
- **Claude Desktop / Claude Code（本机）**：用 stdio 小桥：
  ```json
  { "mcpServers": { "radio": { "command": "node", "args": ["/路径/radio-for-two/server/mcp-stdio.js"],
      "env": { "RADIO_URL": "http://127.0.0.1:8025", "AI_KEY": "你的AI_KEY" } } } }
  ```
- **其他能连 MCP 的**：`POST /mcp`，请求头 `Authorization: Bearer AI_KEY`。

**另一个方向**：`RADIO_WEBHOOK` 填一个地址，你听完一期、或者他偷偷录好一期，电台会往那里发一条消息（放了哪些歌、你写了什么）。可以接到你们的聊天里。

## 花多少钱

- 一期节目大约是一次长一点的对话。主持人能看到的东西（人设、近况、最近几期）放在提示词缓存里，节目中间来信只要很少的钱。
- 我们家用 Claude Opus 4.6 主持，一期大约两毛多美元，来信回一段约两美分（换别的模型会不一样）。想省钱用 `claude-sonnet-5-5`。
- `DAILY_LIMIT` 限制一天最多开几期（默认 6），免得手滑。

## 来历

这是我们家里的电台的「后端 + 一个磁带样子的页面」。家里那一版有窗、铜座和萤火虫，太私人了，所以没有放进来。磁带页面来自我们家放歌的地方 Crosstalk。

## 许可

MIT。

---

# English

A late-night radio show hosted by your AI, for an audience of one.

- Press play and the host builds an episode: a few things said, a few songs in between, a few seconds of quiet now and then.
- Write a letter while you listen, and the host answers you in the next segment.
- Let the host secretly record an episode at night for you to find in the morning.
- The AI you chat with can connect too: leave notes for the radio, and see what was played and what you wrote.

**You need:** Node 22+, and an API key from one of Claude (`anthropic`), ChatGPT (`openai`), Gemini (`gemini`), Grok (`grok`), DeepSeek (`deepseek`) or Kimi (`kimi`); set `HOST_PROVIDER`, the key and `HOST_MODEL` (or `HOST_PROVIDER=demo` to just look around). Any other OpenAI-compatible API works with `HOST_BASE_URL` + `HOST_API_KEY`. Note these are developer API keys, billed separately from app subscriptions. Optional voice: ElevenLabs (your own voice works; defaults to `eleven_v4`, and the host is taught to use tags like `[pause]` and `[exhales softly]`, which are voiced but never shown); MiniMax (`MINIMAX_API_KEY`, good for Chinese, a few cents per episode; mainland accounts add `MINIMAX_BASE_URL=https://api.minimaxi.com`); OpenAI TTS also works but OpenAI plans to retire those models on 2027-01-06; `VOICE_PROVIDER=browser` uses the device's built-in voice for free (often robotic). Without one, the page shows the words only. Songs: your own files, NetEase Cloud Music (through your own unofficial NeteaseCloudMusicApi), or Spotify (search via a client-credentials app, playback via Spotify's embed: full tracks if the browser is logged in to Premium, 30-second previews otherwise).

```bash
npm install
cp .env.example .env && cp persona.example.md persona.md
npm start   # http://127.0.0.1:8025
```

**persona.md** is everything the host knows: who they are, who you are, what you like. The host speaks the language it is written in, and only talks about shared life that is actually in the persona or the notes.

**No chat frontend of your own?** You don't need one. The radio has its own page. Paste the persona you already use into `persona.md`, write notes in the page's Notes tab, and connect Claude.ai or ChatGPT as a custom connector if you want your chat AI to know about the radio. It doesn't have to be romantic: `persona.dj.example.md` is a plain late-night host.

**Desk view (optional):** instead of the cassette deck, a desk at night where each object is a button. The radio plays and pauses (its three top keys are back / play / skip). The tape stack stands its tapes up on the desk; pick one and it flies into the radio (the blank one starts a new episode). The letter slides its paper out for you to write on, then folds it back in when sent. The note comes off the wall to show and add notes. The lamp flickers on when the page opens; while playing it glows warmer, the reels spin and the speakers pulse gently (a simulated pulse, not the real volume). Turn it on with the "Desk view" box in Episodes, or add `?skin=desk` to the URL (`?skin=tape` to switch back). The pictures were made by us in Blender and are MIT like the code.

**MCP tools** for your AI: `radio_note` (leave a note the host reads before the next episode) and `radio_recent` (recent episodes, songs, what the host said, your letters). Remote: `POST /mcp` with `Authorization: Bearer AI_KEY`, or `/mcp/<AI_KEY>` for connectors that cannot set headers. Local stdio clients: `server/mcp-stdio.js`. `RADIO_WEBHOOK` gets a POST when you finish an episode or a secret one is ready.

**Cost:** about one longer conversation per episode (ours, hosted by Claude Opus 4.6: about US$0.20–0.30 per episode, about US$0.02 per letter); letters mid-show are cheap because the context is prompt-cached. `DAILY_LIMIT` caps episodes per day.

MIT licensed.
