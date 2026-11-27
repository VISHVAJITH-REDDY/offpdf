# offpdf

Merge, split, extract, delete, reorder and rotate PDFs, and turn images into a PDF, in **one HTML file** that works offline. Your files are processed inside the page and never uploaded. No account, no server, no tracking.

Open `offpdf.html` from your disk, or host it anywhere static. The page makes no network requests (the test suite checks that).

## What it does

| Tool | What you give it | You get |
|---|---|---|
| Merge | two or more PDFs (drag to reorder) | one PDF |
| Split | a PDF and `1-3; 4-6` | one PDF per group |
| Extract | a PDF and `1-3, 5` | only those pages |
| Delete pages | a PDF and `2, 4-6` | the PDF without them |
| Reorder | a PDF and `3, 1-2, 4` | pages in that order |
| Rotate | a PDF, optional pages, 90/180/270 | rotated pages |
| Images to PDF | JPG or PNG files | one page per image |

Page lists accept ranges, open ends (`8-`, `-3`), repeated pages and reversed ranges (`4-2`).

## Not supported yet

Password-protected PDFs (it tells you), compression, text editing, OCR and signing. Merging copies pages as they are, so form fields and bookmarks may not carry over. Open an issue if one of these matters to you.

## Get it

```
git clone https://github.com/VISHVAJITH-REDDY/offpdf && cd offpdf
npm install
npm run build        # writes dist/offpdf.html (about 520 KB, pdf-lib included)
```

## Test

```
npm test
```

Runs the page-operation tests in Node, builds the file, then drives the real page in headless Chrome with sample PDFs (merge, extract, delete, rotate, images, bad input, no network). Needs Python with Playwright and `google-chrome` for the last step. Split and reorder are covered by the Node tests but not yet by the browser test.

## How it works

`src/core.js` holds every operation and has no DOM, so it runs in Node and in the page. [pdf-lib](https://pdf-lib.js.org/) (MIT) does the PDF work and is inlined by `build.js`. `src/app.js` is the interface.

MIT licensed.
