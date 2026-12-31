"""Figuras y animaciones del analisis a partir de resultados/.   Uso: python3 figuras.py [termicas|campos|graficas]   Necesita numpy, matplotlib, pyvista y Pillow."""
import glob, json, os, sys, tomllib
import numpy as np, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from PIL import Image, ImageDraw, ImageFont
A = os.path.dirname(os.path.abspath(__file__)); R = f'{A}/resultados'; F = f'{A}/figuras'; os.makedirs(F, exist_ok=True)
P = ['muro_recto', 'cilindro_d80', 'torre_hexagonal', 'muro_sinusoidal', 'cilindro_doble_pared', 'jarron_hexagonal_girado', 'brida_con_agujero', 'soporte_L']
N = ['Muro recto', 'Cilindro D80', 'Torre hexagonal', 'Muro ondulado', 'Cilindro doble', 'Jarrón girado', 'Brida', 'Soporte en L']
AZ, NA, GR, VE = '#2a5f9e', '#c8602a', '#8a9099', '#2f8f7f'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 9.5, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#9aa1a9', 'axes.labelcolor': '#333', 'xtick.color': '#555', 'ytick.color': '#555', 'axes.grid': True, 'grid.color': '#e4e7ea', 'grid.linewidth': .7, 'axes.axisbelow': True, 'legend.frameon': False, 'savefig.dpi': 150, 'savefig.bbox': 'tight', 'axes.titlesize': 10.5, 'axes.titleweight': 'bold', 'axes.titlelocation': 'left'})
fuente = ImageFont.truetype(matplotlib.get_data_path() + '/fonts/ttf/DejaVuSans.ttf', 17); negra = ImageFont.truetype(matplotlib.get_data_path() + '/fonts/ttf/DejaVuSans-Bold.ttf', 19)

def res(p, s, m='ER70S-6', x=''):
    f = f'{R}/{p}_{m}_{s}{x}.toml'; return tomllib.load(open(f, 'rb')) if os.path.exists(f) else None

def malla(p, s, m='ER70S-6'):
    """Lee <base>_campos.msh: nodos, hexaedros, capa y campos por celda o nodo."""
    it = iter(open(f'{R}/{p}_{m}_{s}_campos.msh')); X = H = capa = None; C = {}
    for l in it:
        l = l.strip()
        if l == '$Nodes': n = int(next(it)); X = np.array([next(it).split()[1:] for _ in range(n)], float)
        elif l == '$Elements': n = int(next(it)); E = np.array([next(it).split() for _ in range(n)], int); capa = E[:, 3] - 1; H = E[:, 5:] - 1
        elif l in ('$ElementData', '$NodeData'):
            next(it); nom = next(it).strip().strip('"'); [next(it) for _ in range(5)]; n = int(next(it)); V = np.array([next(it).split()[1:] for _ in range(n)], float); C[nom] = V if V.shape[1] > 1 else V[:, 0]
    return X, H, capa, C

def rejilla(X, H):
    import pyvista as pv; return pv.UnstructuredGrid(np.c_[np.full(len(H), 8), H].ravel(), np.full(len(H), 12, np.uint8), X)

def camara(pl, X, z=1.0):
    c = (X.min(0) + X.max(0)) / 2; d = np.ptp(X, 0).max(); f = c + d * np.array([0, 0, -.13]); pl.camera_position = [tuple(f + d * np.array([-1.15, -1.75, 1.25])), tuple(f), (0, 0, 1)]; pl.camera.view_angle = 30; pl.camera.zoom(z)

def dibujo(X, H, v, lim, mapa, titulo, sel=None, defor=None, w=620, h=430, zoom=1.12, gris=None, bordes=True, unidad=''):
    import pyvista as pv; pl = pv.Plotter(off_screen=True, window_size=(w, h)); pl.set_background('white'); Y = X if defor is None else X + defor
    if gris is not None and gris.any(): pl.add_mesh(rejilla(Y, H[gris]).extract_surface(algorithm='dataset_surface'), color='#c9ced4', show_edges=False, smooth_shading=False, ambient=.35)
    s = np.ones(len(H), bool) if sel is None else sel; g = rejilla(Y, H[s]); nodal = len(v) == len(X); (g.point_data if nodal else g.cell_data)['v'] = v if nodal else v[s]
    pl.add_mesh(g.extract_surface(algorithm='dataset_surface'), scalars='v', cmap=mapa, clim=lim, show_edges=bordes, edge_color='#202020', edge_opacity=.22, line_width=.5, ambient=.42, diffuse=.7, scalar_bar_args=dict(title=unidad or ' ', vertical=False, position_x=.27, position_y=.015, width=.46, height=.05, label_font_size=14, title_font_size=15, n_labels=3, fmt='%.0f', color='#333333'))
    camara(pl, X, zoom); im = Image.fromarray(pl.screenshot(None, return_img=True)); pl.close(); ImageDraw.Draw(im).text((14, 10), titulo, fill='#222', font=negra); return im

