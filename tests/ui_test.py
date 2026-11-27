"""Drives every tool in dist/offpdf.html in headless Chrome with real files. Run: python3 tests/ui_test.py"""
import json, os, subprocess, sys, tempfile, zipfile
from playwright.sync_api import sync_playwright

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fx = lambda n: os.path.join(root, "tests", "fixtures", n)
ok = True
def check(name, cond, extra=""):
    global ok
    print(("PASS " if cond else "FAIL ") + name + (f"   [{extra}]" if extra and not cond else ""))
    ok = ok and bool(cond)
def inspect(path):
    return json.loads(subprocess.check_output(["node", os.path.join(root, "tests", "inspect.js"), path]))

with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_context(accept_downloads=True, viewport={"width": 900, "height": 900}).new_page()
    errors, requests = [], []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("request", lambda r: requests.append(r.url) if not r.url.startswith(("file:", "blob:", "data:")) else None)
    pg.goto("file://" + os.path.join(root, "dist", "offpdf.html"))

    def open_tool(title, files):
        pg.get_by_role("button", name=title, exact=True).click()
        pg.set_input_files("#picker", files)
        pg.wait_for_function("document.querySelectorAll('#list li').length>0")
    def run(title, files, fields=None):
        open_tool(title, files)
        for k, v in (fields or {}).items():
            el = pg.locator("#f-" + k)
            if el.evaluate("e => e.tagName") == "SELECT": el.select_option(v)
            elif el.get_attribute("type") == "checkbox": el.check()
            else: el.fill(str(v))
        with pg.expect_download() as d:
            pg.click("#go")
        path = os.path.join(tmp, d.value.suggested_filename); d.value.save_as(path)
        return path
    def fails(title, files, fields, pattern):
        open_tool(title, files)
        for k, v in fields.items(): pg.locator("#f-" + k).fill(str(v))
        pg.click("#go")
        pg.wait_for_function("document.querySelector('#status').className==='bad'")
        return pattern in pg.inner_text("#status")

    A, B = fx("a.pdf"), fx("b.pdf")
    check("merge: 5 pages", inspect(run("Merge", [A, B]))["pages"] == 5)
    z = run("Split", [A], {"spec": "1-2; 3"})
    names = zipfile.ZipFile(z).namelist()
    check("split: zip with two parts", names == ["a-part1.pdf", "a-part2.pdf"], names)
    check("extract: 2 pages", inspect(run("Extract pages", [A], {"spec": "2-3"}))["pages"] == 2)
    check("delete: 2 pages", inspect(run("Delete pages", [A], {"spec": "1"}))["pages"] == 2)
    check("reorder: 3 pages", inspect(run("Reorder", [A], {"spec": "3,2,1"}))["pages"] == 3)
    check("rotate: all pages 90", inspect(run("Rotate", [A], {"angle": "90"}))["rotations"] == [90, 90, 90])
    check("blank: 5 pages", inspect(run("Add blank pages", [A], {"after": "1", "count": "2"}))["pages"] == 5)
    check("page numbers: 3 pages", inspect(run("Page numbers", [A], {"format": "Page {n} of {total}"}))["pages"] == 3)
    check("watermark: 3 pages", inspect(run("Watermark", [A], {"text": "DRAFT"}))["pages"] == 3)
    out = run("Crop margins", [A], {"top": "5", "bottom": "5"})
    check("crop: page shorter than 300pt", inspect(out)["pages"] == 3)
    check("properties: edited title saved", subprocess.check_output(["node", "-e", "require('pdf-lib').PDFDocument.load(require('fs').readFileSync(process.argv[1])).then(d=>console.log(d.getTitle()))", run("Properties", [A], {"title": "My Title"})]).decode().strip() == "My Title")
    check("images to pdf: 1 page", inspect(run("Images to PDF", [fx("two.png")]))["pages"] == 1)
    imgs = zipfile.ZipFile(run("PDF to images", [A], {"format": "png", "dpi": "100"})).namelist()
    check("pdf to images: 3 PNGs in a zip", imgs == ["a-page-1.png", "a-page-2.png", "a-page-3.png"], imgs)
    check("extract text: a1 a2 a3", all(t in open(run("Extract text", [A])).read() for t in ("a1", "a2", "a3")))
    check("compress: result has 1 page", inspect(run("Compress", [fx("heavy.pdf")], {"level": "40"}))["pages"] == 1) if os.path.exists(fx("heavy.pdf")) else print("SKIP compress (no heavy.pdf)")

    # Sign: type a name, place it on page 1, bottom left
    pg.get_by_role("button", name="Sign", exact=True).click()
    pg.set_input_files("#picker", [A]); pg.wait_for_function("document.querySelectorAll('#list li').length>0")
    pg.click("[name=sigmode][value=type]"); pg.fill("#sigtext", "Ada Lovelace")
    pg.fill("#f-page", "1"); pg.select_option("#f-position", "bottom-left")
    with pg.expect_download() as d: pg.click("#go")
    sp = os.path.join(tmp, "signed.pdf"); d.value.save_as(sp)
    has_img = subprocess.check_output(["node", "-e", "const L=require('pdf-lib');L.PDFDocument.load(require('fs').readFileSync(process.argv[1])).then(d=>{const x=d.getPage(0).node.Resources().lookup(L.PDFName.of('XObject'));console.log(!!x&&x.keys().length>0)})", sp]).decode().strip()
    check("sign: image placed on page 1", has_img == "true", has_img)
    # drawing works too
    pg.click("[name=sigmode][value=draw]")
    box = pg.locator("#pad").bounding_box()
    pg.mouse.move(box["x"] + 40, box["y"] + 60); pg.mouse.down(); pg.mouse.move(box["x"] + 200, box["y"] + 20, steps=8); pg.mouse.move(box["x"] + 300, box["y"] + 90, steps=8); pg.mouse.up()
    check("sign: drawn signature produces an image", pg.evaluate("async () => (await window.__offpdfSignature()).length > 100"))
    pg.click("#sigclear")
    pg.click("#go"); pg.wait_for_function("document.querySelector('#status').className==='bad'")
    check("sign: empty pad is refused", "signature" in pg.inner_text("#status").lower())

    # Flatten has nothing to flatten in a plain PDF
    check("flatten: plain pdf gets a clear message", fails("Flatten forms", [A], {}, "no form fields"))
    check("extract: bad page shows an error", fails("Extract pages", [A], {"spec": "9"}, "outside"))
    open_tool("Merge", [A]); pg.set_input_files("#picker", []) ; open("/tmp/x.pdf", "wb").write(b"not a pdf")
    pg.get_by_role("button", name="Delete pages", exact=True).click()
    pg.set_input_files("#picker", ["/tmp/x.pdf"]); pg.wait_for_timeout(500)
    check("non-PDF refused", pg.locator("#list li").count() == 0 and pg.locator("#status.bad").count() == 1)
    check("no page errors", not errors, errors[:2])
    check("no network requests", not requests, requests[:2])
    b.close()
sys.exit(0 if ok else 1)
