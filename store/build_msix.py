"""Stage and pack FlowState_1.0.0.0_x64.msix using Windows SDK makeappx.exe."""
import os
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

STORE_DIR = Path(__file__).resolve().parent
ROOT = STORE_DIR.parent
ASSETS_SRC = STORE_DIR / "Assets"
STAGE_DIR = STORE_DIR / "msix_stage"
MANIFEST_SRC = STORE_DIR / "AppxManifest.xml"
EXE_SRC = ROOT / "FlowState.exe"
OUT_MSIX = ROOT / "FlowState_1.0.0.0_x64.msix"


def find_sdk_tool(name: str) -> str:
    kits = Path(r"C:\Program Files (x86)\Windows Kits\10\bin")
    if kits.exists():
        versions = sorted(
            [p for p in kits.iterdir() if p.is_dir() and p.name[0].isdigit()],
            key=lambda p: p.name,
            reverse=True,
        )
        for v in versions:
            cand = v / "x64" / name
            if cand.exists():
                return str(cand)
    cert_kit = Path(r"C:\Program Files (x86)\Windows Kits\10\App Certification Kit") / name
    if cert_kit.exists():
        return str(cert_kit)
    raise FileNotFoundError(f"Could not locate Windows SDK tool: {name}")


def main() -> None:
    if not EXE_SRC.exists():
        raise FileNotFoundError(f"Missing {EXE_SRC}. Run desktop/build_exe.py first.")
    ET.parse(MANIFEST_SRC)  # Validate XML before packing

    if STAGE_DIR.exists():
        shutil.rmtree(STAGE_DIR)
    assets_dst = STAGE_DIR / "Assets"
    assets_dst.mkdir(parents=True, exist_ok=True)

    shutil.copy2(EXE_SRC, STAGE_DIR / "FlowState.exe")
    shutil.copy2(MANIFEST_SRC, STAGE_DIR / "AppxManifest.xml")

    # Copy Store-required visual assets (single clean copy per base asset name)
    keep_assets = [
        "StoreLogo.png",
        "Square44x44Logo.png",
        "Square44x44Logo.targetsize-256.png",
        "Square44x44Logo.altform-unplated_targetsize-256.png",
        "Square71x71Logo.png",
        "Square150x150Logo.png",
        "Square310x310Logo.png",
        "Wide310x150Logo.png",
        "SplashScreen.png",
    ]
    for name in keep_assets:
        src = ASSETS_SRC / name
        if src.exists():
            shutil.copy2(src, assets_dst / name)

    makeappx = find_sdk_tool("makeappx.exe")
    cmd = [makeappx, "pack", "/o", "/d", str(STAGE_DIR), "/p", str(OUT_MSIX)]
    print("Running:", " ".join(cmd))
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        print("STDOUT:", res.stdout)
        print("STDERR:", res.stderr)
        sys.exit(res.returncode)

    print(res.stdout.strip())
    size_mb = OUT_MSIX.stat().st_size / (1024.0 * 1024.0)
    print(f"Built MSIX package: {OUT_MSIX} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
