"""Drives dist/offpdf.html in headless Chrome with real files. Run: python3 tests/ui_test.py"""
import os, sys, tempfile
from playwright.sync_api import sync_playwright
import re

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fx = lambda n: os.path.join(root, "tests", "fixtures", n)
import json, subprocess
def inspect(path):
    return json.loads(subprocess.check_output(["node", os.path.join(root, "tests", "inspect.js"), path]))
page_count = lambda path: inspect(path)["pages"]
ok = True
def check(name, cond):
    global ok
    print(("PASS " if cond else "FAIL ") + name)
    ok = ok and cond

with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_context(accept_downloads=True).new_page()
    errors, requests = [], []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("request", lambda r: requests.append(r.url) if not r.url.startswith(("file:", "blob:", "data:")) else None)
    pg.goto("file://" + os.path.join(root, "dist", "offpdf.html"))

    def run(tool, files, field=None, angle=None):
        pg.click(f"#tabs button:has-text('{tool}')")
        pg.set_input_files("#picker", files)
        pg.wait_for_function("document.querySelectorAll('#list li').length>0")
        if field is not None: pg.fill("#field", field)
        if angle: pg.select_option("#angle", angle)
        with pg.expect_download() as d:
            pg.click("#go")
        path = os.path.join(tmp, d.value.suggested_filename)
        d.value.save_as(path)
        return path

    m = run("Merge", [fx("a.pdf"), fx("b.pdf")])
    check("merge gives 5 pages", page_count(m) == 5)
    e = run("Extract", [fx("a.pdf")], "2-3")
    check("extract gives 2 pages", page_count(e) == 2)
    r = run("Delete pages", [fx("a.pdf")], "1")
    check("delete leaves 2 pages", page_count(r) == 2)
    i = run("Images to PDF", [fx("two.png")])
    check("image makes 1 page", page_count(i) == 1)
    rot = run("Rotate", [fx("a.pdf")], "", "90")
    check("rotate turns all 3 pages 90 degrees", inspect(rot) == {"pages": 3, "rotations": [90, 90, 90]})
    # a bad range shows an error instead of a download
    pg.click("#tabs button:has-text('Extract')")
    pg.set_input_files("#picker", [fx("a.pdf")])
    pg.wait_for_function("document.querySelectorAll('#list li').length>0")
    pg.fill("#field", "9")
    pg.click("#go")
    pg.wait_for_function("document.querySelector('#status').className==='bad'")
    check("bad range shows an error", "outside" in pg.inner_text("#status"))
    # a non-PDF is refused
    open(os.path.join(tmp, "x.pdf"), "wb").write(b"not a pdf")
    pg.click("#tabs button:has-text('Merge')")
    pg.set_input_files("#picker", [os.path.join(tmp, "x.pdf")])
    pg.wait_for_timeout(500)
    check("non-PDF refused", pg.locator("#list li").count() == 0 and pg.locator("#status.bad").count() == 1)
    check("no page errors", not errors)
    check("no network requests", not requests)
    b.close()
sys.exit(0 if ok else 1)
