"""Generate Microsoft Store visual assets and Windows .ico from the master FlowState artwork."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "Assets"
SRC_ART = Path(
    r"C:\Users\ASUS\.gemini\antigravity\brain\f68b3386-937e-4c7c-bdf3-51881ffa10a2\appicon_raw_v2_1796759210706.jpg"
)


def make_squircle_icon(src: Image.Image) -> Image.Image:
    """Extract the centered rounded-square emblem with clean transparent corners."""
    # Crop tightly around the inner squircle bounds (136..888) and upscale smoothly to 1024x1024
    cropped = src.convert("RGBA").crop((136, 136, 888, 888))
    upscaled = cropped.resize((940, 940), Image.Resampling.LANCZOS)

    # Anti-aliased 4x supersampled rounded-square alpha mask matching the rim curvature
    mask_hi = Image.new("L", (940 * 4, 940 * 4), 0)
    draw = ImageDraw.Draw(mask_hi)
    draw.rounded_rectangle(
        (0, 0, 940 * 4 - 1, 940 * 4 - 1),
        radius=int(940 * 4 * 0.215),
        fill=255,
    )
    mask = mask_hi.resize((940, 940), Image.Resampling.LANCZOS)
    upscaled.putalpha(mask)

    canvas = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    canvas.paste(upscaled, (42, 42), upscaled)
    return canvas


def load_font(size: int, bold: bool = False):
    candidates = (
        ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf"]
        if bold
        else ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"]
    )
    for path in candidates:
        p = Path(path)
        if p.exists():
            return ImageFont.truetype(str(p), size=size)
    return ImageFont.load_default()


def save_square(icon: Image.Image, filename: str, size: int) -> None:
    out = icon.resize((size, size), Image.Resampling.LANCZOS)
    out.save(ASSETS / filename, format="PNG")


def save_wide(icon: Image.Image, filename: str, w: int, h: int, bg_rgba=(29, 28, 34, 255), with_text: bool = True) -> None:
    canvas = Image.new("RGBA", (w, h), bg_rgba)
    icon_size = int(h * (0.64 if with_text else 0.72))
    badge = icon.resize((icon_size, icon_size), Image.Resampling.LANCZOS)

    if with_text:
        title_font = load_font(int(h * 0.21), bold=True)
        sub_font = load_font(int(h * 0.088), bold=False)
        draw = ImageDraw.Draw(canvas)
        title = "FlowState"
        sub = "Energy-Aware Daily Planner"
        tb = draw.textbbox((0, 0), title, font=title_font)
        tw = tb[2] - tb[0]
        gap = int(w * 0.045)
        total_w = icon_size + gap + tw
        start_x = (w - total_w) // 2
        badge_y = (h - icon_size) // 2
        canvas.paste(badge, (start_x, badge_y), badge)

        text_x = start_x + icon_size + gap
        title_y = int(h * 0.30)
        sub_y = int(h * 0.58)
        draw.text((text_x, title_y), title, font=title_font, fill=(247, 245, 240, 255))
        draw.text((text_x, sub_y), sub, font=sub_font, fill=(183, 180, 194, 255))
    else:
        canvas.paste(badge, ((w - icon_size) // 2, (h - icon_size) // 2), badge)

    canvas.save(ASSETS / filename, format="PNG")


def main() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    if SRC_ART.exists():
        raw = Image.open(SRC_ART)
        raw.save(ASSETS / "AppIcon_Raw.png", format="PNG")
    elif (ASSETS / "AppIcon_Raw.png").exists():
        raw = Image.open(ASSETS / "AppIcon_Raw.png")
    else:
        raise FileNotFoundError(f"Master icon not found at {SRC_ART}")

    icon = make_squircle_icon(raw)
    icon.save(ASSETS / "AppIcon_1024.png", format="PNG")

    # Multi-resolution Windows .ico for Win32 .exe + MSIX desktop integration
    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    icon.save(ASSETS / "FlowState.ico", format="ICO", sizes=ico_sizes)

    # Microsoft Store MSIX required & recommended visual assets (scale-100 and scale-200)
    save_square(icon, "StoreLogo.png", 50)
    save_square(icon, "StoreLogo.scale-100.png", 50)
    save_square(icon, "StoreLogo.scale-200.png", 100)

    save_square(icon, "Square44x44Logo.png", 44)
    save_square(icon, "Square44x44Logo.scale-100.png", 44)
    save_square(icon, "Square44x44Logo.scale-200.png", 88)
    save_square(icon, "Square44x44Logo.targetsize-256.png", 256)
    save_square(icon, "Square44x44Logo.altform-unplated_targetsize-256.png", 256)

    save_square(icon, "Square71x71Logo.png", 71)
    save_square(icon, "Square71x71Logo.scale-200.png", 142)

    save_square(icon, "Square150x150Logo.png", 150)
    save_square(icon, "Square150x150Logo.scale-100.png", 150)
    save_square(icon, "Square150x150Logo.scale-200.png", 300)

    save_square(icon, "Square310x310Logo.png", 310)
    save_square(icon, "Square310x310Logo.scale-200.png", 620)

    save_wide(icon, "Wide310x150Logo.png", 310, 150, with_text=True)
    save_wide(icon, "Wide310x150Logo.scale-100.png", 310, 150, with_text=True)
    save_wide(icon, "Wide310x150Logo.scale-200.png", 620, 300, with_text=True)

    save_wide(icon, "SplashScreen.png", 620, 300, with_text=True)
    save_wide(icon, "SplashScreen.scale-100.png", 620, 300, with_text=True)
    save_wide(icon, "SplashScreen.scale-200.png", 1240, 600, with_text=True)

    print(f"Generated {len(list(ASSETS.glob('*')))} assets in {ASSETS}")


if __name__ == "__main__":
    main()
