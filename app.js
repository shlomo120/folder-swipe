const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const KIND_NAMES = { all: 'הכול', pdf: 'PDF', docx: 'Word', sheet: 'Excel', pptx: 'PowerPoint', image: 'תמונות', video: 'וידאו', audio: 'שמע', text: 'טקסט וקוד', csv: 'CSV', html: 'HTML', zip: 'ZIP', office: 'Office ישן', other: 'אחר' };
const SORTS = { new: (a, b) => b.mtime - a.mtime, old: (a, b) => a.mtime - b.mtime, big: (a, b) => b.size - a.size, name: (a, b) => a.name.localeCompare(b.name, 'he', { numeric: true }) };
const RENDER_LIMIT = 40e6; // Word, Excel and PowerPoint above this take too long to draw

let folder = '', files = [], current = null, undo = [], busy = false, token = 0, peek = null, shortcuts = [], officeOn = false;

const size = n => { const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1000 && i < 3) { n /= 1024; i++; } return `\u2066${n >= 100 || !i ? Math.round(n) : n.toFixed(1)} ${u[i]}\u2069`; };
const count = n => n === 1 ? 'קובץ אחד' : `${n.toLocaleString('he')} קבצים`;
const marked = () => files.filter(f => f.mark === 'trash').sort(SORTS.big);
const total = l => l.reduce((s, f) => s + f.size, 0);
const nameCell = f => el('span', { className: 'n' }, el('bdi', { textContent: f.name }), ...(f.rel ? [el('span', { className: 'at', textContent: f.rel })] : []));
const stem = f => f.ext ? f.name.slice(0, -f.ext.length) : f.name;
const toast = t => { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 2600); };
const view = id => { for (const v of ['home', 'sort-view', 'done', 'review', 'bulk']) $(v).hidden = v !== id; $('bar').hidden = id === 'home'; };
const visible = id => !$(id).hidden;

function opened(r) {
  if (!r) return;
  ({ folder, files } = r); peek = null; undo = []; current = null;
  const have = new Set(files.map(f => f.kind)), was = $('kind').value;
  $('kind').replaceChildren(...Object.entries(KIND_NAMES).filter(([k]) => k === 'all' || have.has(k)).map(([k, n]) => el('option', { value: k, textContent: n })));
  $('kind').value = have.has(was) ? was : 'all';
  if (r.full) toast(`יש כאן יותר מדי קבצים. מוצגים ${files.length.toLocaleString('he')} הראשונים`);
  $('folder').textContent = folder.split(/[\\/]/).filter(Boolean).pop() || folder; $('folder').title = `${folder}\nלחיצה מחליפה תיקייה`;
  next();
}

const minSize = () => +$('min').value;
const queue = () => files.filter(f => !f.mark && f.size >= minSize() && ($('kind').value === 'all' || f.kind === $('kind').value)).sort(SORTS[$('sort').value]);

function bar() {
  const m = marked(), left = queue().length;
  $('progress').textContent = left ? `${left === 1 ? 'נשאר' : 'נשארו'} ${count(left)}` : '';
  $('toReview').textContent = m.length ? `למחיקה: ${m.length} (${size(total(m))})` : 'למחיקה: 0';
  $('toReview').disabled = !m.length;
  $('peekBack').hidden = !peek; $('toList').hidden = $('toDups').hidden = !!peek; $('peekBack').textContent = peek?.mode === 'dups' ? 'חזרה לכפולים (Esc)' : 'חזרה לרשימה (Esc)';
  $('undo').disabled = $('doneUndo').disabled = !undo.length;
}

