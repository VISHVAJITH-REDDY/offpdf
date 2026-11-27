# offpdf

Merge, split, edit, sign, compress and convert PDFs in **one HTML file** that works offline. Your files are processed inside the page and never uploaded. No account, no server, no tracking.

Open `offpdf.html` from your disk, or host it anywhere static. The page makes no network requests (the test suite checks that).

## What it does

**Organize**

| Tool | What you give it | You get |
|---|---|---|
| Merge | two or more PDFs (drag to reorder) | one PDF |
| Split | a PDF and `1-3; 4-6` | one PDF per group, as a ZIP |
| Extract pages | a PDF and `1-3, 5` | only those pages |
| Delete pages | a PDF and `2, 4-6` | the PDF without them |
| Reorder | a PDF and `3, 1-2, 4` | pages in that order |
| Rotate | a PDF, optional pages, 90/180/270 | rotated pages |
| Add blank pages | a PDF, a position, a count | blank pages inserted, sized like their neighbour |

**Edit**

| Tool | What it does |
|---|---|
| Page numbers | six positions, a format like `Page {n} of {total}`, a start page and number |
| Watermark | diagonal text on all pages or chosen pages (Latin letters only) |
| Crop margins | trims the same margins, in millimetres, from every page |
| Sign | draw or type a signature and place it on a page. It is a picture, **not** a certified digital signature |
| Properties | edit title, author, subject and keywords, or wipe them all before sharing |
| Flatten forms | turns form fields into plain page content |

**Convert**

| Tool | What it does |
|---|---|
| Images to PDF | one page per JPG or PNG |
| PDF to images | every page (or chosen pages) as JPG or PNG at 100, 150 or 300 dpi, zipped |
| Extract text | the text a PDF contains, as a `.txt` file |
| Compress | shrinks picture-heavy PDFs by turning each page into an image. Text stops being selectable, and files that are already small are left alone (it tells you) |

Page lists accept ranges, open ends (`8-`, `-3`), repeated pages and reversed ranges (`4-2`).

## Not supported (yet)

Be aware before you rely on it: password-protected PDFs (it tells you) and adding or removing passwords, OCR for scanned pages, converting to or from Word, Excel and PowerPoint, HTML to PDF, redaction, comparing two PDFs, and editing existing text. Some of these need heavy engines that do not fit an offline single file; others are simply not built. Merging copies pages as they are, so form fields and bookmarks may not carry over. Open an issue if one of these matters to you.

## Get it

```
git clone https://github.com/VISHVAJITH-REDDY/offpdf && cd offpdf
npm install
npm run build        # writes dist/offpdf.html (about 2.2 MB; pdf.js is inside but only loads when you convert or compress)
```

## Test

```
npm test
```

Runs the page-operation tests in Node (reading the output back with pdf.js), builds the file, then drives the real page in headless Chrome: every tool, a mouse-drawn signature, bad input, and a check that **no network request is made**. The browser steps need Python with Playwright, Pillow and `google-chrome`.

## How it works

`src/core.js` holds every operation and has no DOM, so it runs in Node and in the page. [pdf-lib](https://pdf-lib.js.org/) (MIT) does the PDF editing, and everything is inlined by `build.js`. `src/render.js` does what needs drawing pages (PDF to images, text, compress) with [pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0), loaded on first use; images are zipped with [fflate](https://github.com/101arrowz/fflate) (MIT). `src/app.js` is the interface.

MIT licensed.
