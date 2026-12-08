"""
Bundles FlowState (HTML + CSS + all JS modules including trained Mini-AI weights)
into a single 100% offline HTML payload, embeds it in a C++ header, and compiles
FlowState/FlowState.exe using MinGW/MSYS2 g++.
"""

import base64
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DESKTOP_DIR = os.path.dirname(__file__)
OUT_EXE = os.path.join(ROOT, "FlowState.exe")
OUT_HTML = os.path.join(DESKTOP_DIR, "FlowState_offline.html")
OUT_HEADER = os.path.join(DESKTOP_DIR, "embedded_html.h")
CPP_SRC = os.path.join(DESKTOP_DIR, "flowstate_launcher.cpp")


def build_single_html():
    with open(os.path.join(ROOT, "index.html"), "r", encoding="utf-8") as f:
        html = f.read()

    # Replace external Google Fonts links with embedded offline @font-face CSS (Outfit + DM Sans)
    fonts_css = ""
    fonts_path = os.path.join(DESKTOP_DIR, "offline_fonts.css")
    if os.path.exists(fonts_path):
        with open(fonts_path, "r", encoding="utf-8") as ff:
            fonts_css = f"<style>\n{ff.read()}\n</style>\n"
    html = re.sub(r'\s*<link[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*', "\n", html)

    # Embed crisp 88x88 Store badge PNG directly as data URI for offline WebView2/Edge favicon
    icon_png = os.path.join(ROOT, "store", "Assets", "Square44x44Logo.scale-200.png")
    if os.path.exists(icon_png):
        with open(icon_png, "rb") as icf:
            b64 = base64.b64encode(icf.read()).decode("ascii")
        html = html.replace(
            'href="store/Assets/AppIcon_1024.png"',
            f'href="data:image/png;base64,{b64}"',
        )

    # Inline styles.css
    with open(os.path.join(ROOT, "styles.css"), "r", encoding="utf-8") as f:
        css = f.read()
    html = html.replace(
        '<link rel="stylesheet" href="styles.css" />',
        f"{fonts_css}<style>\n{css}\n</style>",
    )

    # Inline all local <script defer src="..."></script> tags in exact order
    def inline_script(match):
        rel_path = match.group(1)
        full_path = os.path.join(ROOT, rel_path.replace("/", os.sep))
        with open(full_path, "r", encoding="utf-8") as sf:
            js_code = sf.read()
        # Prevent accidental </script> termination inside string literals
        js_code = js_code.replace("</script>", "<\\/script>")
        return f"<script>\n{js_code}\n</script>"

    html = re.sub(r'<script\s+defer\s+src="([^"]+)"\s*>\s*</script>', inline_script, html)

    with open(OUT_HTML, "w", encoding="utf-8") as f:
        f.write(html)

    raw_bytes = html.encode("utf-8")
    print(f"Bundled single offline HTML: {len(raw_bytes) / 1024:.1f} KB")
    return raw_bytes


def write_cpp_header(raw_bytes):
    with open(OUT_HEADER, "w", encoding="utf-8") as f:
        f.write("#pragma once\n#include <cstddef>\n\n")
        f.write(f"static const size_t FLOWSTATE_HTML_LEN = {len(raw_bytes)};\n")
        f.write("static const unsigned char FLOWSTATE_HTML[] = {\n")
        for i in range(0, len(raw_bytes), 20):
            chunk = ",".join(str(b) for b in raw_bytes[i : i + 20])
            f.write(f"  {chunk},\n")
        f.write("};\n")
    print(f"Generated {OUT_HEADER}")


def find_gpp():
    candidates = [
        r"C:\msys64\ucrt64\bin\g++.exe",
        r"C:\MinGW\bin\g++.exe",
        "g++",
    ]
    for c in candidates:
        if os.path.exists(c) or c == "g++":
            return c
    return "g++"


def find_windres():
    candidates = [
        r"C:\msys64\ucrt64\bin\windres.exe",
        r"C:\MinGW\bin\windres.exe",
        "windres",
    ]
    for c in candidates:
        if os.path.exists(c) or c == "windres":
            return c
    return "windres"


def compile_rc(rc_path, res_path, env):
    windres = find_windres()
    cmd = [windres, rc_path, "-O", "coff", "-o", res_path]
    res = subprocess.run(cmd, cwd=os.path.dirname(rc_path), capture_output=True, text=True, env=env)
    if res.returncode != 0:
        print("windres failed:", res.stdout, res.stderr)
        sys.exit(res.returncode)
    return res_path


def compile_exe():
    gpp = find_gpp()
    env = os.environ.copy()
    gpp_dir = os.path.dirname(gpp)
    if gpp_dir:
        env["PATH"] = gpp_dir + os.pathsep + env.get("PATH", "")

    rc_path = os.path.join(DESKTOP_DIR, "app.rc")
    res_obj = os.path.join(DESKTOP_DIR, "app.res")
    extra_objs = [compile_rc(rc_path, res_obj, env)] if os.path.exists(rc_path) else []

    cmd = [
        gpp,
        "-O2",
        "-std=c++17",
        "-mwindows",
        "-static",
        "-static-libgcc",
        "-static-libstdc++",
        CPP_SRC,
        *extra_objs,
        "-o",
        OUT_EXE,
        "-lws2_32",
        "-lshell32",
        "-luser32",
    ]
    print("Compiling:", " ".join(cmd))
    res = subprocess.run(cmd, capture_output=True, text=True, env=env)
    target_exe = OUT_EXE
    if res.returncode != 0 and "Permission denied" in (res.stderr or ""):
        target_exe = os.path.join(ROOT, "FlowState_updated.exe")
        cmd[cmd.index(OUT_EXE)] = target_exe
        print(f"FlowState.exe is currently running; building to {target_exe} instead...")
        res = subprocess.run(cmd, capture_output=True, text=True, env=env)
    if res.returncode != 0:
        print("STDOUT:", res.stdout)
        print("STDERR:", res.stderr)
        sys.exit(res.returncode)
    size_kb = os.path.getsize(target_exe) / 1024.0
    print(f"Successfully built single executable: {target_exe} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    data = build_single_html()
    write_cpp_header(data)
    compile_exe()