/** Shows the given file, or the first one still waiting. A file opened from the list or the duplicates leads back there. */
function next(f) {
  if (!f && peek) return backToBulk();
  f ??= queue()[0];
  current = f || null; bar();
  const card = $('card'); card.className = ''; card.style.cssText = ''; stamps(0);
  if (!current) {
    clearBody(); view('done');
    const m = marked(), filtered = $('kind').value !== 'all' && files.some(x => !x.mark && x.size >= minSize());
    const small = files.filter(x => !x.mark && x.size < minSize()).length;
    $('doneTitle').textContent = !files.length ? 'אין כאן קבצים' : filtered ? `סיימת את כל ה-${KIND_NAMES[$('kind').value]}` : small ? 'עברת על כל הקבצים הגדולים' : 'עברת על כל הקבצים';
    $('doneText').textContent = !files.length ? $('deep').checked ? 'לא נמצאו קבצים גם בתיקיות המשנה.' : 'אם יש בה תיקיות משנה, סמן "תיקיות משנה" למעלה.' : m.length ? `${count(m.length)} מחכים לאישור מחיקה.` : 'אין קבצים שמחכים למחיקה.';
    if (small) $('doneText').textContent += ` לפי הגודל שבחרת, ${small === 1 ? 'קובץ קטן אחד לא הוצג' : `${count(small)} קטנים לא הוצגו`}.`;
    $('doneReview').hidden = !m.length; $('doneReview').textContent = `לאישור המחיקה (${size(total(m))})`;
    $('doneReset').hidden = !files.some(x => x.mark === 'keep');
    return;
  }
  view('sort-view');
  fillHead(); preview(current); suggestName(current);
}

function fillHead() {
  const f = current;
  $('name').value = stem(f); $('ext').textContent = f.ext; nameError(''); $('suggest').hidden = true;
  $('size').textContent = size(f.size);
  $('date').textContent = new Date(f.mtime).toLocaleString('he', { dateStyle: 'medium', timeStyle: 'short' });
  $('where').textContent = f.rel; $('where').title = f.rel;
  $('open').hidden = ['text', 'html', 'zip', 'other'].includes(f.kind);
}

function clearBody() {
  token++;
  for (const v of $('body').querySelectorAll('video,audio')) { v.pause(); v.removeAttribute('src'); v.load(); }
  $('body').replaceChildren(); $('officeAsk').hidden = true;
}

async function preview(f, force) {
  clearBody();
  const mine = token, body = $('body'), put = (...n) => { if (mine === token) body.replaceChildren(...n); };
  if (f.cloud && !force) return put(el('div', { className: 'info' }, el('p', { textContent: 'הקובץ נמצא רק בענן. תצוגה תוריד אותו למחשב.' }), el('button', { textContent: 'הורד והצג', onclick: () => preview(f, true) })));
  if (officeOn && OFFICE.test(f.ext)) exact(f, mine);
  try {
    if (f.kind === 'pdf') return put(el('iframe', { src: f.url + '#navpanes=0&view=FitH', title: f.name }));
    if (f.kind === 'image') { const i = el('img', { className: 'pic', src: f.url, alt: '' }); i.onerror = () => info(f, put); return put(i); }
    if (f.kind === 'video') { const v = el('video', { src: f.url, controls: true, muted: true, autoplay: true }); v.onerror = () => mine === token && info(f, put, 'אי אפשר לנגן את הקובץ הזה כאן.'); return put(v); }
    if (f.kind === 'audio') return put(el('audio', { src: f.url, controls: true }));
    if (f.kind === 'text') return put(el('pre', { textContent: await api.text(f.path) || '(הקובץ ריק)', tabIndex: 0 }));
    // No scripts, and the app's own policy blocks everything the page tries to load from the network.
    if (f.kind === 'html') { const i = el('iframe', { title: f.name }); i.setAttribute('sandbox', ''); i.srcdoc = await api.text(f.path); return put(i); }
    if (f.kind === 'zip') {
      const z = await api.zip(f.path);
      return put(el('div', { className: 'info' }, el('div', { textContent: `פריטים בארכיון: ${z.total}` + (z.total > 500 ? ', מוצגים הראשונים' : '') }),
        el('ol', {}, ...z.names.map(n => el('li', {}, el('span', { textContent: n.name, dir: 'auto' }), el('span', { textContent: size(n.size) }))))));
    }
    if (['docx', 'pptx', 'sheet', 'csv'].includes(f.kind) && f.size <= RENDER_LIMIT) {
      const data = f.kind === 'csv' ? { kind: 'sheet', text: await api.text(f.path) } : { kind: f.kind, bytes: new Uint8Array(await api.bytes(f.path)).buffer };
      if (mine !== token) return;
      const frame = el('iframe', { src: 'fswipe://app/preview.html', title: f.name }); frame.setAttribute('sandbox', 'allow-scripts');
      frame.onload = () => frame.contentWindow?.postMessage(data, '*');
      frame.failed = () => info(f, put, 'לא הצלחתי להציג את הקובץ. אולי הוא פגום או מוגן בסיסמה.');
      return put(frame);
    }
    info(f, put, f.kind === 'office' ? (officeOn ? ' ' : 'סוג Office ישן. אפשר להציג אותו אם מפעילים "תצוגת Office מדויקת" בהגדרות.') : f.size > RENDER_LIMIT && f.kind !== 'other' ? 'הקובץ גדול מדי לתצוגה מקדימה.' : '');
  } catch { info(f, put, 'לא הצלחתי לקרוא את הקובץ.'); }
}
addEventListener('message', e => { const fr = $('body').querySelector('iframe'); if (fr?.failed && e.source === fr.contentWindow && e.data?.ok === false) { console.warn(e.data.error); fr.failed(); } });

