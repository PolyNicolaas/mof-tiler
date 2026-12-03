"""Collect expected natural-tiling signatures from the IZA-SC tiling sheets.

Data source: IZA Structure Commission, Database of Zeolite Structures,
https://america.iza-structure.org/IZA-SC/ (natural tilings by Blatov,
Delgado-Friedrichs, O'Keeffe & Proserpio). Only the signature strings
(facts) are stored, as test expectations; the PDFs are not redistributed.
"""
import re, sys, os, json, urllib.request, pypdf, io

CACHE = sys.argv[2] if len(sys.argv) > 2 else "izacache"
codes = [c.strip() for c in open(sys.argv[1]) if c.strip()]

def parse_token(tok):
    if not tok: return None
    if tok[0] in "12" and len(tok) >= 2:
        size, rest = int(tok[:2]), tok[2:]
    else:
        size, rest = int(tok[0]), tok[1:]
    return size, int(rest) if rest else 1

def parse_symbol(sym):           # "4.52.82" -> {4:1,5:2,8:2}
    d = {}
    for tok in sym.replace(" ", "").split("."):
        if tok:
            s, e = parse_token(tok); d[s] = d.get(s, 0) + e
    return d

def parse_signature(line):
    out = []
    for m in re.finditer(r"(\d*)\s*\[([0-9.\s]+)\]", line):
        out.append((int(m.group(1)) if m.group(1) else 1, parse_symbol(m.group(2))))
    return out

res = {}
for code in codes:
    fn = os.path.join(CACHE, code + ".pdf")
    if not os.path.exists(fn):
        try:
            data = urllib.request.urlopen(f"https://america.iza-structure.org/IZA-SC/Tilings/{code}.pdf", timeout=30).read()
            open(fn, "wb").write(data)
        except Exception as e:
            res[code] = {"error": str(e)}; continue
    try:
        txt = pypdf.PdfReader(fn).pages[0].extract_text()
    except Exception as e:
        res[code] = {"error": "pdf: " + str(e)}; continue
    head = txt.split("TILES")[0]
    head = head.split(code, 1)[-1] if code in head else head
    sig = parse_signature(head)
    feat = re.search(r"Special features:\s*(.*)", txt)
    res[code] = {"signature": [[n, {str(k): v for k, v in d.items()}] for n, d in sig],
                 "features": feat.group(1).strip() if feat else ""}
json.dump(res, sys.stdout, indent=0)
