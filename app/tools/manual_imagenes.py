"""Recorta y numera las capturas de tools/manual.js y escribe manual/MANUAL.md. Necesita Pillow."""
import json, os
from PIL import Image, ImageDraw, ImageFont
M = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'manual'); I = os.path.join(M, 'img'); K = 1.5
D = json.load(open(os.path.join(I, '_datos.json'), encoding='utf8')); os.makedirs(os.path.join(I, 'controles'), exist_ok=True)
try: F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 17)
except OSError: F = ImageFont.load_default(17)
def guarda(im, f, color=False): (im.convert('RGB') if color else im.convert('RGB').quantize(128, dither=0)).save(f, optimize=True)
for g, n in (('_condiciones', 'condiciones'), ('_general', 'general')): im = Image.open(f'{I}/{g}.png').convert('RGB'); guarda(im.resize((im.width * 2 // 3, im.height * 2 // 3), 3), f'{I}/{n}.png', True)
out = []
for s in D:
    im = Image.open(f"{I}/_{s['k']}.png").convert('RGB'); x, y, w, h = [v * K for v in s['z']]; x, y = max(0, x), max(0, y); lim = (x, y, min(im.width, x + w), min(im.height, y + h)); filas = []
    for i, c in enumerate(s['cc'], 1):
        if not isinstance(c, list): filas.append((i, None, *s['n'][i - 1])); continue
        a, b, cw, ch = [v * K for v in c]; r = [max(0, a - 6), max(0, b - 6), min(im.width, a + cw + 6), min(im.height, b + ch + 6)]
        if r[3] - r[1] > 330: r[3] = r[1] + 330
        q = im.crop([int(v) for v in r]); f = f"controles/{s['k']}_{i:02d}.png"; guarda(q, f'{I}/{f}'); filas.append((i, (f, q.width), *s['n'][i - 1]))
    P = 0 if s['k'] == 'vista' else 16; h = Image.new('RGB', (int(lim[2] - lim[0]) + 2 * P, int(lim[3] - lim[1]) + 2 * P), 'white'); h.paste(im.crop([int(v) for v in lim]), (P, P)); im = h; ox, oy = P - int(lim[0]), P - int(lim[1])      # margen: los numeros del borde no se cortan
    d = ImageDraw.Draw(im)
    for i, c in enumerate(s['cc'], 1):
        if not isinstance(c, list): continue
        a, b, cw, ch = [v * K for v in c]; a += ox; b += oy; d.rounded_rectangle([a - 3, b - 3, a + cw + 3, b + ch + 3], 6, outline=(200, 60, 40), width=2)
        t = str(i); r = 13; X = max(r + 1, a - 13); Y = max(r + 1, b - 3); d.ellipse([X - r, Y - r, X + r, Y + r], fill=(200, 60, 40)); d.text((X, Y), t, fill='white', font=F, anchor='mm')
    guarda(im, f"{I}/{s['k']}.png", s['k'] == 'vista')
    A = min(900, int((lim[2] - lim[0]) / K)); out.append(f"### {s['t']}\n\n{s['d']}\n\n<img src=\"img/{s['k']}.png\" width=\"{A}\" alt=\"{s['t']}\">\n\n| N.º | Control | Nombre | Propósito |\n|---|---|---|---|\n" + '\n'.join(f"| {i} | " + (f'<img src="img/{f[0]}" width="{min(230, round(f[1] / K))}" alt="{n}">' if f else '(ver captura)') + f" | **{n}** | {t} |" for i, f, n, t in filas) + '\n')
cab = open(os.path.join(M, 'guia.md'), encoding='utf8').read(); n = sum(len(s['n']) for s in D)
open(os.path.join(M, 'MANUAL.md'), 'w', encoding='utf8').write(cab.replace('{{CONTROLES}}', '\n'.join(out)).replace('{{N}}', str(n))); print(len(D), 'paneles,', n, 'controles')
