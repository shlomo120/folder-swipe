const { app, BrowserWindow, ipcMain, dialog, shell, session, nativeImage, protocol } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { pathToFileURL } = require('url');
const F = require('./files');
const { toPdf, appFor } = require('./office');

if (process.env.FSWIPE_DATA) app.setPath('userData', process.env.FSWIPE_DATA); // tests keep their own decisions
if (!app.requestSingleInstanceLock()) app.quit();

// The sandboxed preview frame may not load file: scripts, so it gets exactly these files over its own scheme.
const LIB = 'node_modules/';
const PREVIEW_FILES = ['preview.html', 'preview.js', LIB + 'jszip/dist/jszip.min.js', LIB + 'docx-preview/dist/docx-preview.min.js', LIB + 'pptx-preview/dist/pptx-preview.umd.js', LIB + 'xlsx/dist/xlsx.full.min.js', LIB + 'pdfjs-dist/build/pdf.min.mjs', LIB + 'pdfjs-dist/build/pdf.worker.min.mjs'];
protocol.registerSchemesAsPrivileged([{ scheme: 'fswipe', privileges: { standard: true, secure: true, corsEnabled: true } }]);

const moves = new Map(); // where each moved file came from, for undo
let win, state, folder = null;
// Opening these runs a document viewer. Scripts and installers from Downloads are only ever shown in their folder.
const OPENABLE = new Set(['pdf', 'docx', 'pptx', 'sheet', 'csv', 'image', 'video', 'audio', 'office']);
const officeDir = path.join(app.getPath('temp'), `folder-swipe-${process.pid}`);
const isKey = c => /^(Key[A-Z]|Digit[0-9])$/.test(c); // the physical key, so it works in Hebrew and in English

const inFolder = p => { if (typeof p !== 'string' || !folder || path.normalize(p) !== p || !F.within(folder, p)) throw new Error('הקובץ מחוץ לתיקייה'); return p; };
const statOf = async p => { const s = await fs.stat(inFolder(p)); return { path: p, size: s.size, mtime: s.mtimeMs }; };

async function scan(dir) {
  const files = await F.list(dir, state.deep);
  folder = dir;
  state.folder = dir;
  await state.save();
  return { folder: dir, full: files.length === F.MAX_FILES, files: files.map(f => ({ ...f, rel: path.relative(dir, path.dirname(f.path)), url: pathToFileURL(f.path).href, mark: state.get(f) })) };
}

async function moved(from, to, created) {
  moves.set(to, { from, created });
  delete state.items[from];
  // Filed under the same folder: it is sorted, so a scan with subfolders must not bring it back.
  if (F.within(folder, to)) { const s = await fs.stat(to); state.items[to] = { mark: 'keep', size: s.size, mtime: s.mtimeMs }; }
  await state.save();
  return to;
}

