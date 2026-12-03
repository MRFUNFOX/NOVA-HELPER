#!/usr/bin/env python3
"""
Знак NOVA HELPER (утверждён 02.12.2026): квадратная жёлтая рамка, тёмная плитка со светом сверху,
гранёная путеводная звезда. Та же геометрия, что в app/src/lib/components/Logo.svelte.

Делает:
  mark.svg, icon.svg  — вектор (100×100)
  icon-1024.png       — источник для `npx tauri icon`
  ico/NN.png          — иконки 16–256 px, все из вектора с обычным сглаживанием (03.12.2026: отсечка по
                        пикселям давала «лесенку» — «Чёткий, но не пиксельный»)
  ../../app/src-tauri/icons/icon.ico и 32x32.png — собираются из ico/NN.png

Запуск (нужны python3 + Pillow и rsvg-convert):
  cd design/logo && python3 gen.py
  cd ../../app && npx tauri icon ../design/logo/icon-1024.png && rm -rf src-tauri/icons/android src-tauri/icons/ios
  cd ../design/logo && python3 gen.py --ico     # после tauri icon: заменить .ico, 32x32 и 64x64
"""
import io, math, os, subprocess, sys
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ICONS = os.path.join(HERE, '..', '..', 'app', 'src-tauri', 'icons')
YELLOW = '#FFC300'
LONG = ('#FFD84A', '#D08F00')
SHORT = ('#B88000', '#8A5F00')
GRAD = ('#30323a', '#111215')  # свет сверху


def geometry(N):
    b = max(1, round(N * 0.08))
    inner = N - 2 * b
    flat = N <= 28
    half = inner / 2
    R = half * (0.96 if flat else 0.94)
    R2 = R * (0.66 if flat else 0.64)
    w = R * (0.42 if flat else 0.34)
    return b, inner, flat, R, R2, w


def facets(N):
    """Треугольники звезды: (точки, цвет). Короткие лучи под длинными."""
    b, inner, flat, R, R2, w = geometry(N)
    c = N / 2
    P = lambda deg, r: (c + r * math.cos(math.radians(deg)), c + r * math.sin(math.radians(deg)))
    out = []
    for k in (1, 3, 5, 7, 0, 2, 4, 6):
        ang = -90 + k * 45
        tip = P(ang, R2 if k % 2 else R)
        if flat:
            light = dark = '#B88000' if k % 2 else YELLOW
        else:
            light, dark = SHORT if k % 2 else LONG
        out.append(([(c, c), P(ang - 22.5, w), tip], light))
        out.append(([(c, c), tip, P(ang + 22.5, w)], dark))
    return out


def svg(N, star=True):
    b, inner, *_ = geometry(N)
    f = lambda p: f'{p[0]:.2f} {p[1]:.2f}'
    body = ''.join(f'<path d="M{f(a)} L{f(bb)} L{f(cc)} Z" fill="{col}"/>' for (a, bb, cc), col in facets(N)) if star else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}">'
            f'<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{GRAD[0]}"/>'
            f'<stop offset="1" stop-color="{GRAD[1]}"/></linearGradient></defs>'
            f'<rect width="{N}" height="{N}" fill="{YELLOW}"/><rect x="{b}" y="{b}" width="{inner}" height="{inner}" fill="url(#bg)"/>'
            f'{body}</svg>')


def rsvg(text, N):
    p = subprocess.run(['rsvg-convert', '-w', str(N), '-h', str(N)], input=text.encode(), capture_output=True, check=True)
    return Image.open(io.BytesIO(p.stdout)).convert('RGBA')


def hinted(N, ss=8):
    """Рамка и плитка — из вектора (целые пиксели, и так чёткие); звезда — со сглаживанием: покрытие по
    подпикселям 8×8, края мягкие, без «лесенки». 03.12.2026: прежняя отсечка 30–65% давала ступеньки на
    наклонных лучах — владелец: «Чёткий, но не пиксельный»."""
    base = rsvg(svg(N, star=False), N)
    big = Image.new('RGBA', (N * ss, N * ss), (0, 0, 0, 0))
    mask = Image.new('L', (N * ss, N * ss), 0)
    d, dm = ImageDraw.Draw(big), ImageDraw.Draw(mask)
    for pts, col in facets(N):
        sp = [(x * ss, y * ss) for x, y in pts]
        d.polygon(sp, fill=col)
        dm.polygon(sp, fill=255)
    col, cov = big.reduce(ss), mask.reduce(ss)
    alpha = cov  # сглаживание как есть: доля покрытия пикселя
    star = Image.new('RGBA', (N, N))
    pc, pa, ps = col.load(), alpha.load(), star.load()
    for y in range(N):
        for x in range(N):
            r, g, bl, a = pc[x, y]
            if a:
                r, g, bl = (min(255, int(v * 255 / a)) for v in (r, g, bl))
            ps[x, y] = (r, g, bl, pa[x, y])
    base.alpha_composite(star)
    return base


SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]


def icon_png(N):
    # Все размеры — из вектора с обычным сглаживанием (03.12.2026: «Чёткий, но не пиксельный»).
    # Рамка резкая сама: её толщина и края — целые пиксели. hinted() оставлен для сравнения.
    return rsvg(svg(N), N)


def main():
    os.makedirs(os.path.join(HERE, 'ico'), exist_ok=True)
    if '--ico' not in sys.argv:
        vec = svg(100).replace('width="100" height="100" ', '')
        open(os.path.join(HERE, 'mark.svg'), 'w').write(vec)
        open(os.path.join(HERE, 'icon.svg'), 'w').write(vec)
        rsvg(svg(1024), 1024).save(os.path.join(HERE, 'icon-1024.png'))
    imgs = {}
    for N in SIZES:
        imgs[N] = icon_png(N)
        imgs[N].save(os.path.join(HERE, 'ico', f'{N}.png'))
    if '--ico' in sys.argv:
        big = imgs[256]
        big.save(os.path.join(ICONS, 'icon.ico'), sizes=[(n, n) for n in SIZES], append_images=[imgs[n] for n in SIZES if n != 256])
        imgs[32].save(os.path.join(ICONS, '32x32.png'))
        imgs[64].save(os.path.join(ICONS, '64x64.png'))
    print('ok')


if __name__ == '__main__':
    main()
