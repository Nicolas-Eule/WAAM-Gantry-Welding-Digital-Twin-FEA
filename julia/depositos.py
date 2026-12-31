"""Compone las animaciones del deposito a partir de los cuadros que graba app/tools/animaciones.js.   Uso: python3 depositos.py <carpeta con los cuadros>"""
import json, sys
from figuras import *
for p, nom in zip(P, N):
    d = f'{sys.argv[1]}/{p}'
    if not os.path.exists(f'{d}/cuadros.json'): print('faltan cuadros de', p); continue
    q = json.load(open(f'{d}/cuadros.json'))['cap']; L = sorted(glob.glob(f'{d}/[0-9]*.png')); cu = []
    if len(L) != len(q): sys.exit(f'{p}: {len(L)} cuadros y {len(q)} rotulos')
    for f, (k, n, e, T) in zip(L, q):
        im = Image.open(f).convert('RGB').resize((560, 457), Image.LANCZOS).crop((0, 0, 560, 418)); g = ImageDraw.Draw(im); lim = e == 'limpieza'
        g.rectangle((0, 0, 560, 34), fill='white'); g.text((12, 7), nom, fill='#222', font=negra); t = f'Capa {k} de {n}   ' + (f'Limpieza a {T} °C' if lim else 'Depósito'); g.text((548 - g.textlength(t, font=fuente), 8), t, fill=AZ if lim else NA, font=fuente); cu.append(im)
    # una sola paleta para toda la animacion: evita parpadeo y reduce el tamano
    m = Image.new('RGB', (560, 418 * 6)); [m.paste(cu[int(i)], (0, 418 * j)) for j, i in enumerate(np.linspace(0, len(cu) - 1, 6))]; pal = m.quantize(128); cu = [c.quantize(palette=pal, dither=0) for c in cu]; s = f'{F}/deposito_{p}.gif'
    cu[0].save(s, save_all=True, append_images=cu[1:], duration=[130] * (len(cu) - 1) + [1500], loop=0, optimize=True); print('deposito', p, len(cu), 'cuadros', os.path.getsize(s) // 1024, 'kB', flush=True)