const api = {
  start: () => ({ shortcuts: state.shortcuts, office: state.office, deep: state.deep, last: state.folder, downloads: app.getPath('downloads') }),
  scan: dir => scan(dir),
  async pick() {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath: folder || app.getPath('downloads') });
    return r.canceled ? null : scan(r.filePaths[0]);
  },
  // The renderer sends what it showed; if the file changed since, the mark simply will not hold.
  mark: pairs => state.setAll(pairs.map(([f, mark]) => [{ path: inFolder(f.path), size: f.size, mtime: f.mtime }, ['keep', 'trash'].includes(mark) ? mark : null])),
  duplicates: async () => (await F.duplicates((await F.list(folder, state.deep)).filter(f => state.get(f) !== 'trash'))).map(g => g.map(f => f.path)),
  cleanName: (raw, stem) => F.cleanName(raw, stem),
  async setShortcut(code) {
    if (!isKey(code)) throw new Error('אפשר לבחור אות או ספרה');
    const old = state.shortcuts.find(s => s.code === code);
    const r = await dialog.showOpenDialog(win, { title: `לאן ${code.slice(-1)} מעביר?`, buttonLabel: 'בחר יעד', properties: ['openDirectory', 'createDirectory', 'promptToCreate'], defaultPath: old?.dir || folder || undefined });
    if (r.canceled) return state.shortcuts;
    state.shortcuts = [...state.shortcuts.filter(s => s.code !== code), { code, dir: r.filePaths[0] }].sort((a, b) => a.code.localeCompare(b.code));
    await state.save();
    return state.shortcuts;
  },
  async removeShortcut(code) { state.shortcuts = state.shortcuts.filter(s => s.code !== code); await state.save(); return state.shortcuts; },
  async setDeep(on) { state.deep = on === true; await state.save(); return folder ? scan(folder) : null; },
  async setOffice(on) { state.office = on === true; await state.save(); return state.office; },
  /** Office opens the file without its Protected View, so a file that came from the internet needs the user's word first. */
  async office(p, trusted) {
    if (!state.office) throw new Error('התצוגה המדויקת כבויה');
    if (!appFor(F.extOf(inFolder(p)))) throw new Error('לא קובץ Office');
    const zone = await fs.readFile(p + ':Zone.Identifier', 'utf8').catch(() => '');
    if (trusted !== true && /ZoneId=[34]/.test(zone)) return { ask: true };
    return { url: pathToFileURL(await toPdf(p, officeDir)).href };
  },
  async rename(p, stem) {
    const to = await F.rename(inFolder(p), String(stem));
    await state.move(p, to);
    return { path: to, name: path.basename(to), url: pathToFileURL(to).href };
  },
  folders: () => F.folders(folder),
  async move(p, name) {
    const r = await F.moveInto(inFolder(p), String(name), folder);
    return moved(p, r.path, r.created);
  },
  async moveByKey(p, code) {
    const s = state.shortcuts.find(x => x.code === code);
    if (!s) throw new Error('אין קיצור כזה');
    return moved(p, await F.moveTo(inFolder(p), s.dir), false);
  },
  async moveBack(p) {
    const m = moves.get(p);
    if (!m) throw new Error('אין מה להחזיר');
    await F.place(p, m.from); moves.delete(p); delete state.items[p]; await state.save();
    if (m.created) await fs.rmdir(path.dirname(p)).catch(() => {}); // removes it only when empty
  },
  async resetKept() {
    for (const [p, d] of Object.entries(state.items)) if ((state.deep ? F.within(folder, p) : path.dirname(p) === folder) && d.mark === 'keep') delete state.items[p];
    await state.save();
    return scan(folder);
  },
  async trash(paths) {
    const out = [];
    for (const p of paths) {
      try {
        if (state.get(await statOf(p)) !== 'trash') throw new Error('הקובץ השתנה מאז שסומן, ולכן לא נמחק. הוא יחזור למיון');
        await shell.trashItem(p);
        delete state.items[p];
        out.push({ path: p, ok: true });
      } catch (e) {
        if (e.code === 'ENOENT') delete state.items[p];
        out.push({ path: p, ok: false, error: e.code === 'ENOENT' ? 'הקובץ כבר לא נמצא' : /[א-ת]/.test(e.message) ? e.message : 'Windows לא העביר אותו לסל המיחזור. אולי הוא פתוח בתוכנה אחרת' });
      }
    }
    await state.save();
    return out;
  },
  text: async p => F.decode(await F.readHead(inFolder(p), 300_000)),
  bytes: p => fs.readFile(inFolder(p)),
  zip: p => F.zipNames(inFolder(p)),
  async icon(p) {
    inFolder(p);
    const img = await nativeImage.createThumbnailFromPath(p, { width: 256, height: 256 }).catch(() => app.getFileIcon(p, { size: 'large' }));
    return img.toDataURL();
  },
  show: p => shell.showItemInFolder(inFolder(p)),
  async open(p) { if (OPENABLE.has(F.kindOf(inFolder(p)))) return shell.openPath(p); },
};

app.whenReady().then(async () => {
  state = new F.Decisions(path.join(app.getPath('userData'), 'decisions.json'));
  await state.load();

  protocol.handle('fswipe', async req => {
    const name = new URL(req.url).pathname.slice(1);
    if (!PREVIEW_FILES.includes(name)) return new Response('', { status: 404 });
    return new Response(await fs.readFile(path.join(__dirname, name)), { headers: { 'content-type': name.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8', 'access-control-allow-origin': '*' } });
  });

  // Previewed files are untrusted. Nothing on screen may reach the network, including \\server\share, which would leak the Windows login.
  session.defaultSession.webRequest.onBeforeRequest((d, done) => {
    let u; try { u = new URL(d.url); } catch { return done({ cancel: true }); }
    const ownShare = folder && u.protocol === 'file:' && u.host && d.url.startsWith(pathToFileURL(folder).href + '/');
    done({ cancel: !['file:', 'fswipe:', 'about:', 'data:', 'blob:', 'chrome-extension:', 'chrome:', 'devtools:'].includes(u.protocol) || (u.protocol === 'file:' && !!u.host && !ownShare) });
  });
  session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
  session.defaultSession.on('will-download', e => e.preventDefault());

  for (const [name, fn] of Object.entries(api)) ipcMain.handle(name, async (e, ...a) => {
    if (e.senderFrame !== win.webContents.mainFrame) throw new Error('blocked');
    try { return { value: await fn(...a) }; } catch (err) { return { error: err.message }; }
  });

  win = new BrowserWindow({
    width: 1180, height: 860, minWidth: 720, minHeight: 560, backgroundColor: '#141416', autoHideMenuBar: true, title: 'Folder Swipe', show: !process.env.FSWIPE_HIDDEN,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, plugins: true, spellcheck: false, backgroundThrottling: false },
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  // A click inside a PDF or a document moves the keyboard there; the shortcuts must still work.
  win.webContents.on('before-input-event', (e, i) => {
    const f = win.webContents.focusedFrame;
    if (i.type !== 'keyDown' || !f || f === win.webContents.mainFrame) return;
    if (['ArrowRight', 'ArrowLeft', 'F2', 'F3', 'Escape'].includes(i.key) || (i.control && i.code === 'KeyZ') || (!i.control && !i.alt && !i.meta && state.shortcuts.some(s => s.code === i.code))) { e.preventDefault(); win.webContents.send('key', { key: i.key, code: i.code, ctrlKey: i.control, repeat: i.isAutoRepeat }); }
  });
  await win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('will-quit', () => require('fs').rmSync(officeDir, { recursive: true, force: true }));
app.on('window-all-closed', () => app.quit());
app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
