// 给聊天那边的 AI 的两个工具：留一张近况条给主持人，看看电台最近放了什么、她写了什么。
// Two MCP tools for the AI you chat with: leave a note for the host, and see what was on air.
export function toolDefs(names) {
  return [
    {
      name: 'radio_note',
      title: 'Leave a note for the radio host',
      description: `Leave a short note for "${names.station}", the late-night radio where another instance of you hosts for ${names.listener}. The host reads the latest notes before every episode, so this is how the radio knows what happened today: plans, moods, a song you two talked about, something you want said on air. A few sentences. Do not paste whole conversations.`,
      inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'The note, a few sentences' } }, required: ['text'] },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: 'radio_recent',
      title: 'What was on the radio',
      description: `See the last few episodes of "${names.station}": which songs were played, what the host said, and the letters ${names.listener} wrote in. Use it when ${names.listener} mentions the radio, so you can pick up where it left off.`,
      inputSchema: { type: 'object', properties: { limit: { type: 'number', description: 'How many episodes, default 3, max 10' } } },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
  ];
}

export async function callTool(name, args, { radio }) {
  if (name === 'radio_note') {
    const n = radio.note(args.text, 'ai');
    return [{ type: 'text', text: `Note saved (#${n.id}). The host will read it before the next episode.` }];
  }
  if (name === 'radio_recent') {
    const list = radio.recent(Math.min(10, Math.max(1, +args.limit || 3)));
    if (!list.length) return [{ type: 'text', text: 'Nothing on air yet.' }];
    const text = list.map((e) => [
      `N°${e.id} "${e.title}" · ${e.when}${e.secret ? ' · recorded secretly' : ''} · ${e.finished ? 'listened to the end' : e.heard ? 'partly heard' : 'not heard yet'}`,
      e.songs.length ? 'Songs: ' + e.songs.join('; ') : '',
      e.said.length ? 'Host said:\n' + e.said.map((s) => '  - ' + s).join('\n') : '',
      e.letters.length ? `Letters from ${radio.names.listener}:\n` + e.letters.map((s) => '  - ' + s).join('\n') : '',
    ].filter(Boolean).join('\n')).join('\n\n');
    return [{ type: 'text', text }];
  }
  throw new Error('Unknown tool: ' + name);
}
