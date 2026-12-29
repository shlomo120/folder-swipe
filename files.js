// File logic with no Electron in it, so test.js can run it under plain node.
const fs = require('fs/promises');
const path = require('path');
const { createHash, randomUUID } = require('crypto');
const { createReadStream } = require('fs');

const KINDS = {
  pdf: 'pdf', docx: 'docx', docm: 'docx', dotx: 'docx', pptx: 'pptx',
  xlsx: 'sheet', xlsm: 'sheet', xls: 'sheet', xlsb: 'sheet', ods: 'sheet', csv: 'csv', tsv: 'csv',
  html: 'html', htm: 'html', zip: 'zip',
  doc: 'office', dot: 'office', rtf: 'office', odt: 'office', ppt: 'office', pps: 'office', ppsx: 'office', odp: 'office',
};
for (const e of 'png jpg jpeg gif webp bmp ico svg avif jfif'.split(' ')) KINDS[e] = 'image';
for (const e of 'mp4 webm mkv mov m4v'.split(' ')) KINDS[e] = 'video';
for (const e of 'mp3 wav m4a ogg flac aac opus'.split(' ')) KINDS[e] = 'audio';
for (const e of 'txt md log json xml yml yaml ini cfg conf rdp py js ts jsx tsx css sh ps1 bat cmd vbs sql java kt c cpp h cs go rs toml drawio srt vtt eml ics vcf url reg'.split(' ')) KINDS[e] = 'text';

const extOf = name => path.extname(name).slice(1).toLowerCase();
const kindOf = name => KINDS[extOf(name)] || 'other';

// Half-finished downloads, Office lock files and Windows' own files are not the user's to sort.
const ignored = name => /^(~\$|\.)|^(desktop\.ini|thumbs\.db)$|\.(crdownload|part|partial|tmp|download)$/i.test(name);

const MAX_FILES = 20000;
const skippedDir = name => /^[.$]|^(node_modules|System Volume Information)$/i.test(name);

