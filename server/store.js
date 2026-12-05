// 一个 JSON 文件存全部：每一期、每一段、信、近况。整个读进内存，改完整个写回（先写临时文件再改名，断电也不会写坏）。
// Everything lives in one JSON file: episodes, segments, letters, notes. Written atomically (tmp file + rename).
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => ({ eps: [], items: [], letters: [], notes: [], settings: { secret: false }, next: {} });

export class Store {
  constructor(file) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.data = fs.existsSync(file) ? { ...EMPTY(), ...JSON.parse(fs.readFileSync(file, 'utf8')) } : EMPTY();
  }
  // 每种东西各自编号：第几期就是 N°几 / each kind counts on its own, so episode N°3 is the third one
  id(kind) { const n = this.data.next; n[kind] = (n[kind] || 0) + 1; return n[kind]; }
  save() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
    fs.renameSync(tmp, this.file);
  }

  ep(id) { return this.data.eps.find((e) => e.id === id) || null; }
  items(ep) { return this.data.items.filter((i) => i.ep === ep).sort((a, b) => a.seq - b.seq); }
  letters(ep) { return this.data.letters.filter((l) => l.ep === ep).sort((a, b) => a.id - b.id); }
  unread() { return this.data.letters.filter((l) => !l.read_at).sort((a, b) => a.id - b.id); }

  addEp(fields) { const e = { id: this.id('ep'), title: '', state: 'making', secret: false, error: null, at: Date.now(), heard_at: null, done_at: null, pos: 0, ...fields }; this.data.eps.push(e); this.save(); return e; }
  // 新排的一段一段放进去；seq 用小数，来信的回话可以插在两段中间
  addItems(ep, list, from = 0, step = 1, letter = null) {
    list.forEach((r, i) => this.data.items.push({ id: this.id('item'), ep, seq: from + step * (i + 1), letter, ...r }));
    this.save();
  }
  addLetter(text, ep = null) { const l = { id: this.id('letter'), ep, text, at: Date.now(), read_at: null }; this.data.letters.push(l); this.save(); return l; }
  addNote(text, by) {
    const n = { id: this.id('note'), text, by, at: Date.now() };
    this.data.notes.push(n);
    if (this.data.notes.length > 60) this.data.notes = this.data.notes.slice(-60);
    this.save(); return n;
  }
}