// ---- exact preview through Office, only when switched on. The quick preview stays up until it is ready.
const OFFICE = /^\.(docx?|docm|dotx?|rtf|odt|xlsx?|xlsm|xlsb|ods|pptx?|ppsx?|odp)$/i;
function officeBar(text, button, onclick) { const [t, b] = $('officeAsk').children; t.textContent = text; b.hidden = !button; b.textContent = button || ''; b.onclick = onclick; $('officeAsk').hidden = !text; }
async function exact(f, mine, trusted) {
  officeBar('מכין תצוגה מדויקת ב-Office…');
  try {
    const r = await api.office(f.path, trusted);
    if (mine !== token) return;
    if (r.ask) return officeBar('הקובץ הגיע מהאינטרנט. תצוגה מדויקת פותחת אותו ב-Office בלי "תצוגה מוגנת", עם מאקרו חסום.', 'אני סומך על הקובץ, הצג', () => exact(f, mine, true));
    officeBar(''); $('body').replaceChildren(el('iframe', { src: r.url + '#navpanes=0&view=FitH', title: f.name }));
  } catch (e) { console.warn(e.message); if (mine === token) officeBar('Office לא הצליח להציג את הקובץ. אולי הוא מוגן בסיסמה.'); }
}

// ---- a better name, taken from the document itself
async function suggestName(f) {
  const mine = token;
  if (f.cloud || f.size > RENDER_LIMIT) return;
  await new Promise(r => setTimeout(r, 250)); // nothing to do for a file that is swiped straight away
  if (mine !== token) return;
  let raw = null;
  try {
    if (['pdf', 'docx', 'pptx'].includes(f.kind)) raw = await inFrame({ suggest: f.kind, bytes: new Uint8Array(await api.bytes(f.path)).buffer }, () => mine === token);
    else if (/^\.(txt|md)$/i.test(f.ext)) raw = (await api.text(f.path)).split('\n').find(l => /\p{L}{2}/u.test(l))?.replace(/^[#\s*>-]+/, '');
    else if (f.kind === 'html') raw = new DOMParser().parseFromString(await api.text(f.path), 'text/html').title;
    const name = raw && await api.cleanName(raw, stem(f));
    if (!name || mine !== token) return;
    $('suggest').replaceChildren('שם מוצע: ', el('bdi', { textContent: name }), el('kbd', { textContent: 'F3' }));
    $('suggest').name = name; $('suggest').title = name; $('suggest').hidden = false;
  } catch { /* no suggestion */ }
}
function inFrame(data, wanted) {
  return new Promise(done => {
    const fr = el('iframe', { src: 'fswipe://app/preview.html', hidden: true }); fr.setAttribute('sandbox', 'allow-scripts');
    const end = v => { clearInterval(watch); removeEventListener('message', got); fr.remove(); done(v); };
    const got = e => { if (e.source === fr.contentWindow) end(typeof e.data?.text === 'string' ? e.data.text : null); };
    const t0 = Date.now(), watch = setInterval(() => { if (!wanted() || Date.now() - t0 > 15000) end(null); }, 200);
    addEventListener('message', got); fr.onload = () => fr.contentWindow.postMessage(data, '*'); document.body.append(fr);
  });
}
async function useSuggestion() {
  if ($('suggest').hidden || busy) return;
  $('name').value = $('suggest').name;
  if (await commitName()) $('suggest').hidden = true;
}
$('suggest').onclick = useSuggestion;

async function info(f, put, note = 'אין תצוגה מקדימה לסוג הקובץ הזה.') {
  const box = el('div', { className: 'info' }, el('div', { textContent: note || 'אין תצוגה מקדימה לסוג הקובץ הזה.' }));
  put(box);
  try { box.prepend(el('img', { src: await api.icon(f.path), alt: '' })); } catch { /* no icon, the text is enough */ }
}

// ---- decisions
async function setMarks(list, mark) {
  await api.mark(list.map(f => [f, mark]));
  undo.push({ marks: list.map(f => ({ f, was: f.mark })) });
  for (const f of list) f.mark = mark;
}
async function decide(mark) {
  if (busy || !current || !visible('sort-view')) return;
  busy = true;
  try {
    if (!await commitName()) return;
    const f = current;
    await setMarks([f], mark);
    const card = $('card'), dir = mark === 'trash' ? 1 : -1;
    stamps(dir); card.classList.add('fly'); card.style.transform = `translateX(${dir * 110}%) rotate(${dir * 5}deg)`; card.style.opacity = 0;
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) await new Promise(r => setTimeout(r, 200));
    next();
  } catch (e) { snapBack(); toast(e.message); } finally { busy = false; }
}

async function undoLast() {
  if (busy || !undo.length || visible('review') || visible('bulk')) return;
  busy = true;
  const step = undo.at(-1);
  try {
    if (step.movedTo) {
      await api.moveBack(step.movedTo); files.push(step.f); toast('הקובץ חזר');
    } else if (step.stem != null) {
      clearBody(); // the viewer may hold the file open
      Object.assign(step.f, await api.rename(step.f.path, step.stem));
      toast('השם הקודם חזר');
    } else { await api.mark(step.marks.map(({ f, was }) => [f, was])); for (const { f, was } of step.marks) f.mark = was; }
    undo.pop();
    const back = step.f || step.marks[0].f;
    if (step.marks?.length > 1) toast(`בוטל הסימון של ${count(step.marks.length)}`);
    next(back.mark ? undefined : back);
  } catch (e) { toast(e.message); if (current) preview(current); } finally { busy = false; }
}

// ---- move to a subfolder
// The last folder used comes first, so ↑ and Enter repeat it.
const recent = () => JSON.parse(localStorage.getItem('recent:' + folder) || '[]');
let dirs = [];
async function openMover() {
  if (busy || !current || !visible('sort-view') || $('mover').open || !await commitName()) return;
  try { dirs = await api.folders(); } catch (e) { return toast(e.message); }
  const r = recent(), rank = n => r.includes(n) ? r.indexOf(n) : 1e9;
  dirs.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'he', { numeric: true }));
  $('moveName').value = ''; drawDirs(); $('mover').showModal(); $('moveName').focus();
}
function drawDirs() {
  const q = $('moveName').value.trim(), low = q.toLowerCase(), hits = dirs.filter(n => n.toLowerCase().includes(low));
  const exact = hits.findIndex(n => n.toLowerCase() === low);
  if (exact > 0) hits.unshift(...hits.splice(exact, 1));
  $('moveErr').textContent = '';
  $('moveList').replaceChildren(...hits.map(n => el('button', { textContent: n, dir: 'auto', onclick: () => moveTo(n) })),
    ...(q && exact < 0 ? [el('button', { textContent: `תיקייה חדשה: ${q}`, onclick: () => moveTo(q) })] : []));
}
async function moveCurrent(send) {
  const f = current;
  clearBody(); // a playing video holds the file open
  const movedTo = await send(f);
  files = files.filter(x => x !== f); undo.push({ f, movedTo });
}
const base = p => p.split(/[\\/]/).filter(Boolean).pop() || p;
async function moveByKey(s) {
  if (busy || !current || !await commitName() || busy) return;
  busy = true; const f = current;
  try { toast('מעביר…'); await moveCurrent(x => api.moveByKey(x.path, s.code)); toast(`עבר אל ${base(s.dir)}`); next(); }
  catch (e) { toast(e.message); preview(f); } finally { busy = false; }
}
async function moveTo(name) {
  if (busy) return; busy = true;
  const f = current;
  try {
    await moveCurrent(x => api.move(x.path, name));
    localStorage.setItem('recent:' + folder, JSON.stringify([name, ...recent().filter(n => n !== name)].slice(0, 20)));
    $('mover').close(); toast(`עבר אל ${name}`); next();
  } catch (e) { $('moveErr').textContent = e.message; preview(f); } finally { busy = false; }
}
$('move').onclick = openMover; $('moveName').oninput = drawDirs;
$('moveForm').onsubmit = e => { e.preventDefault(); $('moveList').firstElementChild?.click(); };

