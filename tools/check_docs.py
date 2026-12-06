"""Check the documentation: links resolve, and the examples marked to run do run.

    python3 tools/check_docs.py [--out DIR] [--links-only]

1. Every relative link in README.md, AGENTS.md and docs/*.md points to a file that exists,
   and every #anchor to a heading in that file (GitHub's anchor rules).
2. Every ```json block right after a line <!-- run: label --> is run as steps by the driver,
   with {cif} = app/examples/NU-1000-csq-net.cif. It must finish without errors.
"""
import glob, json, os, re, sys, unicodedata

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
DOCS = [os.path.join(ROOT, f) for f in ("README.md", "AGENTS.md")] + sorted(glob.glob(os.path.join(ROOT, "docs", "*.md")))
CIF = os.path.join(ROOT, "app", "examples", "NU-1000-csq-net.cif")


def anchors(md):
    """GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens, repeats numbered."""
    seen, out = {}, set()
    in_code = False
    for line in md.splitlines():
        if line.startswith("```"):
            in_code = not in_code
        if in_code or not line.startswith("#"):
            continue
        text = re.sub(r"^#+\s*", "", line).strip()
        text = re.sub(r"`|\*\*|\*", "", text)
        text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
        a = "".join(c for c in text.lower() if c.isalnum() or c in " -_" or unicodedata.category(c).startswith("L"))
        a = a.replace(" ", "-")
        n = seen.get(a, 0); seen[a] = n + 1
        out.add(a if n == 0 else f"{a}-{n}")
    return out


def check_links():
    bad = []
    for doc in DOCS:
        md = open(doc, encoding="utf8").read()
        text = re.sub(r"```.*?```", "", md, flags=re.S)
        for target in re.findall(r"\]\(([^)\s]+)\)", text):
            if re.match(r"^[a-z]+:", target):
                continue                                   # http:, https:, mailto:
            path, _, frag = target.partition("#")
            dest = os.path.normpath(os.path.join(os.path.dirname(doc), path)) if path else doc
            if not os.path.exists(dest):
                bad.append(f"{os.path.relpath(doc, ROOT)}: link to missing {target}"); continue
            if frag and dest.endswith(".md") and frag not in anchors(open(dest, encoding="utf8").read()):
                bad.append(f"{os.path.relpath(doc, ROOT)}: no heading #{frag} in {os.path.relpath(dest, ROOT)}")
    return bad


def examples():
    for doc in DOCS:
        md = open(doc, encoding="utf8").read()
        for m in re.finditer(r"<!-- run: ([^>]*?) -->\s*```json\n(.*?)```", md, flags=re.S):
            yield os.path.relpath(doc, ROOT), m.group(1), m.group(2)


def main():
    bad = check_links()
    print(f"== links in {len(DOCS)} files: {'ok' if not bad else str(len(bad)) + ' broken'}")
    if "--links-only" not in sys.argv:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from mof_tiler import MofTiler, StepError, _fill
        out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(os.environ.get("TMPDIR", "/tmp"), "mof-tiler-docs")
        os.makedirs(out, exist_ok=True)
        found = list(examples())
        with MofTiler() as app:
            for doc, label, block in found:
                try:
                    steps = _fill(json.loads(block), {"cif": CIF, "name": "example"})
                    app.run(steps, out)
                    print(f"   ok   {doc}: {label}")
                except (StepError, json.JSONDecodeError) as e:
                    bad.append(f"{doc}: example '{label}': {e}"); print(f"   FAIL {doc}: {label}: {e}")
            if app.errors:
                bad.append(f"page errors: {app.errors}")
        print(f"== {len(found)} examples run")
    if bad:
        print("\n".join(["docs check failed:"] + ["  - " + b for b in bad])); sys.exit(1)
    print("docs check passed")


if __name__ == "__main__":
    main()
