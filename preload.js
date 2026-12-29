const { contextBridge, ipcRenderer } = require('electron');
const call = async (name, ...a) => { const r = await ipcRenderer.invoke(name, ...a); if (r.error) throw new Error(r.error); return r.value; };
contextBridge.exposeInMainWorld('api', {
  ...Object.fromEntries(['start', 'scan', 'pick', 'mark', 'rename', 'folders', 'move', 'moveBack', 'moveByKey', 'duplicates', 'cleanName', 'setShortcut', 'removeShortcut', 'setOffice', 'setDeep', 'office', 'resetKept', 'trash', 'text', 'bytes', 'zip', 'icon', 'show', 'open'].map(n => [n, (...a) => call(n, ...a)])),
  onKey: fn => ipcRenderer.on('key', (_e, k) => fn(k)),
});
