"""
Downloads Outfit + DM Sans WOFF2 fonts (latin subset) and writes
FlowState/desktop/offline_fonts.css with base64-embedded @font-face rules
so FlowState.exe renders the exact same typography 100% offline.
"""

import base64
import os
import re
import urllib.request

CSS_URL = (
    "https://fonts.googleapis.com/css2?"
    "family=Chakra+Petch:wght@600;700&"
    "family=DM+Sans:wght@400;500;600;700&"
    "family=Fraunces:opsz,wght@9..144,600;9..144,700&"
    "family=Fredoka:wght@500;600;700&"
    "family=Outfit:wght@500;600;700;800&"
    "family=Pixelify+Sans:wght@400;500;600;700&"
    "family=Press+Start+2P&"
    "family=Share+Tech+Mono&"
    "family=Silkscreen:wght@400;700&"
    "family=Syne:wght@600;700;800&"
    "family=VT323&display=swap"
)
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    )
}
OUT_CSS = os.path.join(os.path.dirname(__file__), "offline_fonts.css")


def fetch_bytes(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read()


def main():
    css_text = fetch_bytes(CSS_URL).decode("utf-8")
    # Extract only latin blocks (or fall back to all blocks if comments absent)
    blocks = re.findall(r"/\*\s*latin\s*\*/\s*(@font-face\s*\{[^}]+\})", css_text)
    if not blocks:
        blocks = re.findall(r"(@font-face\s*\{[^}]+\})", css_text)

    cache = {}
    inlined = []
    for blk in blocks:
        def repl(m):
            url = m.group(1)
            if url not in cache:
                raw = fetch_bytes(url)
                cache[url] = base64.b64encode(raw).decode("ascii")
            return f"url(data:font/woff2;base64,{cache[url]})"

        inlined.append(re.sub(r"url\((https://[^)]+)\)", repl, blk))

    out = "\n".join(inlined)
    with open(OUT_CSS, "w", encoding="utf-8") as f:
        f.write(out)

    print(f"Saved {len(inlined)} @font-face rules ({len(cache)} woff2 files, {len(out)/1024:.1f} KB) to {OUT_CSS}")


if __name__ == "__main__":
    main()
