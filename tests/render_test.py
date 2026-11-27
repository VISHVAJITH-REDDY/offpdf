"""PDF to images, text, compress, zip, in headless Chrome. Run: python3 tests/render_test.py"""
import os, sys, base64
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ok = True
def check(n, c, extra=""):
    global ok; print(("PASS " if c else "FAIL ") + n + (f"  [{extra}]" if extra and not c else "")); ok = ok and c
a = list(open(os.path.join(root, "tests/fixtures/a.pdf"), "rb").read())
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_page(); errs = []; reqs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("request", lambda r: reqs.append(r.url) if not r.url.startswith(("file:", "blob:", "data:")) else None)
    pg.goto("file://" + os.path.join(root, "dist/offpdf.html"))
    run = lambda js: pg.evaluate("async (a) => { const bytes = new Uint8Array(a); " + js + " }", a)
    try:
        r = run("const f = await OffPdfRender.toImages(bytes, {format:'jpg', dpi:72}); return f.map(x => [x.name, x.bytes.length, x.bytes[0], x.bytes[1]]);")
        check("3 JPG pages named page-1..3", [x[0] for x in r] == ["page-1.jpg", "page-2.jpg", "page-3.jpg"], r)
        check("JPG files start with FFD8", all(x[2] == 0xFF and x[3] == 0xD8 for x in r))
        r = run("const f = await OffPdfRender.toImages(bytes, {format:'png', pages:'2-3', dpi:72}); return f.map(x => [x.name, x.bytes[1], x.bytes[2], x.bytes[3]]);")
        check("PNG for pages 2-3", [x[0] for x in r] == ["page-2.png", "page-3.png"] and all(x[1:] == [0x50, 0x4E, 0x47] for x in r), r)
        r = run("const f = await OffPdfRender.toImages(bytes, {format:'png', dpi:72}); const z = OffPdfRender.zip(f); const back = fflate.unzipSync(z); return Object.keys(back);")
        check("zip holds the 3 images", r == ["page-1.png", "page-2.png", "page-3.png"], r)
        r = run("return await OffPdfRender.extractText(bytes);")
        check("text extracted per page", [t.strip() for t in r] == ["a1", "a2", "a3"], r)
        r = run("const c = await OffPdfRender.compress(bytes, {quality:50, dpi:72}); const d = await PDFLib.PDFDocument.load(c.bytes); return [d.getPageCount(), Math.round(d.getPage(0).getWidth()), c.before > 0, c.after > 0];")
        check("compress keeps 3 pages and page size", r == [3, 201, True, True], r)
        heavy_path = os.path.join(root, "tests/fixtures/heavy.pdf")
        if not os.path.exists(heavy_path):
            import subprocess; subprocess.check_call([sys.executable, os.path.join(root, "tests/make_heavy.py")])
        heavy = list(open(heavy_path, "rb").read())
        r = pg.evaluate("async (a) => { const c = await OffPdfRender.compress(new Uint8Array(a), {quality:50, dpi:100}); return [c.before, c.after]; }", heavy)
        check("compress shrinks an image-heavy PDF a lot", r[1] < r[0] * 0.5, f"{r[0]//1024} KB -> {r[1]//1024} KB")
        print(f"     heavy.pdf: {r[0]//1024} KB -> {r[1]//1024} KB")
        r = run("try { await OffPdfRender.toImages(new Uint8Array([1,2,3]), {}); return 'no error'; } catch (e) { return 'error'; }")
        check("junk input throws", r == "error", r)
    except Exception as e:
        check("render tests ran", False, str(e)[:300])
    check("no page errors", not errs, errs[:2])
    check("no network requests", not reqs, reqs[:2])
    b.close()
sys.exit(0 if ok else 1)
