const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises'), os = require('os'), path = require('path');
const F = require('./files');
const dir = () => fs.mkdtemp(path.join(os.tmpdir(), 'fswipe-'));

test('rename keeps the extension and never overwrites', async () => {
  const d = await dir(), a = path.join(d, 'a.pdf');
  await fs.writeFile(a, 'A'); await fs.writeFile(path.join(d, 'b.pdf'), 'B');
  await assert.rejects(F.rename(a, 'B'), /כבר יש/);
  assert.equal(await fs.readFile(path.join(d, 'b.pdf'), 'utf8'), 'B');
  const he = await F.rename(a, ' חשבונית 12.2026 ');
  assert.equal(path.basename(he), 'חשבונית 12.2026.pdf');
  const up = await F.rename(await F.rename(he, 'abc'), 'ABC');
  assert.ok((await fs.readdir(d)).includes('ABC.pdf'), up);
  await assert.rejects(F.rename(path.join(d, 'gone.pdf'), 'x'), /לא נמצא/);
});
test('move into a subfolder and back, never over another file', async () => {
  const d = await dir(), a = path.join(d, 'a.pdf');
  await fs.writeFile(a, 'A');
  const m = await F.moveInto(a, 'חשבוניות');
  assert.deepEqual([m.created, await F.folders(d), await fs.readFile(m.path, 'utf8')], [true, ['חשבוניות'], 'A']);
  await fs.writeFile(a, 'other');
  await assert.rejects(F.moveInto(a, 'חשבוניות'), /כבר יש/); await assert.rejects(F.place(m.path, a), /כבר יש/);
  assert.equal(await fs.readFile(a, 'utf8'), 'other');
  for (const n of ['..', '../x', 'a.', '', 'C:']) await assert.rejects(F.moveInto(a, n), n);
  await fs.writeFile(path.join(d, 'plain'), ''); await assert.rejects(F.moveInto(a, 'plain'));
  await assert.rejects(F.moveInto(path.join(d, 'gone.pdf'), 'new'), /לא נמצא/);
  assert.deepEqual(await F.folders(d), ['חשבוניות']);
});
test('move to a chosen folder, and a verified copy to another disk', async () => {
  const d = await dir(), t = await dir(), a = path.join(d, 'a.bin');
  await fs.writeFile(a, 'data'); await fs.utimes(a, 1e9, 1e9);
  const to = await F.moveTo(a, t);
  assert.equal(await fs.readFile(to, 'utf8'), 'data');
  await assert.rejects(F.moveTo(to, path.join(t, 'missing')), /לא נמצאה/); await assert.rejects(F.moveTo(to, t), /כבר נמצא/);
  await F.copyMove(to, a);
  assert.deepEqual([await fs.readdir(t), await fs.readFile(a, 'utf8'), (await fs.stat(a)).mtimeMs], [[], 'data', 1e12]);
  await fs.writeFile(to, 'theirs'); await assert.rejects(F.copyMove(a, to), /כבר יש/);
  assert.deepEqual([await fs.readFile(a, 'utf8'), await fs.readFile(to, 'utf8'), await fs.readdir(t)], ['data', 'theirs', ['a.bin']]);
});
test('duplicates: same content only, the original first', async () => {
  const d = await dir(), big = Buffer.alloc(200000, 1), end = Buffer.from(big); end[199999] = 2;
  for (const [n, c] of [['r (1).pdf', big], ['r.pdf', big], ['sameStart.pdf', end], ['x.txt', 'ab'], ['y.txt', 'cd'], ['e1', ''], ['e2', '']]) await fs.writeFile(path.join(d, n), c);
  assert.deepEqual((await F.duplicates(await F.list(d))).map(g => g.map(f => f.name)), [['r.pdf', 'r (1).pdf']]);
});
test('suggested names', () => {
  assert.equal(F.cleanName('  חשבונית: 12/2026 \u200f', 'scan'), 'חשבונית 12 2026');
  assert.equal(F.cleanName('Microsoft Word - Report.docx', 'scan'), 'Report');
  for (const x of [null, '12', 'Untitled', 'scan', 'con']) assert.equal(F.cleanName(x, 'scan'), null);
  assert.ok(F.cleanName('מילה '.repeat(40), 's').length <= 80);
});
test('bad names are refused', () => {
  for (const n of ['', '  ', 'a/b', '..\\x', 'a:b', 'con', 'NUL.x', 'x'.repeat(260)]) assert.ok(F.nameError(n, '.txt'), n);
  assert.equal(F.nameError('דוח סופי (2)', '.docx'), null);
});
test('list skips folders and unfinished downloads', async () => {
  const d = await dir();
  for (const n of ['a.PDF', 'b.crdownload', '~$c.docx', 'desktop.ini', 'noext']) await fs.writeFile(path.join(d, n), 'x');
  await fs.mkdir(path.join(d, 'sub'));
  assert.deepEqual((await F.list(d)).map(f => [f.name, f.kind]).sort(), [['a.PDF', 'pdf'], ['noext', 'other']]);
});
test('with subfolders: finds them all, skips hidden ones, and files to the top folder', async () => {
  const d = await dir();
  for (const n of ['a/b/deep.txt', 'a/x.txt', '.git/h.txt', 'node_modules/n.txt']) { await fs.mkdir(path.dirname(path.join(d, n)), { recursive: true }); await fs.writeFile(path.join(d, n), n); }
  await fs.writeFile(path.join(d, 'top.txt'), ''); await fs.symlink(path.join(d, '.git'), path.join(d, 'link'), 'junction');
  assert.deepEqual((await F.list(d, true)).map(f => f.name).sort(), ['deep.txt', 'top.txt', 'x.txt']);
  assert.deepEqual((await F.list(d)).map(f => f.name), ['top.txt']);
  assert.equal((await F.moveInto(path.join(d, 'a/b/deep.txt'), 'filed', d)).path, path.join(d, 'filed', 'deep.txt'));
  await assert.rejects(F.moveInto(path.join(d, 'a', 'x.txt'), 'A', d), /כבר נמצא/);
  assert.deepEqual([path.join(d, 'a', 'x'), d, path.dirname(d), d + '2', path.join(d, '..', 'x'), 'Z:\\x', path.join(d, '..x')].map(p => F.within(d, p)), [true, false, false, false, false, false, true]);
});
test('decisions survive a restart, follow a rename, and lapse when the file changes', async () => {
  const file = path.join(await dir(), 's.json'), f = { path: 'C:\\x\\a.txt', size: 1, mtime: 5 };
  const s = new F.Decisions(file);
  s.set(f, 'keep'); await s.set(f, 'trash');
  const t = new F.Decisions(file); await t.load();
  assert.equal(t.get(f), 'trash');
  assert.equal(t.get({ ...f, size: 2 }), null);
  await t.move(f.path, 'C:\\x\\b.txt');
  assert.equal(t.get({ ...f, path: 'C:\\x\\b.txt' }), 'trash'); assert.equal(t.get(f), null);
  await fs.writeFile(file, '{broken'); await new F.Decisions(file).load();
  assert.ok((await fs.readdir(path.dirname(file))).some(n => n.includes('damaged')));
});
test('text decoding: utf-8, cut utf-8, windows-1255, utf-16', () => {
  const he = Buffer.from('שלום');
  assert.equal(F.decode(he), 'שלום');
  assert.equal(F.decode(he.subarray(0, 7)), 'שלו');
  assert.equal(F.decode(Buffer.from([0xf9, 0xec, 0xe5, 0xed])), 'שלום');
  assert.equal(F.decode(Buffer.from('\ufeffשלום', 'utf16le')), 'שלום');
});
test('zip names, Hebrew included; a damaged zip is an error', async () => {
  const d = await dir(), JSZip = require('jszip'), z = new JSZip();
  z.file('תיקייה/שלום.txt', 'hello'); z.file('b.txt', 'x');
  const p = path.join(d, 'a.zip'); await fs.writeFile(p, await z.generateAsync({ type: 'nodebuffer' }));
  assert.deepEqual((await F.zipNames(p)).names.map(n => n.name), ['תיקייה/שלום.txt', 'b.txt']);
  await fs.writeFile(p, 'junk'); await assert.rejects(F.zipNames(p));
});
