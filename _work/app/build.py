"""Build the single-file demo: nesting-demo.html

    python -I _work/app/build.py                 -> <repo>/nesting-demo.html
    python -I _work/app/build.py --out x.html    -> custom output path

Assembles, in this order (see template.html):
  1. CSS: the full obsidian-ui.css (reference copy, unchanged except one external url removed) + css/*.css
  2. Data: _work/data/demo_data.min.json and _work/app/data/excel_raw.json as inline JSON
     (<script type="application/json">, "</" escaped)
  3. JS: js/*.js sorted by name, then views/*.js sorted by name, each in its own <script>
     so a syntax error in one file cannot take the others down. js/50-engine.js is optional.
  4. A final <script>App.boot()</script>.
The output makes no network requests (system fonts, inline SVG icons, inline data).
"""
import argparse, glob, json, os, re, sys, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.normpath(os.path.join(HERE, ".."))
ROOT = os.path.normpath(os.path.join(WORK, ".."))

OBSIDIAN_CSS = os.path.join(ROOT, "_ref", "obsidian-css", "obsidian-ui.css")
DEMO_DATA = os.path.join(WORK, "data", "demo_data.min.json")
EXCEL_RAW = os.path.join(HERE, "data", "excel_raw.json")
TEMPLATE = os.path.join(HERE, "template.html")


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def safe_json(text):
    # Validate, then make it safe inside <script>: "</" can only occur inside JSON strings,
    # where "<\/" is an equivalent escape.
    json.loads(text)
    return text.replace("</", "<\\/").replace("<!--", "<\\!--")


def safe_js(text, name):
    if re.search(r"</script", text, re.I):
        sys.exit("build: %s contains '</script' - split the string (e.g. '<' + '/script')" % name)
    return text


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "nesting-demo.html"))
    args = ap.parse_args()

    css = read(OBSIDIAN_CSS)
    # The only non-data url in the reference CSS (external-link icon). Never fetch anything.
    css = css.replace('url("./public/external-link.svg")', "none")
    app_css = "\n".join(read(p) for p in sorted(glob.glob(os.path.join(HERE, "css", "*.css"))))

    js_files = sorted(glob.glob(os.path.join(HERE, "js", "*.js")))
    view_files = sorted(glob.glob(os.path.join(HERE, "views", "*.js")))
    scripts = []
    for p in js_files + view_files:
        rel = os.path.relpath(p, HERE).replace("\\", "/")
        scripts.append("<script data-src=\"%s\">\n%s\n</script>" % (rel, safe_js(read(p), rel)))

    data = safe_json(read(DEMO_DATA))
    excel = safe_json(read(EXCEL_RAW)) if os.path.exists(EXCEL_RAW) else "null"

    html = read(TEMPLATE)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    parts = {
        "/*@OBSIDIAN_CSS@*/": css,
        "/*@APP_CSS@*/": app_css,
        "@DEMO_DATA@": data,
        "@EXCEL_RAW@": excel,
        "<!--@SCRIPTS@-->": "\n".join(scripts),
        "@BUILD_STAMP@": stamp,
    }
    for k in parts:
        if k not in html:
            sys.exit("build: template is missing " + k)
    # single pass, so inserted content is never re-scanned for placeholders
    pat = re.compile("|".join(re.escape(k) for k in parts))
    html = pat.sub(lambda m: parts[m.group(0)], html)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    engine = os.path.exists(os.path.join(HERE, "js", "50-engine.js"))
    print("built %s  (%d KB, %d js + %d views, engine %s)" % (
        args.out, os.path.getsize(args.out) // 1024, len(js_files), len(view_files),
        "included" if engine else "not present"))


if __name__ == "__main__":
    main()