// ---- rename
const nameError = t => { $('nameErr').textContent = t; $('name').setAttribute('aria-invalid', !!t); };
let naming = null;
/** True when the name on screen is the name on disk. Enter, leaving the field and deciding can all ask at once; they share one rename. */
const commitName = () => naming ??= (async () => {
  const f = current, want = $('name').value.trim();
  if (!f || want === stem(f)) { if (f) { $('name').value = stem(f); nameError(''); } return true; }
  const old = stem(f);
  try {
    const live = f.kind === 'video' || f.kind === 'audio';
    if (live) clearBody();
    Object.assign(f, await api.rename(f.path, want));
    undo.push({ f, stem: old }); nameError(''); $('name').value = stem(f); bar(); toast('השם שונה');
    if (live) preview(f);
    return true;
  } catch (e) { nameError(e.message); $('name').focus(); return false; }
})().finally(() => naming = null);

$('name').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); commitName().then(ok => ok && $('name').blur()); }
  if (e.key === 'Escape') { $('name').value = stem(current); nameError(''); $('name').blur(); }
});
$('name').addEventListener('blur', () => commitName());

// ---- keyboard
function key(k) {
  if (k.repeat || $('mover').open || $('settings').open || !visible('sort-view') && !visible('done')) return false;
  if (k.ctrlKey && k.code === 'KeyZ') undoLast();
  else if (k.key === 'ArrowRight') decide('trash');
  else if (k.key === 'ArrowLeft') decide('keep');
  else if (k.key === 'ArrowUp' && document.activeElement.tagName !== 'PRE') openMover(); // in a text or a PDF that was clicked, up scrolls
  else if (k.key === 'F3') useSuggestion();
  else if (k.key === 'Escape' && peek && !document.fullscreenElement) leavePeek();
  else if (k.key === 'F2') { window.focus(); $('name').focus(); $('name').select(); }
  else {
    const s = !k.ctrlKey && !k.altKey && !k.metaKey && shortcuts.find(x => x.code === k.code);
    if (!s || !visible('sort-view')) return false;
    moveByKey(s);
  }
  return true;
}
// Capture, so a focused video does not seek instead. The name field keeps its own arrows and Ctrl+Z.
addEventListener('keydown', e => { if (!['SELECT', 'INPUT'].includes(e.target.tagName) && key(e)) e.preventDefault(); }, true);
api.onKey(key);

