"""Export a self-contained, double-clickable edition using the Python standard library."""

import base64
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "dist" / "iris-mansion.html"


def data_uri(path):
    mime = {".svg": "image/svg+xml", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp3": "audio/mpeg"}[Path(path).suffix]
    data = base64.b64encode((ROOT / path).read_bytes()).decode("ascii")
    return f"data:{mime};base64,{data}"


def style(match):
    css = (ROOT / match[1]).read_text(encoding="utf-8")
    css = re.sub(r"url\(\.\./(assets/[^)]+)\)", lambda m: f"url({data_uri(m[1])})", css)
    return f"<style>{css}</style>"


def script(match):
    name = match[1]
    code = (ROOT / name).read_text(encoding="utf-8")
    book = ""
    if name == "js/characters.js":
        # Keep image references small in sprite attributes and the gallery.
        code = re.sub(r'"(assets/[^"]+\.(?:jpg|webp))"', lambda m: f'picture("{data_uri(m[1])}")', code)
        code = """function picture(uri) {
  const bytes = Uint8Array.from(atob(uri.split(",")[1]), ch => ch.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], {type:uri.slice(5, uri.indexOf(";"))}));
}
""" + code
        paths = re.findall(r'"(story/[^"]+\.txt)"', code)
        if not paths:
            raise ValueError("No chapters found in the story manifest")
        story = "\n".join((ROOT / p).read_text(encoding="utf-8") for p in paths)
        text = json.dumps(story, ensure_ascii=False).replace("<", r"\u003c")
        book = f'<script id="story-bundle" type="application/json">{text}</script>'
    return f"{book}<script>{code}</script>"


def main():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html = html.replace("assets/iris.svg", data_uri("assets/iris.svg"))
    html = re.sub(r'assets/audio/[\w-]+\.mp3', lambda m: data_uri(m[0]), html)
    html = re.sub(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^"]*)?" />', style, html)
    html = re.sub(r'<script src="([^"?]+)(?:\?[^"]*)?"></script>', script, html)
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(html, encoding="utf-8")
    print(OUTPUT)


if __name__ == "__main__":
    main()
