# Folder Swipe

**English** | [עברית](README.he.md)

Sort a messy folder one file at a time. Pick a folder such as Downloads, see a preview of each file, and delete, keep, rename or move it with one key.

A Windows desktop app built with Electron. The interface is in Hebrew.

[![Folder Swipe in 28 seconds](docs/promo.gif)](docs/promo.mp4)

[Watch the video with sound](docs/promo.mp4)

![A PDF with a suggested name](docs/sort.png)

## What it does

- **Preview** of PDF, Word, Excel, PowerPoint, images, video, audio, text, CSV and HTML, and the file list inside a ZIP.
- **Delete safely.** A swipe only marks. Nothing is deleted until you approve the list at the end, and then files go to the Recycle Bin.
- **Rename in place.** The extension is kept and an existing file is never overwritten. The app can suggest a name taken from the document's title.
- **Move with one key.** Assign any letter or digit to any folder. It works in every keyboard layout. A move to another drive removes the source only after the copy is verified.
- **Duplicates.** Finds files with identical content. One copy in each group always stays.
- **List view** for marking many files at once.
- **Filters** by type and minimum size, so small files do not waste your time.
- **Undo** for marks, renames and moves. Marks are saved if you close the app midway.

![Duplicates](docs/duplicates.png)

## Keys

| Key | Action |
|---|---|
| `→` | Mark for deletion |
| `←` | Keep |
| `↑` | Move to a subfolder |
| `F2` | Rename |
| `F3` | Accept the suggested name |
| `Ctrl+Z` | Undo |
| `Esc` | Back to the duplicates or the list |
| A letter or digit you chose | Move to its folder |

You can also drag the card right to mark for deletion or left to keep.

## Run it

You need Windows and [Node.js](https://nodejs.org) 22 or later.

```
git clone https://github.com/shlomo120/folder-swipe.git
cd folder-swipe
npm install
npm start
```

The first start downloads Electron.

To build an installer into `dist/`:

```
npm run dist
```

The installer is not signed, so Windows may show a warning.

Run the tests with `npm test`.

## Privacy and safety

- Files stay on your computer. The app blocks network access from previews and sends nothing anywhere.
- Word, Excel and PowerPoint files are drawn in an isolated frame, and scripts in HTML files do not run.
- **Exact Office preview** is optional and off by default. It uses the Office installed on your computer, with macros disabled. Office then opens the file without Protected View, so files from the internet need your approval first.

## Limits

- Subfolders are not scanned.
- The built-in Office preview is approximate. Old `.doc` and `.ppt` files need the exact Office preview.
- Names cannot be suggested for scanned PDFs that contain no text.