/** Files in a folder, and with deep also in the folders under it. Links to other places are not followed. */
async function list(dir, deep = false) {
  const out = await listOne(dir);
  if (!deep) return out;
  const waiting = [dir];
  while (waiting.length && out.length < MAX_FILES) {
    const at = waiting.shift();
    const subs = (await fs.readdir(at, { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory() && !skippedDir(e.name));
    for (const s of subs) {
      const p = path.join(at, s.name);
      waiting.push(p);
      out.push(...await listOne(p).catch(() => [])); // a folder without permission does not stop the rest
    }
  }
  return out.slice(0, MAX_FILES);
}

async function listOne(dir) {
  const out = [];
  const entries = (await fs.readdir(dir, { withFileTypes: true })).filter(e => e.isFile() && !ignored(e.name));
  await Promise.all(entries.map(async e => {
    const p = path.join(dir, e.name);
    try {
      const s = await fs.stat(p);
      // ponytail: "no blocks on disk" is how an online-only OneDrive file looks from node; the real attribute needs a native module.
      out.push({ path: p, name: e.name, ext: path.extname(e.name), kind: kindOf(e.name), size: s.size, mtime: s.mtimeMs, cloud: s.size > 4096 && s.blocks === 0 });
    } catch { /* vanished between readdir and stat */ }
  }));
  return out;
}

/** Hebrew error text, or null when the name is fine. */
function nameError(stem, ext) {
  if (!stem.trim()) return 'השם ריק';
  if (/[<>:"/\\|?*\x00-\x1f]/.test(stem)) return 'התווים האלה אסורים בשם: < > : " / \\ | ? *';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(stem.trim())) return 'השם הזה שמור ל-Windows';
  if ((stem.trim() + ext).length > 255) return 'השם ארוך מדי';
  return null;
}

async function rename(from, stem) {
  const ext = path.extname(from);
  const err = nameError(stem, ext);
  if (err) throw new Error(err);
  return place(from, path.join(path.dirname(from), stem.trim() + ext));
}

/** The one way a file changes its path: never over another file. */
async function place(from, to) {
  if (to === from) return from;
  // fs.rename overwrites silently on Windows, so look first. A change of letter case only is the same file.
  if (to.toLowerCase() !== from.toLowerCase() && await fs.lstat(to).then(() => true, () => false)) throw new Error('כבר יש קובץ בשם הזה');
  try { await fs.rename(from, to).catch(e => { if (e.code !== 'EXDEV') throw e; return copyMove(from, to); }); } catch (e) {
    if (e.code === 'ENOSPC') throw new Error('אין מספיק מקום ביעד');
    throw new Error(e.code === 'ENOENT' ? 'הקובץ כבר לא נמצא' : ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'הקובץ פתוח בתוכנה אחרת, או שאין הרשאה' : e.message);
  }
  return to;
}

const hash = async (file, end = Infinity) => { const h = createHash('sha256'); for await (const c of createReadStream(file, { end })) h.update(c); return h.digest('hex'); };

/** To another disk: copy, compare the content, and only then remove the source. */
async function copyMove(from, to) {
  const tmp = `${to}.${randomUUID()}.part`;
  try {
    const s = await fs.stat(from);
    await fs.copyFile(from, tmp, fs.constants.COPYFILE_EXCL);
    if (await hash(from) !== await hash(tmp)) throw new Error('העותק ביעד לא זהה למקור, ולכן הקובץ נשאר במקומו');
    await fs.utimes(tmp, s.atime, s.mtime);
    if (await fs.lstat(to).then(() => true, () => false)) throw new Error('כבר יש קובץ בשם הזה');
    await fs.rename(tmp, to);
  } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
  try { await fs.unlink(from); } catch (e) { await fs.rm(to, { force: true }); throw e; } // source in use: leave one copy, the original
}

/** Into a folder the user chose earlier. It is never created here: a missing one usually means an unplugged disk. */
async function moveTo(from, dir) {
  if (!await fs.stat(dir).then(s => s.isDirectory(), () => false)) throw new Error('תיקיית היעד לא נמצאה');
  if (path.resolve(dir).toLowerCase() === path.dirname(from).toLowerCase()) throw new Error('הקובץ כבר נמצא בתיקייה הזאת');
  return place(from, path.join(dir, path.basename(from)));
}

/** Groups of files with identical content. The first in each group is the one worth keeping: no "(1)" in its name, then the oldest. */
async function duplicates(files) {
  const by = (list, key) => { const m = new Map(); for (const [f, k] of list.map((f, i) => [f, key(f, i)])) if (k != null) m.set(k, [...(m.get(k) || []), f]); return [...m.values()].filter(g => g.length > 1); };
  const split = async (groups, end) => {
    const out = [];
    for (const g of groups) { const keys = []; for (const f of g) keys.push(await hash(f.path, end).catch(() => null)); out.push(...by(g, (_f, i) => keys[i])); }
    return out;
  };
  const sameSize = by(files.filter(f => f.size && !f.cloud), f => f.size);
  const groups = await split(await split(sameSize, 65535), Infinity); // the cheap look at the start spares most full reads
  const copy = f => /( ?\(\d+\)| - (copy|עותק)( \(\d+\))?)$/i.test(path.basename(f.name, f.ext)) ? 1 : 0;
  return groups.map(g => g.sort((a, b) => copy(a) - copy(b) || a.mtime - b.mtime || a.name.length - b.name.length)).sort((a, b) => b[0].size * (b.length - 1) - a[0].size * (a.length - 1));
}

/** Text found in a document, made fit for a file name; null when it says nothing new. */
function cleanName(raw, stem) {
  let s = String(raw || '').normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/^Microsoft (Word|PowerPoint|Excel) - /i, '')
    .replace(/\.(docx?|pptx?|xlsx?|pdf)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > 80) s = s.slice(0, 80).replace(/ \S*$/, '');
  s = s.replace(/[. ]+$/, '');
  if ((s.match(/\p{L}/gu) || []).length < 3 || s === stem || /^(untitled|document ?\d*|presentation ?\d*|מסמך ?\d*|מצגת ?\d*|ללא שם)$/i.test(s) || nameError(s, '')) return null;
  return s;
}

const folders = async dir => (await fs.readdir(dir, { withFileTypes: true })).filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name);

/** Moves into a folder directly under root. Says whether the folder is new. */
async function moveInto(from, name, root = path.dirname(from)) {
  name = name.trim();
  const err = nameError(name, '') || (/\.$/.test(name) ? 'שם תיקייה לא יכול להסתיים בנקודה' : null);
  if (err) throw new Error(err);
  const dir = path.join(root, name);
  if (dir.toLowerCase() === path.dirname(from).toLowerCase()) throw new Error('הקובץ כבר נמצא בתיקייה הזאת');
  const created = await fs.mkdir(dir).then(() => true, e => { if (e.code === 'EEXIST') return false; throw e; });
  try {
    // A junction could lead to another disk or a share.
    if (!(await fs.lstat(dir)).isDirectory()) throw new Error('יש כבר קובץ או קיצור בשם הזה');
    return { path: await place(from, path.join(dir, path.basename(from))), created };
  } catch (e) { if (created) await fs.rmdir(dir).catch(() => {}); throw e; }
}

/** Names inside a zip, from its central directory only, so a huge archive costs a small read. */
async function zipNames(file, max = 500) {
  const fh = await fs.open(file);
  try {
    const { size } = await fh.stat();
    const tail = Buffer.alloc(Math.min(size, 65557));
    await fh.read(tail, 0, tail.length, size - tail.length);
    const end = tail.lastIndexOf('PK\x05\x06', undefined, 'latin1');
    if (end < 0 || end + 22 > tail.length) throw new Error('not a zip');
    const total = tail.readUInt16LE(end + 10), cdSize = tail.readUInt32LE(end + 12), cdAt = tail.readUInt32LE(end + 16);
    if (cdAt === 0xffffffff || cdAt + cdSize > size) throw new Error('zip64 or damaged');
    const cd = Buffer.alloc(Math.min(cdSize, 4 << 20));
    await fh.read(cd, 0, cd.length, cdAt);
    const names = [];
    for (let i = 0; i + 46 <= cd.length && names.length < max && cd.readUInt32LE(i) === 0x02014b50;) {
      const n = cd.readUInt16LE(i + 28);
      const raw = cd.subarray(i + 46, i + 46 + n);
      const name = decode(raw);
      if (!name.endsWith('/')) names.push({ name, size: cd.readUInt32LE(i + 24) });
      i += 46 + n + cd.readUInt16LE(i + 30) + cd.readUInt16LE(i + 32);
    }
    return { names, total };
  } finally { await fh.close(); }
}

/** UTF-8 or UTF-16 when it is that, otherwise the old Hebrew Windows encoding. */
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  // stream: a text cut at the read limit may end in half a character, which is not an error
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf, { stream: true }); } catch { return new TextDecoder('windows-1255').decode(buf); }
}