// ---- drag
const stamps = p => { document.querySelector('.stamp.trash').style.opacity = Math.min(1, Math.max(0, p)); document.querySelector('.stamp.keep').style.opacity = Math.min(1, Math.max(0, -p)); };
const snapBack = () => { $('card').className = 'back'; $('card').style.transform = ''; $('card').style.opacity = ''; stamps(0); };
let drag = null;
$('card').addEventListener('pointerdown', e => {
  if (busy || e.button || e.target.closest('input,button,video,audio,pre,ol')) return;
  drag = { x: e.clientX, t: e.timeStamp }; $('card').setPointerCapture(e.pointerId); $('card').className = 'dragging';
});
$('card').addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  $('card').style.transform = `translateX(${dx}px) rotate(${dx / 90}deg)`; stamps(dx / 140);
});
const drop = e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, fast = Math.abs(dx) > 50 && Math.abs(dx) / (e.timeStamp - drag.t) > .8; drag = null;
  if (e.type === 'pointerup' && (Math.abs(dx) > 140 || fast)) { $('card').classList.remove('dragging'); decide(dx > 0 ? 'trash' : 'keep').then(() => { if (current && !current.mark && $('card').style.transform) snapBack(); }); } else snapBack();
};
$('card').addEventListener('pointerup', drop); $('card').addEventListener('pointercancel', drop);

