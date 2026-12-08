"""
Builds the single-file FlowState Windows Installer (FlowState_Setup.exe)
by first building the latest offline FlowState app binary via build_exe.py,
then embedding that latest binary + README.md inside flowstate_installer.cpp.
"""

import os
import subprocess
import sys

import build_exe

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DESKTOP_DIR = os.path.dirname(__file__)
OUT_SETUP = os.path.join(ROOT, "FlowState_Setup.exe")
OUT_PAYLOAD_H = os.path.join(DESKTOP_DIR, "embedded_payload.h")
INSTALLER_CPP = os.path.join(DESKTOP_DIR, "flowstate_installer.cpp")


def write_byte_array(f, var_name, len_name, raw_bytes):
    f.write(f"static const size_t {len_name} = {len(raw_bytes)};\n")
    f.write(f"static const unsigned char {var_name}[] = {{\n")
    for i in range(0, len(raw_bytes), 24):
        chunk = ",".join(str(b) for b in raw_bytes[i : i + 24])
        f.write(f"  {chunk},\n")
    f.write("};\n\n")


def main():
    # 1. Always build fresh latest app executable first
    html_bytes = build_exe.build_single_html()
    build_exe.write_cpp_header(html_bytes)

    gpp = build_exe.find_gpp()
    env = os.environ.copy()
    gpp_dir = os.path.dirname(gpp)
    if gpp_dir:
        env["PATH"] = gpp_dir + os.pathsep + env.get("PATH", "")

    # Compile Win32 resources (icon + VERSIONINFO) for app & setup executables
    app_rc = os.path.join(DESKTOP_DIR, "app.rc")
    app_res = os.path.join(DESKTOP_DIR, "app.res")
    app_extra = [build_exe.compile_rc(app_rc, app_res, env)] if os.path.exists(app_rc) else []

    inst_rc = os.path.join(DESKTOP_DIR, "installer.rc")
    inst_res = os.path.join(DESKTOP_DIR, "installer.res")
    inst_extra = [build_exe.compile_rc(inst_rc, inst_res, env)] if os.path.exists(inst_rc) else []

    # Build a clean staged FlowState_stage.exe (guaranteed not locked by running FlowState.exe!)
    staged_exe = os.path.join(DESKTOP_DIR, "FlowState_stage.exe")
    app_cmd = [
        gpp, "-O2", "-std=c++17", "-mwindows", "-static", "-static-libgcc", "-static-libstdc++",
        build_exe.CPP_SRC, *app_extra, "-o", staged_exe, "-lws2_32", "-lshell32", "-luser32",
    ]
    res = subprocess.run(app_cmd, capture_output=True, text=True, env=env)
    if res.returncode != 0:
        print(res.stdout, res.stderr)
        sys.exit(res.returncode)

    with open(staged_exe, "rb") as f:
        exe_bytes = f.read()
    with open(os.path.join(ROOT, "README.md"), "rb") as f:
        readme_bytes = f.read()

    # 2. Write embedded_payload.h for the installer
    with open(OUT_PAYLOAD_H, "w", encoding="utf-8") as f:
        f.write("#pragma once\n#include <cstddef>\n\n")
        write_byte_array(f, "FLOWSTATE_EXE_BYTES", "FLOWSTATE_EXE_LEN", exe_bytes)
        write_byte_array(f, "FLOWSTATE_README_BYTES", "FLOWSTATE_README_LEN", readme_bytes)

    # 3. Compile FlowState_Setup.exe (fallback to FlowState_Setup_updated.exe if currently open)
    target_setup = OUT_SETUP
    inst_cmd = [
        gpp, "-O2", "-std=c++17", "-mwindows", "-static", "-static-libgcc", "-static-libstdc++",
        INSTALLER_CPP, *inst_extra, "-o", target_setup, "-lcomctl32", "-lole32", "-luuid", "-lshell32", "-lgdi32", "-ladvapi32",
    ]
    print("Compiling installer:", " ".join(inst_cmd))
    res2 = subprocess.run(inst_cmd, capture_output=True, text=True, env=env)
    if res2.returncode != 0 and "Permission denied" in (res2.stderr or ""):
        target_setup = os.path.join(ROOT, "FlowState_Setup_updated.exe")
        inst_cmd[inst_cmd.index(OUT_SETUP)] = target_setup
        print(f"FlowState_Setup.exe is currently open; building to {target_setup} instead...")
        res2 = subprocess.run(inst_cmd, capture_output=True, text=True, env=env)
    if res2.returncode != 0:
        print(res2.stdout, res2.stderr)
        sys.exit(res2.returncode)

    # 4. Run built-in --verify self-check on compiled setup binary
    ver = subprocess.run([target_setup, "--verify"])
    if ver.returncode != 0:
        print("Installer --verify failed with code", ver.returncode)
        sys.exit(ver.returncode)

    size_mb = os.path.getsize(target_setup) / (1024.0 * 1024.0)
    print(f"Built & verified single-file installer: {target_setup} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
