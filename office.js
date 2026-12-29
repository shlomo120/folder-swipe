// Exact preview through the installed Office: a temporary copy is exported to PDF. Runs only when the user turned it on.
const { spawn } = require('child_process');
const fs = require('fs/promises');
const path = require('path');

const APPS = { word: 'doc docx docm dotx dot rtf odt', excel: 'xls xlsx xlsm xlsb ods', powerpoint: 'ppt pptx pps ppsx odp' };
const appFor = ext => Object.keys(APPS).find(a => APPS[a].split(' ').includes(ext));

// Paths travel in environment variables, never inside the script text. Macros are force-disabled (3), a password fails instead of asking.
// Only an Office process that this script started is ever closed.
const SCRIPT = `
$ErrorActionPreference='Stop'
$exe=@{word='WINWORD';excel='EXCEL';powerpoint='POWERPNT'}[$env:FS_APP]
$before=@(Get-Process $exe -ErrorAction SilentlyContinue | ForEach-Object Id)
$app=New-Object -ComObject "$($env:FS_APP).Application"
$mine=@(Get-Process $exe | Where-Object { $before -notcontains $_.Id })
if($mine.Count -eq 1){ "PID $($mine[0].Id)" }
$old=$app.AutomationSecurity
try {
  $app.AutomationSecurity=3
  switch($env:FS_APP){
    'word' { $app.DisplayAlerts=0; $d=$app.Documents.Open($env:FS_IN,$false,$true,$false,'-'); $d.ExportAsFixedFormat($env:FS_OUT,17); $d.Close(0) }
    'excel' { $app.DisplayAlerts=$false; $d=$app.Workbooks.Open($env:FS_IN,0,$true,[Type]::Missing,'-'); $d.ExportAsFixedFormat(0,$env:FS_OUT); $d.Close($false) }
    'powerpoint' { $d=$app.Presentations.Open($env:FS_IN,-1,0,0); $d.SaveAs($env:FS_OUT,32); $d.Close() }
  }
} finally { $app.AutomationSecurity=$old; if($mine.Count -eq 1){ $app.Quit() } }
'DONE'`;

let last = Promise.resolve(), n = 0;
/** One conversion at a time; resolves to the PDF's path inside dir. */
function toPdf(file, dir) {
  const run = async () => {
    const ext = path.extname(file).slice(1).toLowerCase(), app = appFor(ext);
    if (!app) throw new Error('לא קובץ Office');
    await fs.mkdir(dir, { recursive: true });
    const id = ++n, src = path.join(dir, `${id}.${ext}`), out = path.join(dir, `${id}.pdf`);
    await fs.copyFile(file, src);
    try {
      await new Promise((ok, no) => {
        const ps = spawn(path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
          { windowsHide: true, env: { ...process.env, FS_APP: app, FS_IN: src, FS_OUT: out } });
        let text = '';
        ps.stdout.on('data', d => text += d); ps.stderr.on('data', d => text += d);
        const timer = setTimeout(() => { // a hidden dialog is waiting for an answer nobody can give
          const pid = /^PID (\d+)/m.exec(text)?.[1];
          ps.kill(); if (pid) try { process.kill(+pid); } catch { /* already closed */ }
          no(new Error('Office לא הגיב בזמן'));
        }, 60_000);
        ps.on('error', e => { clearTimeout(timer); no(e); });
        ps.on('close', () => { clearTimeout(timer); /^DONE/m.test(text) ? ok() : no(new Error(text.trim().slice(0, 300))); });
      });
      return out;
    } finally { await fs.rm(src, { force: true }).catch(() => {}); }
  };
  return last = last.catch(() => {}).then(run);
}
module.exports = { toPdf, appFor };