// ---- shortcuts, their legend and the settings
const keyName = code => code.slice(-1);
const target = s => el('span', {}, el('bdi', { textContent: base(s.dir) }), el('small', { textContent: s.dir, dir: 'ltr' }));
function setShortcuts(list) {
  shortcuts = list;
  const fixed = [['→', 'סמן למחיקה'], ['←', 'שמור'], ['↑', 'העבר לתיקייה'], ['F2', 'שנה שם'], ['F3', 'קבל את השם המוצע'], ['Ctrl+Z', 'בטל צעד'], ['Esc', 'חזרה לכפולים או לרשימה']];
  $('legendList').replaceChildren(
    ...list.map(s => el('button', { className: 'keyrow', onclick: () => moveByKey(s) }, el('kbd', { textContent: keyName(s.code) }), target(s))),
    ...(list.length ? [] : [el('p', { textContent: 'עוד לא הגדרת קיצורים להעברה.' })]),
    ...fixed.map(([k, t]) => el('div', { className: 'keyrow' }, el('kbd', { textContent: k }), el('span', { textContent: t }))));
  $('keyList').replaceChildren(...list.map(s => el('div', { className: 'keyrow' }, el('kbd', { textContent: keyName(s.code) }), target(s),
    el('button', { textContent: 'שנה יעד', onclick: () => editKey(s.code) }),
    el('button', { textContent: 'הסר', onclick: () => api.removeShortcut(s.code).then(setShortcuts, e => $('keyErr').textContent = e.message) }))));
}
const editKey = code => api.setShortcut(code).then(setShortcuts).catch(e => $('keyErr').textContent = e.message);
let catching = false;
const catchKey = on => { catching = on; $('keyNew').textContent = on ? 'לחץ עכשיו על אות או ספרה…' : 'קיצור חדש'; };
$('keyNew').onclick = () => { $('keyErr').textContent = ''; catchKey(!catching); };
$('keyNew').onblur = () => catchKey(false);
$('settings').addEventListener('keydown', e => {
  if (!catching || e.key === 'Tab') return;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Escape') return catchKey(false);
  if (!/^(Key[A-Z]|Digit[0-9])$/.test(e.code)) return $('keyErr').textContent = 'אפשר לבחור אות או ספרה';
  if (shortcuts.some(s => s.code === e.code)) return $('keyErr').textContent = `${keyName(e.code)} כבר בשימוש. אפשר לשנות לו יעד ברשימה`;
  $('keyErr').textContent = ''; catchKey(false); editKey(e.code);
});
const openSettings = async () => { if (busy || (visible('sort-view') && !await commitName())) return; $('keyErr').textContent = ''; $('settings').showModal(); };
$('toSettings').onclick = $('legendEdit').onclick = openSettings; $('setClose').onclick = () => $('settings').close();
$('deep').onchange = async e => {
  const on = e.target.checked; e.target.blur();
  if (busy || (visible('sort-view') && !await commitName()) || busy) { e.target.checked = !on; return; }
  busy = true; e.target.disabled = true; toast('סורק…');
  try { opened(await api.setDeep(on)); } catch (x) { e.target.checked = !on; toast(x.message); } finally { busy = false; e.target.disabled = false; }
};
$('officeOn').onchange = async e => { try { officeOn = await api.setOffice(e.target.checked); } catch (x) { toast(x.message); } e.target.checked = officeOn; if (current && visible('sort-view')) preview(current); };

