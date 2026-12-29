# Folder Swipe

[English](#english) | [עברית](#hebrew)

[![Folder Swipe in 28 seconds](docs/promo.gif)](docs/promo.mp4)

[Watch with sound / לצפייה עם סאונד](docs/promo.mp4) | [Download for Windows / להורדה](https://github.com/shlomo120/folder-swipe/releases/latest)

<a id="english"></a>

## English

Sort a messy folder one file at a time. Pick a folder such as Downloads, see a preview of each file, and delete, keep, rename or move it with one key.

A Windows desktop app built with Electron. The interface is in Hebrew.

![A PDF with a suggested name](docs/sort.png)

### What it does

- **Preview** of PDF, Word, Excel, PowerPoint, images, video, audio, text, CSV and HTML, and the file list inside a ZIP.
- **Delete safely.** A swipe only marks. Nothing is deleted until you approve the list at the end, and then files go to the Recycle Bin.
- **Rename in place.** The extension is kept and an existing file is never overwritten. The app can suggest a name taken from the document's title.
- **Move with one key.** Assign any letter or digit to any folder. It works in every keyboard layout. A move to another drive removes the source only after the copy is verified.
- **Duplicates.** Finds files with identical content. One copy in each group always stays.
- **List view** for marking many files at once.
- **Subfolders** are included when you tick the box.
- **Filters** by type and minimum size, so small files do not waste your time.
- **Undo** for marks, renames and moves. Marks are saved if you close the app midway.

![Duplicates](docs/duplicates.png)

### Keys

| Key | Action |
|---|---|
| `→` | Mark for deletion |
| `←` | Keep |
| `↑` | Move to a folder inside the one you are sorting |
| `F2` | Rename |
| `F3` | Accept the suggested name |
| `Ctrl+Z` | Undo |
| `Esc` | Back to the duplicates or the list |
| A letter or digit you chose | Move to its folder |

You can also drag the card right to mark for deletion or left to keep.

### Install

[Download the installer](https://github.com/shlomo120/folder-swipe/releases/latest) and run it. It installs for your user only. It is not signed, so Windows may show a warning.

### Run from source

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

Run the tests with `npm test`.

### Privacy and safety

- Files stay on your computer. The app blocks network access from previews and sends nothing anywhere.
- Word, Excel and PowerPoint files are drawn in an isolated frame, and scripts in HTML files do not run.
- **Exact Office preview** is optional and off by default. It uses the Office installed on your computer, with macros disabled. Office then opens the file without Protected View, so files from the internet need your approval first.

### Limits

- With subfolders, up to 20,000 files are shown. Hidden folders and `node_modules` are skipped.
- The built-in Office preview is approximate. Old `.doc` and `.ppt` files need the exact Office preview.
- Names cannot be suggested for scanned PDFs that contain no text.

---

<a id="hebrew"></a>

<div dir="rtl">

## עברית

מסדרים תיקייה מבולגנת, קובץ אחר קובץ. בוחרים תיקייה, למשל הורדות, רואים תצוגה מקדימה של כל קובץ, ומוחקים, שומרים, משנים שם או מעבירים במקש אחד.

אפליקציה ל-Windows שנבנתה ב-Electron, עם ממשק בעברית.

![קובץ PDF עם שם מוצע](docs/sort.png)

### מה יש בה

- **תצוגה מקדימה** ל-PDF, ‏Word, ‏Excel, ‏PowerPoint, תמונות, וידאו, שמע, טקסט, CSV ו-HTML, ורשימת הקבצים שבתוך ZIP.
- **מחיקה בטוחה.** ההחלקה רק מסמנת. שום קובץ לא נמחק עד שמאשרים את הרשימה בסוף, ואז הקבצים עוברים לסל המיחזור.
- **שינוי שם במקום.** הסיומת נשמרת, וקובץ קיים לא נדרס. האפליקציה יכולה להציע שם לפי כותרת המסמך.
- **העברה במקש אחד.** מגדירים אות או ספרה לכל תיקייה. עובד בכל שפת מקלדת. בהעברה לכונן אחר, המקור נמחק רק אחרי שהעותק אומת.
- **כפולים.** מוצאת קבצים עם תוכן זהה. עותק אחד מכל קבוצה תמיד נשאר.
- **רשימה** לסימון הרבה קבצים בבת אחת.
- **תיקיות משנה** נכללות אם מסמנים את התיבה.
- **סינון** לפי סוג ולפי גודל מינימלי, כדי לא לבזבז זמן על קבצים קטנים.
- **ביטול** של סימון, שינוי שם והעברה. הסימונים נשמרים גם אם סוגרים באמצע.

![כפולים](docs/duplicates.png)

### מקשים

| מקש | פעולה |
|---|---|
| `→` | סימון למחיקה |
| `←` | שמירה |
| `↑` | העברה לתיקייה שבתוך התיקייה שממיינים |
| `F2` | שינוי שם |
| `F3` | קבלת השם המוצע |
| `Ctrl+Z` | ביטול |
| `Esc` | חזרה לכפולים או לרשימה |
| אות או ספרה שבחרת | העברה לתיקייה שלה |

אפשר גם לגרור את הכרטיס: ימינה לסימון למחיקה, שמאלה לשמירה.

### התקנה

[מורידים את קובץ ההתקנה](https://github.com/shlomo120/folder-swipe/releases/latest) ומריצים. ההתקנה היא למשתמש הנוכחי בלבד. הקובץ לא חתום, ולכן Windows עלול להציג אזהרה.

### הפעלה מקוד המקור

צריך Windows ו-[Node.js](https://nodejs.org) גרסה 22 ומעלה.

<div dir="ltr">

```
git clone https://github.com/shlomo120/folder-swipe.git
cd folder-swipe
npm install
npm start
```

</div>

ההפעלה הראשונה מורידה את Electron.

לבניית קובץ התקנה בתיקייה `dist`:

<div dir="ltr">

```
npm run dist
```

</div>

הרצת הבדיקות: `npm test`.

### פרטיות ובטיחות

- הקבצים נשארים במחשב. האפליקציה חוסמת גישה לרשת מהתצוגה המקדימה ולא שולחת דבר לשום מקום.
- קובצי Word, ‏Excel ו-PowerPoint מוצגים במסגרת מבודדת, וסקריפטים בקובצי HTML לא רצים.
- **תצוגת Office מדויקת** היא אופציונלית וכבויה כברירת מחדל. היא משתמשת ב-Office שמותקן במחשב, עם מאקרו חסום. במצב הזה Office פותח את הקובץ בלי "תצוגה מוגנת", ולכן קובץ שהגיע מהאינטרנט דורש אישור קודם.

### מגבלות

- עם תיקיות משנה מוצגים עד 20,000 קבצים. תיקיות מוסתרות ו-`node_modules` לא נכללות.
- תצוגת ה-Office המובנית מקורבת. קובצי `.doc` ו-`.ppt` ישנים דורשים את התצוגה המדויקת.
- אי אפשר להציע שם ל-PDF סרוק שאין בו טקסט.

</div>