async function readHead(file, max) {
  const fh = await fs.open(file);
  try {
    const buf = Buffer.alloc(Math.min((await fh.stat()).size, max));
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    return buf.subarray(0, bytesRead);
  } finally { await fh.close(); }
}

/** Decisions on disk. A decision holds only for the exact file it was made on: same size, same modified time. */
class Decisions {
  constructor(file) { this.file = file; this.items = {}; this.folder = null; this.shortcuts = []; this.office = false; this.deep = false; this.queue = Promise.resolve(); }
  async load() {
    try { Object.assign(this, JSON.parse(await fs.readFile(this.file, 'utf8'))); } catch (e) {
      // A damaged file is set aside, never overwritten.
      if (e.code !== 'ENOENT') await fs.rename(this.file, `${this.file}.damaged-${Date.now()}`);
    }
  }
  save() {
    const text = JSON.stringify({ folder: this.folder, shortcuts: this.shortcuts, office: this.office, deep: this.deep, items: this.items });
    const write = async () => { await fs.writeFile(this.file + '.new', text); await fs.rename(this.file + '.new', this.file); };
    return this.queue = this.queue.catch(() => {}).then(write);
  }
  get(f) { const d = this.items[f.path]; return d && d.size === f.size && d.mtime === f.mtime ? d.mark : null; }
  set(f, mark) { return this.setAll([[f, mark]]); }
  setAll(pairs) { for (const [f, mark] of pairs) if (mark) this.items[f.path] = { mark, size: f.size, mtime: f.mtime }; else delete this.items[f.path]; return this.save(); }
  move(from, to) { if (this.items[from] && from !== to) { this.items[to] = this.items[from]; delete this.items[from]; } return this.save(); }
}

/** Is p somewhere under dir? */
const within = (dir, p) => { const r = path.relative(dir, p); return !!r && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); };

module.exports = { MAX_FILES, within, list, folders, rename, moveInto, moveTo, copyMove, place, duplicates, cleanName, nameError, zipNames, decode, readHead, kindOf, extOf, Decisions };