// ---- many files at once: the plain list and the duplicates are the same screen
let rows = [], mode = 'list', lastBox = null, shown = null;
function openFromBulk(f) { peek = { ...shown, mode, checked: new Set(chosen()), scroll: $('bulkList').scrollTop }; next(f); }
/** Back to the same screen with the same choices, minus what was decided, moved or renamed in between. */
function backToBulk() {
  const p = peek, dups = p.mode === 'dups'; mode = p.mode; current = null;
  const groups = p.groups.map(g => g.filter(f => files.includes(f) && (dups ? f.mark !== 'trash' : !f.mark))).filter(g => g.length > (dups ? 1 : 0));
  drawBulk(dups ? dupTitle(groups.length) : p.title, p.text, groups);
  for (const r of rows) r.box.checked = p.checked.has(r.f) && r.f.mark !== 'keep';
  if (dups) groups.forEach((_g, i) => { const of = rows.filter(r => r.g === i); if (of.every(r => r.box.checked)) of[0].box.checked = false; }); // the copy that was to stay is gone
  $('bulkList').scrollTop = p.scroll; bulkSum();
}
const dupTitle = n => n ? `קבוצות של קבצים זהים: ${n}` : minSize() ? 'אין קבצים כפולים בגודל שבחרת' : 'אין קבצים כפולים';
const leavePeek = async () => { if (peek && !busy && await commitName()) backToBulk(); };
$('peekBack').onclick = leavePeek;
function drawBulk(title, text, groups) {
  shown = { title, text, groups }; peek = null; clearBody(); view('bulk'); bar();
  $('bulkTitle').textContent = title; $('bulkText').textContent = text; $('bulkAll').checked = false; $('bulkAllRow').hidden = mode === 'dups' || !groups.length; $('dupRow').hidden = mode !== 'dups' || !groups.length;
  rows = []; lastBox = null;
  $('bulkList').replaceChildren(...groups.map((g, gi) => el('div', { className: 'group' }, ...(mode === 'dups' ? [el('h2', { textContent: `${count(g.length)} זהים, ${size(g[0].size)} כל אחד` })] : []),
    ...g.map((f, i) => {
      const box = el('input', { type: 'checkbox', checked: mode === 'dups' && i > 0 && f.mark !== 'keep' }), row = { f, box, g: gi, extra: box.checked };
      box.setAttribute('aria-label', f.name); rows.push(row);
      box.onclick = e => {
        const at = rows.indexOf(row);
        if (mode === 'list' && e.shiftKey && lastBox != null) for (let k = Math.min(at, lastBox); k <= Math.max(at, lastBox); k++) rows[k].box.checked = box.checked;
        // One copy of every group always stays.
        if (mode === 'dups' && rows.filter(x => x.g === gi).every(x => x.box.checked)) { box.checked = false; toast('עותק אחד חייב להישאר'); }
        lastBox = at; bulkSum();
      };
      return el('div', { className: 'file' }, box, nameCell(f), el('span', { className: 's', textContent: new Date(f.mtime).toLocaleDateString('he') }), el('span', { className: 's', textContent: size(f.size) }),
        ...(f.mark === 'keep' ? [el('span', { className: 's', textContent: 'נשמר' })] : []), el('button', { textContent: 'הצג', onclick: () => openFromBulk(f) }));
    }))));
  bulkSum();
}
const chosen = () => rows.filter(r => r.box.checked).map(r => r.f);
function bulkSum() {
  const c = chosen();
  $('bulkTrash').disabled = $('bulkKeep').disabled = !c.length;
  $('bulkTrash').textContent = c.length ? `סמן למחיקה: ${count(c.length)} (${size(total(c))})` : 'סמן למחיקה';
  $('dupClear').textContent = c.length ? 'נקה את כל הסימונים' : 'סמן את העותקים המיותרים';
  $('bulkKeep').hidden = mode === 'dups'; $('bulkKeep').textContent = c.length ? `שמור: ${count(c.length)}` : 'שמור';
}
function showList() { mode = 'list'; const q = queue(); drawBulk('רשימת הקבצים', q.length ? 'סמן קבצים. Shift ולחיצה בוחרים רצף. הסינון והסדר שלמעלה עובדים גם כאן.' : 'אין כאן קבצים שמחכים למיון.', q.length ? [q] : []); }
async function showDups() {
  mode = 'dups'; drawBulk('מחפש כפולים…', 'משווה את תוכן הקבצים. בתיקייה גדולה זה יכול לקחת כמה דקות.', []);
  busy = true;
  try {
    const by = new Map(files.map(f => [f.path, f])), was = folder, found = await api.duplicates();
    if (was !== folder || !visible('bulk') || mode !== 'dups') return;
    const groups = found.map(g => g.map(p => by.get(p)).filter(Boolean)).filter(g => g.length > 1 && g[0].size >= minSize());
    // A copy already kept stays the one to keep.
    for (const g of groups) g.sort((a, b) => (b.mark === 'keep') - (a.mark === 'keep'));
    drawBulk(dupTitle(groups.length), groups.length ? 'התוכן זהה לגמרי. העותקים המיותרים מסומנים מראש, ובכל קבוצה נשאר תמיד קובץ אחד.' : minSize() ? 'קבצים קטנים יותר לא נכללו בחיפוש.' : 'כל הקבצים בתיקייה שונים זה מזה.', groups);
  } catch (e) { toast(e.message); next(); } finally { busy = false; }
}
async function markChosen(mark) {
  if (busy) return; busy = true;
  const c = chosen();
  try { await setMarks(c, mark); toast(mark === 'trash' ? `סומנו למחיקה: ${count(c.length)}` : `נשמרו: ${count(c.length)}`); if (mode === 'list') showList(); else next(); }
  catch (e) { toast(e.message); } finally { busy = false; }
}
$('bulkTrash').onclick = () => markChosen('trash'); $('bulkKeep').onclick = () => markChosen('keep'); $('bulkBack').onclick = () => { mode = 'list'; next(); };
$('dupClear').onclick = () => { const on = !chosen().length; for (const r of rows) r.box.checked = on && r.extra; bulkSum(); };
$('bulkAll').onchange = e => { for (const r of rows) r.box.checked = e.target.checked; bulkSum(); };
$('toList').onclick = async () => { if (!busy && await commitName()) showList(); };
$('toDups').onclick = async () => { if (!busy && await commitName()) showDups(); };

