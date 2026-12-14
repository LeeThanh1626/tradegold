"""Vẽ icon Trade Desk AI (đồng xu vàng có đường giá đi lên) ra packaging/icon.ico và web/public/favicon.svg.
Đổi hình thì sửa số ở đây rồi chạy lại: .venv\\Scripts\\python packaging\\make_icon.py
(web/src/components/logo.tsx chép cùng hình SVG, nhớ sửa theo)."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RIM, FACE, INNER, EDGE, SHINE, INK = "#b8801f", "#e8ad33", "#f5c95a", "#c48a1f", "#fbe39a", "#3a2a0b"
LINE = [(20, 40.5), (27, 33.5), (32.5, 37.5), (43, 26)]  # đường giá
ARROW = [(36.5, 25.6), (43.6, 25.4), (43.4, 32.4)]  # đầu mũi tên

SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- Trade Desk AI: đồng xu vàng, đường giá đi lên. Vẽ bằng packaging/make_icon.py -->
  <circle cx="32" cy="32" r="29" fill="{RIM}"/>
  <circle cx="32" cy="32" r="27" fill="{FACE}"/>
  <path d="M9.2 23.7A24.25 24.25 0 0 1 23.7 9.2" fill="none" stroke="{SHINE}" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="21.5" fill="{INNER}" stroke="{EDGE}" stroke-width="1.6"/>
  <g fill="none" stroke="{INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="{' '.join(f'{x},{y}' for x, y in LINE)}"/>
    <polyline points="{' '.join(f'{x},{y}' for x, y in ARROW)}"/>
  </g>
</svg>
"""


def draw(size: int) -> Image.Image:
    """Vẽ to gấp 8 lần rồi thu nhỏ cho mịn."""
    k = size * 8 / 64
    img = Image.new("RGBA", (size * 8, size * 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def circle(r, **kw):
        d.ellipse([(32 - r) * k, (32 - r) * k, (32 + r) * k, (32 + r) * k], **kw)

    circle(29, fill=RIM)
    circle(27, fill=FACE)
    w = 2.2 * k  # vệt sáng: cung tròn bán kính 24.25 từ 200° tới 250°
    r = 24.25 * k + w / 2
    c = 32 * k
    d.arc([c - r, c - r, c + r, c + r], 200, 250, fill=SHINE, width=round(w))
    circle(21.5 + 0.8, fill=EDGE)
    circle(21.5 - 0.8, fill=INNER)
    for pts in (LINE, ARROW):
        p = [(x * k, y * k) for x, y in pts]
        d.line(p, fill=INK, width=round(3.6 * k), joint="curve")
        for x, y in (p[0], p[-1]):  # đầu nét tròn
            rr = 1.8 * k
            d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=INK)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    (ROOT / "web/public/favicon.svg").write_text(SVG, encoding="utf-8")
    sizes = [16, 24, 32, 48, 64, 128, 256]
    big = draw(256)
    big.save(ROOT / "packaging/icon.ico", sizes=[(s, s) for s in sizes],
             append_images=[draw(s) for s in sizes[:-1]])
    print("ok")
