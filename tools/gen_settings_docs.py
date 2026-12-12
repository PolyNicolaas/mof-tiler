#!/usr/bin/env python3
"""Writes docs/SETTINGS.md from app/index.html: every step of every mode, its cards, and each
control with the words the app shows beside it (its label, its tooltip, the hints under it).
The page is the one description of the controls, so this list cannot drift from the app.

  python3 tools/gen_settings_docs.py           write docs/SETTINGS.md
  python3 tools/gen_settings_docs.py --check   fail if docs/SETTINGS.md is out of date (scripts/check.sh)
"""
import html, os, re, sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, OUT = os.path.join(ROOT, "app", "index.html"), os.path.join(ROOT, "docs", "SETTINGS.md")
# elements with no end tag (self-closed ones like <path/> get an end call, so they count)
VOID = {"input", "br", "img", "meta", "link", "hr", "source", "wbr", "col", "area", "base", "embed", "track"}
MODES = [("atoms-only", "Structure"), ("net-only", "Net"), ("tiles-only", "Tiles"), ("crystal-only", "Crystal"), ("", "Every mode")]


class Page(HTMLParser):
    """Collects, per data-page: cards [{title, items: [(kind, text, tip)]}]. Text inside a
    control's label, button or option is gathered until the element closes."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.steps, self.pages, self.menus = [], {}, []
        self.page = self.card = None
        self.stack = []            # open elements we collect text for: [tag, kind, tip, text, depth]
        self.depth = 0
        self.skip = 0              # inside <svg>, <script>, <style>

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("svg", "script", "style"): self.skip += 1
        if tag not in VOID: self.depth += 1
        cls = a.get("class") or ""
        if tag == "button" and "step" in cls.split() and a.get("data-step"):
            mode = next((m for m, _ in MODES if m and m in cls.split()), "")
            self.steps.append({"step": a["data-step"], "mode": mode, "title": a.get("title", ""), "cap": ""})
            self.stack.append(["button", "stepcap", "", [], self.depth]); return
        if tag == "div" and "page" in cls.split() and a.get("data-page"):
            self.page = self.pages.setdefault(a["data-page"], []); self.card = None; self.page_depth = self.depth; return
        # the File, View and Export menus, and the toolbars below the drawing
        if self.page is None and ((tag == "details" and "viewmenu" in cls.split()) or (tag == "div" and "toolbar" in cls.split())):
            name = a.get("aria-label") or ("Toolbar" if tag == "div" else a.get("id", "menu"))
            self.page = self.pages.setdefault("menu:" + name, []); self.menus.append(name)
            self.card = {"title": "", "items": []}; self.page.append(self.card); self.page_depth = self.depth
            if tag == "details": self.stack.append(["summary_wait", "", "", [], -1])
            return
        if self.stack and self.stack[-1][0] == "summary_wait" and tag == "summary":
            self.stack[-1] = ["summary", "title", "", [], self.depth]; return
        if self.page is None: return
        if tag == "section" and "card" in cls.split():
            self.card = {"title": "", "items": []}; self.page.append(self.card); return
        if self.card is None:
            self.card = {"title": "", "items": []}; self.page.append(self.card)
        if tag == "option" and self.stack: self.stack.append(["option", "option", "", [], self.depth]); return
        if tag == "h3": self.stack.append(["h3", "title", "", [], self.depth])
        elif tag in ("label", "button", "summary"): self.stack.append([tag, "control", a.get("title", "") or a.get("aria-label", ""), [], self.depth])
        elif tag == "span" and a.get("title") and "row" in cls.split(): self.stack.append(["span", "control", a["title"], [], self.depth])
        elif tag == "small" and self.stack: self.stack.append(["small", "small", "", [], self.depth])
        elif tag == "div" and "hint" in cls.split() and not a.get("id"):
            self.stack.append(["div", "hint", "", [], self.depth])
        elif tag == "input" and a.get("title") and not self.stack:
            self.card["items"].append(("control", a.get("aria-label", ""), a["title"]))

    def handle_endtag(self, tag):
        if tag in ("svg", "script", "style"): self.skip = max(0, self.skip - 1)
        if self.stack and self.stack[-1][0] == tag and self.stack[-1][4] == self.depth:
            t, kind, tip, text, _ = self.stack.pop()
            words = re.sub(r"\s+", " ", "".join(text)).strip()
            if kind == "option": self.stack[-1][3].append("\x00" + words + "\x01")
            elif kind == "small": self.stack[-1][3].append(" \x02" + words + "\x03 ")
            elif self.stack: self.stack[-1][3].append(" " + words + " ")    # nested: the outer one gets it
            elif kind == "stepcap": self.steps[-1]["cap"] = words
            elif kind == "title": self.card["title"] = words
            elif words or tip: self.card["items"].append((kind, words, tip))
        if tag in ("div", "details") and self.page is not None and self.depth == getattr(self, "page_depth", -1):
            if self.stack and self.stack[0][0] == "summary_wait": self.stack.pop(0)
            self.page = self.card = None
        if tag not in VOID: self.depth -= 1

    def handle_data(self, data):
        if self.stack and not self.skip: self.stack[-1][3].append(data)


def render():
    p = Page(); p.feed(open(SRC, encoding="utf-8").read())
    out = ["# Settings", "",
           "Every control in the app, step by step, with the words the app shows for it (its label,",
           "its tooltip in *italics*, and the hints beneath). Generated from `app/index.html` by",
           "`tools/gen_settings_docs.py`; [GUIDE.md](GUIDE.md) explains how to use them together, and",
           "[API.md](API.md) gives the same settings as script calls.", ""]
    for mode, name in MODES:
        steps = [s for s in p.steps if s["mode"] == mode]
        if not steps: continue
        out += [f"## {name}", ""]
        for s in steps:
            out += [f"### {s['cap'] or s['step']}", ""]
            if s["title"]: out += [s["title"].rstrip(".") + ".", ""]
            for card in p.pages.get(s["step"], []):
                if not card["items"] and not card["title"]: continue
                if card["title"]: out += [f"**{card['title']}**", ""]
                for kind, text, tip in card["items"]:
                    # a select's options: "Legend at (Top right / Top left / ...)"
                    opts = re.findall(r"\x00(.*?)\x01", text)
                    if opts: text = re.sub(r"\s+", " ", re.sub(r"\x00.*?\x01", " ", text)).strip() + " (" + " / ".join(o for o in opts if o) + ")"
                    # a menu item's small print is its description
                    sm = re.findall(r"\x02(.*?)\x03", text)
                    if sm: text = re.sub(r"\s+", " ", re.sub(r"\x02.*?\x03", " ", text)).strip() + ": " + "; ".join(sm)
                    text = text.replace("|", "\\|"); tip = tip.replace("|", "\\|")
                    if kind == "hint": out.append(f"  {text}")
                    else: out.append(f"- {text}" + (f" — *{tip}*" if tip else ""))
                out.append("")
    out += ["## Menus and toolbar", ""]
    for name in p.menus:
        cards = [c for c in p.pages["menu:" + name] if c["items"]]
        if not cards: continue
        title = cards[0]["title"] or {"Toolbar": "Toolbar under the drawing"}.get(name, name)
        out += [f"### {title.replace('▾', '').strip()}", ""]
        for card in cards:
            for kind, text, tip in card["items"]:
                opts = re.findall(r"\x00(.*?)\x01", text)
                if opts: text = re.sub(r"\s+", " ", re.sub(r"\x00.*?\x01", " ", text)).strip() + " (" + " / ".join(o for o in opts if o) + ")"
                sm = re.findall(r"\x02(.*?)\x03", text)
                if sm: text = re.sub(r"\s+", " ", re.sub(r"\x02.*?\x03", " ", text)).strip() + ": " + "; ".join(sm)
                text = text.replace("|", "\\|"); tip = tip.replace("|", "\\|")
                if kind == "hint": out.append(f"  {text}")
                elif text or tip: out.append(f"- {text or '(icon)'}" + (f" — *{tip}*" if tip else ""))
        out.append("")
    return "\n".join(out).rstrip() + "\n"


if __name__ == "__main__":
    text = render()
    if "--check" in sys.argv:
        if not os.path.exists(OUT) or open(OUT, encoding="utf-8").read() != text:
            print("docs/SETTINGS.md is out of date: run python3 tools/gen_settings_docs.py"); sys.exit(1)
        print("settings reference up to date")
    else:
        open(OUT, "w", encoding="utf-8").write(text); print("wrote", os.path.relpath(OUT, ROOT))