// ---- review
function review(results) {
  clearBody(); view('review'); bar();
  const m = marked();
  $('reviewTitle').textContent = m.length ? `${count(m.length)} למחיקה, ${size(total(m))}` : 'אין קבצים שמחכים למחיקה';
  $('report').replaceChildren(...(results || []));
  $('list').replaceChildren(...m.map(f => el('li', {}, nameCell(f), el('span', { className: 's', textContent: size(f.size) }),
    el('button', { textContent: 'הצג בתיקייה', onclick: () => api.show(f.path).catch(e => toast(e.message)) }),
    el('button', { textContent: 'אל תמחק', onclick: async () => { try { await api.mark([[f, 'keep']]); f.mark = 'keep'; for (const u of undo) if (u.marks) u.marks = u.marks.filter(m => m.f !== f); undo = undo.filter(u => !u.marks || u.marks.length); review(); } catch (e) { toast(e.message); } } }))));
  $('doTrash').hidden = !m.length; $('doTrash').textContent = `העבר ${count(m.length)} לסל המיחזור`;
}
$('doTrash').onclick = async () => {
  if (busy) return; busy = true; $('doTrash').disabled = true; $('doTrash').textContent = 'מעביר…';
  try {
    const m = marked(), res = await api.trash(m.map(f => f.path)), by = new Map(m.map(f => [f.path, f]));
    const ok = res.filter(r => r.ok);
    // Fresh from disk: a file that changed since it was marked loses the mark and comes back for sorting.
    ({ files } = await api.scan(folder)); undo = [];
    review([...(ok.length ? [el('li', { textContent: `לסל המיחזור: ${count(ok.length)}. אחרי ריקון הסל יתפנו ${size(total(ok.map(r => by.get(r.path))))}.` })] : []),
      ...res.filter(r => !r.ok).map(r => el('li', { className: 'bad' }, el('bdi', { textContent: by.get(r.path).name }), `: ${r.error}`))]);
  } catch (e) { toast(e.message); review(); } finally { busy = false; $('doTrash').disabled = false; }
};

// ---- wiring
const run = p => p.then(opened).catch(e => { toast(e.message); });
$('keep').onclick = () => decide('keep'); $('trash').onclick = () => decide('trash');
$('undo').onclick = $('doneUndo').onclick = undoLast;
$('show').onclick = () => api.show(current.path).catch(e => toast(e.message));
$('open').onclick = () => api.open(current.path).then(err => err && toast(err), e => toast(e.message));
$('folder').onclick = $('goPick').onclick = $('donePick').onclick = () => run(api.pick());
$('toReview').onclick = $('doneReview').onclick = async () => { if (await commitName()) { peek = null; review(); } };
$('back').onclick = () => next(); $('doneReset').onclick = () => run(api.resetKept());
$('min').value = localStorage.getItem('min') || '0'; // kept between runs and folders
$('kind').onchange = $('sort').onchange = $('min').onchange = e => { e.target.blur(); localStorage.setItem('min', $('min').value); peek = null; if (visible('bulk') && mode === 'list') showList(); else if (visible('bulk') && e.target === $('min') && !busy) showDups(); else if (visible('review') || visible('bulk')) bar(); else next(); };
api.start().then(({ last, downloads, shortcuts: list, office, deep }) => {
  $('deep').checked = deep;
  setShortcuts(list); $('officeOn').checked = officeOn = office;
  view('home');
  $('goDownloads').onclick = () => run(api.scan(downloads));
  $('goLast').hidden = !last || last === downloads; $('goLast').textContent = `להמשיך: ${last?.split(/[\\/]/).filter(Boolean).pop()}`; $('goLast').onclick = () => run(api.scan(last));
});