def termicas():
    """Animacion del deposito: temperatura de cada pieza, sin y con limpieza."""
    import pyvista as pv
    for p, nom in zip(P, N):
        if os.path.exists(f'{F}/termica_{p}.gif') or not res(p, 'con'): continue
        X, H, capa, _ = malla(p, 'sin'); datos = []
        for s in ('sin', 'con'):
            b = open(f'{R}/{p}_ER70S-6_{s}_cuadros.bin', 'rb').read(); nn, nc, nf = np.frombuffer(b, np.int32, 3); o = np.frombuffer(b, np.int32, nc, 12); k = 12 + 4 * nc; Q = []
            for _ in range(nf): Q.append((np.frombuffer(b, np.float32, 1, k)[0], np.frombuffer(b, np.int32, 1, k + 4)[0], np.frombuffer(b, np.float32, nn, k + 8))); k += 8 + 4 * nn
            datos.append((o, Q))
        # los dos lados muestran el mismo avance de la pieza; el tiempo transcurrido es distinto
        cu = []; K = 40
        for i in range(K):
            par = []
            for (o, Q), s in zip(datos, ('Sin limpieza', 'Con limpieza a 150 °C')):
                n0 = int((capa == 0).sum()); meta = n0 + (len(H) - n0) * min(1, (i + 1) / (K - 2)); j = next(j for j, q in enumerate(Q) if q[1] >= meta - .5); j = j if i < K - 2 else min(len(Q) - 1, j + 4 * (i - K + 3)); t, na, T = Q[j]; act = o <= na
                par.append(dibujo(X, H, np.clip(T, 20, 3000), (20, 1000), 'inferno', '', sel=act, w=450, h=340, zoom=1.2, bordes=False, unidad='Temperatura [°C]')); d = ImageDraw.Draw(par[-1]); d.text((12, 8), s, fill='#222', font=negra); d.text((12, 32), f'{t / 60:.0f} min', fill='#555', font=fuente)
            im = Image.new('RGB', (900, 340), 'white'); im.paste(par[0], (0, 0)); im.paste(par[1], (450, 0)); cu.append(im.quantize(200, method=Image.Quantize.FASTOCTREE, dither=0))
        cu[0].save(f'{F}/termica_{p}.gif', save_all=True, append_images=cu[1:], duration=[140] * (K - 1) + [1500], loop=0, optimize=True); print('termica', p, os.path.getsize(f'{F}/termica_{p}.gif') // 1024, 'kB', flush=True)

def campos():
    """Por pieza, con limpieza: temperatura pico, dureza, tension residual sobre la deformada y esfuerzo bajo carga lateral."""
    for p, nom in zip(P, N):
        if os.path.exists(f'{F}/campos_{p}.png') or not res(p, 'con'): continue
        X, H, c, D = malla(p, 'con'); pz = c > 0; r = res(p, 'con'); u = D['desplazamiento']; e = 12 / np.abs(u).max(); e = float(f'{e:.0g}'); q = lambda k: np.percentile(D[k][pz], [2, 98])
        ims = [dibujo(X, H, D['t85'], q('t85'), 'cividis_r', 'Tiempo de enfriamiento t8/5', pz, gris=~pz, unidad='s'), dibujo(X, H, D['HV'], q('HV'), 'viridis', 'Dureza', pz, gris=~pz, unidad='HV'),
               dibujo(X, H, D['residual'], (0, np.percentile(D['residual'], 99)), 'turbo', f'Tensión residual (deformada x{e:g})', defor=u * e, unidad='MPa'), dibujo(X, H, D['vm_lateral'], (0, np.percentile(D['vm_lateral'][pz], 99)), 'turbo', 'Von Mises con 1 kN lateral', unidad='MPa')]
        im = Image.new('RGB', (1240, 860), 'white'); [im.paste(x, ((i % 2) * 620, (i // 2) * 430)) for i, x in enumerate(ims)]; im.quantize(200, dither=0).save(f'{F}/campos_{p}.png', optimize=True); print('campos', p, flush=True)

if __name__ == '__main__':
    q = sys.argv[1:] or ['termicas', 'campos', 'graficas']
    if 'termicas' in q: termicas()
    if 'campos' in q: campos()
    if 'graficas' in q:
        import graficas; graficas.todas()
