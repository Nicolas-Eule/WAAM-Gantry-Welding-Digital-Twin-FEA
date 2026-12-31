"""Genera web/assets/maquina.glb a partir del ensamble CAD de la máquina exportado a GLB (grupos base, gantry, beam y carriage).

  python tools/modelo_maquina.py ensamble.glb [salida.glb]        requiere: trimesh numpy

Sobre el CAD hace lo que el ensamble no trae: rosca de los husillos, soportes de motor, tuerca y chumaceras del eje X,
pilotos del tablero, materiales, grata con su muñeca detrás del carro («grata»), y los dos efectores: «fijo» (pistola del CAD) y «muneca» (2 ejes). Medidas en mm; ejes del CAD: x = eje Y de máquina, y = vertical, z = eje X de máquina.
Nombres de nodo:  grupo__material__n   y, para lo que gira con un eje,  grupo__material__n__giro_<eje>_<cx>_<cy>_<cz>  (centro en décimas de mm).
"""
import sys
from pathlib import Path
import numpy as np, trimesh as tm
from trimesh.visual.material import PBRMaterial

#        color    metal  rugosidad
MAT = {"perfil": ("c3c8ce", .85, .42), "aluminio": ("b3b8be", .85, .40), "placa": ("9ba0a6", .80, .46), "acero": ("c9cdd1", .95, .24), "surco": ("5d6268", .90, .42), "tornillo": ("8d9196", .90, .34),
       "bastidor": ("202326", .15, .52), "motor": ("15171a", .25, .42), "negro": ("1b1d20", .35, .46), "caucho": ("26282a", .0, .85), "tablero": ("a9adae", .05, .55), "puerta": ("b4b8b8", .05, .50), "cromo": ("e2e5e8", 1., .16),
       "rueda": ("d9dcdf", .1, .45), "verde": ("0d5a2c", .05, .42), "azul": ("17256f", .05, .40), "gris": ("4c5055", .05, .55), "cobre": ("b8703f", .95, .32), "laton": ("c79a45", .95, .30), "bronce": ("a97b3c", .90, .38), "rojo": ("a11a14", .05, .4),
       "placaroja": ("22262a", .0, .6), "goma": ("202224", .0, .7), "alambre": ("8b9096", .85, .40), "plata": ("d3d6da", .95, .26), "camisa": ("8f949a", .85, .38), "pilotoverde": ("1f9d4d", .0, .25), "pilotoamarillo": ("e0a20f", .0, .25), "pilotorojo": ("c4261d", .0, .25)}
POR_COLOR = {"fdfdff": "perfil", "858585": "aluminio", "83807d": "tornillo", "6f6f6f": "tornillo", "131311": "bastidor", "000000": "motor", "98a4dc": "aluminio", "b8ceff": "acero", "b1b1b1": "acero", "bebcb5": "acero", "a3a3a3": "aluminio",
             "08854c": "tornillo", "171819": "tornillo", "121212": "caucho", "ffffff": "rueda", "d4d4d4": "aluminio", "e7e7e7": "cromo", "5c5c5c": "puerta", "373737": "caucho", "6f6b6b": "tornillo", "707070": "tornillo", "67728d": "acero",
             "60574d": "negro", "605751": "negro", "0d0d0d": "negro", "131313": "negro", "074118": "verde", "222222": "gris", "5a5a5a": "gris", "020202": "caucho", "080b4e": "azul", "3b0900": "cobre", "e59833": "laton", "e9e9eb": "acero", "8d0905": "rojo"}
# Husillos: grupo, eje de máquina, dirección CAD, centro, tramo roscado, muñones, radio, paso, entradas
HUS = [("base", "y", 0, (0, -93.4, s * 460.), (421.5, 1349), [(401, 421.5), (1349, 1393)], 10., 5., 1) for s in (-1, 1)] + \
      [("gantry", "z", 1, (cx, 0, cz), (14.5, 256.5), [(-6, 14.5), (256.5, 300)], 10., 5., 1) for cx, cz in ((890.7, 463.1), (1090.7, -462.9))] + \
      [("beam", "x", 2, (990.7, 201.4, 0), (-470, 480), [(-503, -470), (480, 490)], 4.5, 8., 4)]
escena = tm.Scene(); lote = {}; n = 0


ESPEJO = np.diag([-1., 1, 1, 1]); ESPEJO[0, 3] = 2 * 833.                    # la muñeca se dibuja con el motor B adelante y se monta hacia la viga
def acum(grupo, mat, malla, giro=None):
    if giro and giro.startswith(("giro_c", "giro_b")): malla = malla.copy(); malla.apply_transform(ESPEJO)
    lote.setdefault((grupo, mat, giro), []).append(malla)
def T(x, y, z): return tm.transformations.translation_matrix((x, y, z))
def suave(m, ang=.6): m.merge_vertices(merge_tex=True, merge_norm=True); return tm.graph.smooth_shade(m, angle=ang)


def caja(g, mat, a, b, giro=None):
    a, b = np.minimum(a, b), np.maximum(a, b); m = tm.creation.box(b - a, T(*((a + b) / 2))); m.unmerge_vertices(); acum(g, mat, m, giro)


def cil(g, mat, a, b, r, giro=None, s=28): acum(g, mat, suave(tm.creation.cylinder(r, segment=[a, b], sections=s)), giro)


def prisma(g, mat, poli, eje, a, b, agujeros=(), giro=None):
    """Extruye un contorno (con agujeros) entre a y b sobre un eje del CAD. El contorno va en los otros dos ejes, en orden cíclico."""
    from shapely.geometry import Polygon, Point
    p = Polygon(poli)
    for (u, v), r in agujeros: p = p.difference(Point(u, v).buffer(r, 16))
    m = tm.creation.extrude_polygon(p, b - a); v = m.vertices.copy(); w = np.empty_like(v)
    w[:, (eje + 1) % 3], w[:, (eje + 2) % 3], w[:, eje] = v[:, 0], v[:, 1], v[:, 2] + a; m.vertices = w; acum(g, mat, suave(m), giro)


def rect(u, v, du, dv, ch=0):
    return [(u - du + ch, v - dv), (u + du - ch, v - dv), (u + du, v - dv + ch), (u + du, v + dv - ch), (u + du - ch, v + dv), (u - du + ch, v + dv), (u - du, v + dv - ch), (u - du, v - dv + ch)] if ch else [(u - du, v - dv), (u + du, v - dv), (u + du, v + dv), (u - du, v + dv)]


def perno(g, p, eje, s, r=4.2, h=4.5):
    """Cabeza Allen que sobresale de p hacia s*eje."""
    d = np.zeros(3); d[eje] = s; p = np.array(p, float); cil(g, "tornillo", p, p + d * h, r, s=16); cil(g, "negro", p + d * h, p + d * (h + .15), r * .55, s=6)


def rosca(g, eje, d, c, tramo, r, paso, ent, giro):
    """Superficie helicoidal: perfil de un paso barrido alrededor del eje. Cresta brillante y canal oscuro en mallas aparte."""
    bola = ent == 1; hondo = r * (.17 if bola else .2); seg = 20 if bola else 14; p = paso / ent; t0, t1 = tramo
    pf = [(0, 0), (.30, 0), (.42, .75), (.65, 1), (.88, .75), (1, 0)] if bola else [(0, 0), (.38, 0), (.55, 1), (.83, 1), (1, 0)]
    N = int((t1 - t0) / paso * seg) + 1; ang = np.arange(N + 1) * 2 * np.pi / seg; u, w = (d + 1) % 3, (d + 2) % 3
    for e in range(ent):
        for k in range(len(pf) - 1):
            V = np.zeros((2 * (N + 1), 3))
            for j, (f, q) in enumerate(pf[k:k + 2]):
                R = r - hondo * q; a = ang + 2 * np.pi * e / ent; h = t0 + ang / (2 * np.pi) * paso + (f - 1) * p; h = np.clip(h, t0, t1)
                V[j::2, d] = h; V[j::2, u] = c[u] + R * np.cos(a); V[j::2, w] = c[w] + R * np.sin(a)
            i = np.arange(N) * 2; F = np.concatenate([np.c_[i, i + 2, i + 1], np.c_[i + 1, i + 2, i + 3]])
            m = tm.Trimesh(V, F, process=False); acum(g, "acero" if k == 0 else "surco", m, giro)


def nombre_giro(eje, c): return f"giro_{eje}_" + "_".join(str(round(v * 10)) for v in c)


# ---------------------------------------------------------------- CAD
cad = tm.load(sys.argv[1]); GR = cad.graph
giros = {(g, round(c[0]), round(c[2])): nombre_giro(e, c) for g, e, d, c, *_ in HUS}
def giro_cerca(g, m):
    """Acoples y ejes de motor: giran con el husillo que tienen en su misma línea."""
    for gg, e, d, c, *_ in HUS:
        o = [i for i in range(3) if i != d]
        if gg == g and np.linalg.norm((m[o] - np.array(c)[o])) < 12: return nombre_giro(e, c)
AX, AY = 990.7, 201.4
for nodo in sorted(GR.nodes_geometry):
    g, color = nodo.split("__")
    if (g, color) == ("beam", "ffffff"): continue                          # bolas dentro de los rodamientos lineales: no se ven
    M, geo = GR[nodo]; m = cad.geometry[geo].copy(); m.apply_transform(M); m.apply_scale(1000); m.visual = tm.visual.ColorVisuals(); q = m.copy(); q.merge_vertices(merge_tex=True, merge_norm=True)
    for caras in tm.graph.connected_components(q.face_adjacency, nodes=np.arange(len(q.faces)), min_len=1):
        p = tm.Trimesh(m.vertices, m.faces[caras], process=False); p.remove_unreferenced_vertices(); lo, hi = p.bounds; t = hi - lo; ce = (lo + hi) / 2; mat = POR_COLOR.get(color, "aluminio"); giro = None
        if (g, color) == ("base", "bebcb5") or (g == "gantry" and color == "858585" and t[1] > 310) or (g == "beam" and color == "83807d" and t[2] > 1000): continue   # husillos lisos
        if g == "gantry" and color == "858585" and t[1] < 3: continue       # lámina de 1,8 mm bajo los motores Z
        if g == "beam" and color == "858585" and max(t) < 12: continue
        if color in ("a3a3a3", "08854c", "171819") or (color == "98a4dc" and max(t) < 25) or (color == "000000" and max(t) < 14): giro = giro_cerca(g, ce)
        elif g == "gantry" and color in ("98a4dc", "000000") and lo[1] > 330: p.apply_translation((0, 6.2, 0))                      # sitio para la placa del soporte
        elif g == "beam" and color in ("98a4dc", "000000"):                                                                           # motor X girado: se endereza sobre su eje
            v = p.vertices[:, :2] - (AX, AY)
            if color == "98a4dc":
                an = np.radians(np.arange(0, 90, .25)); an_x = an[np.argmin([np.ptp(v @ (np.cos(a), np.sin(a))) + np.ptp(v @ (-np.sin(a), np.cos(a))) for a in an])]; print("motor X: estaba girado %.1f°" % np.degrees(an_x)); globals()["AN"] = an_x
                pend = globals().pop("PEND", [])
            else: globals().setdefault("PEND", []).append(p); continue
            for r in [p, *pend]: r.apply_transform(tm.transformations.rotation_matrix(-an_x, (0, 0, 1), (AX, AY, 0)))
            for r in pend: acum(g, "motor", r)
        if g == "base" and color == "fdfdff" and t[0] < 200: p.apply_translation((0, -3, 0))                                          # el motor Y se hundía en el perfil
        if color == "858585" and g == "base": mat = "placa" if t[0] > 900 else "tablero" if t[1] > 700 else "aluminio"
        if color == "83807d" and g == "carriage" and max(t) > 100: mat = "aluminio"
        if color == "000000" and not (g in ("base", "beam") or lo[1] > 330): mat = "negro"
        # La pistola y su abrazadera van en un grupo aparte: se ocultan al montar la muñeca. Los pernos de las ruedas se quedan en el carro.
        if g == "carriage" and (color in ("858585", "080b4e", "222222", "5a5a5a", "020202", "e9e9eb", "3b0900", "e59833", "8d0905") or (color == "83807d" and max(t) > 100)): g = "fijo"
        acum(g, mat, p, giro)

# ---------------------------------------------------------------- Husillos
for g, e, d, c, tramo, mun, r, paso, ent in HUS:
    gi = nombre_giro(e, c); rosca(g, e, d, c, tramo, r, paso, ent, gi)
    for a, b in mun:
        p, q = np.array(c, float), np.array(c, float); p[d], q[d] = a, b; cil(g, "acero", p, q, r * (.6 if ent == 1 else .88), gi)
    p, q = np.array(c, float), np.array(c, float); p[d], q[d] = tramo; cil(g, "surco", p, q, r * .8, gi)

# ---------------------------------------------------------------- Soportes de motor (brida NEMA 23: 57 mm, pernos a 47,14 mm)
P = 47.14 / 2
for s in (-1, 1):                                                          # eje Y: escuadra en L con nervios
    z, y = s * 460., -93.4; pie = -121.4
    prisma("base", "aluminio", [(pie, z - 30), (y + 30, z - 30), (y + 30, z + 30), (pie, z + 30)], 0, 1412, 1418, [((y, z), 19.2)])
    prisma("base", "aluminio", [(z - 30, 1374), (z + 30, 1374), (z + 30, 1412), (z - 30, 1412)], 1, pie, pie + 6)
    for k in (-1, 1):
        a = z + k * 30; prisma("base", "aluminio", [(1376, pie + 6), (1412, pie + 6), (1412, y + 24)], 2, min(a, a - 5 * k), max(a, a - 5 * k)); perno("base", (1384, pie + 6, z + k * 17), 1, 1)
        for j in (-1, 1): perno("base", (1412, y + j * P, z + k * P), 0, -1, 3.8, 4)
for cx, s in ((890.7, 1), (1090.7, -1)):                                    # eje Z: ménsula sobre el pórtico
    f = lambda v: s * v; cz = s * 463.; x0, x1 = cx - 30, cx + 30; za, zb = sorted((f(391), f(493)))
    prisma("gantry", "aluminio", [(za, x0), (zb, x0), (zb, x1), (za, x1)], 1, 337.6, 343.6, [((cz, cx), 19.2)])
    caja("gantry", "aluminio", (x0, 296, f(430)), (x1, 337.6, f(436)))
    for k in (-1, 1):
        a = cx + k * 30; prisma("gantry", "aluminio", [(337.6, f(436)), (337.6, f(490)), (330, f(490)), (298, f(436))], 0, min(a, a - 5 * k), max(a, a - 5 * k))
        perno("gantry", (cx + k * 17, 343.6, f(402)), 1, 1); perno("gantry", (cx + k * 17, 343.6, f(420)), 1, 1)
        for j in (-1, 1): perno("gantry", (cx + k * P, 337.6, cz + j * P), 1, -1, 3.8, 4)
# eje X: caja entre la placa lateral y la brida; el acople queda a la vista por arriba y por abajo
prisma("beam", "aluminio", rect(AX, AY, 30, 29, 3), 2, 486.1, 491.1, [((AX, AY), 12)])
prisma("beam", "aluminio", rect(AX, AY, 30, 30, 3), 2, 511, 517.1, [((AX, AY), 19.2)])
for k in (-1, 1):
    a = AX + k * 30; caja("beam", "aluminio", (a, AY - 27, 491.1), (a - 5 * k, AY + 27, 511))
    for j in (-1, 1): perno("beam", (AX + k * P, AY + j * P, 511), 2, -1, 3.8, 4); perno("beam", (AX + k * 17, AY + j * 22, 491.1), 2, 1, 3.4, 3.5)
# eje X: chumacera del extremo libre y tuerca unida al carro
prisma("beam", "negro", rect(AX, AY, 18, 18, 4), 2, -499, -485.9, [((AX, AY), 5.5)]); prisma("beam", "acero", [(AX + 11 * np.cos(a), AY + 11 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 33)[:-1]], 2, -500.2, -499, [((AX, AY), 5)])
for k in (-1, 1): perno("beam", (AX + k * 12.5, AY + k * 12.5, -499), 2, -1, 3, 3)
prisma("carriage", "bronce", rect(AX + .1, AY, 5.9, 15), 2, 26, 60, [((AX, AY), 4.7)])

# ---------------------------------------------------------------- Efectores del carro
def torno(g, mat, c, perfil, giro=None, s=40, ang=.5):
    """Sólido de revolución de eje vertical en c = (x, z). perfil = [(radio, altura), ...]."""
    m = tm.creation.revolve([(max(r, 1e-6), h) for r, h in perfil], sections=s); v = m.vertices.copy(); m.vertices = np.c_[c[0] + v[:, 0], v[:, 2], c[1] + v[:, 1]]; m.invert() if m.volume < 0 else None; acum(g, mat, suave(m, ang), giro)


def alambres(g, mat, tubos, giro=None, r=.35, s=3):
    """Alambres finos: un prisma triangular por tramo de cada polilínea."""
    V, F, k = [], [], 0
    for P in tubos:
        P = np.array(P, float); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(t, (.3, .2, .93)); u /= np.linalg.norm(u, axis=1)[:, None]; w = np.cross(t, u)
        for j in range(s): a = 2 * np.pi * j / s; V.append(P + r * (np.cos(a) * u + np.sin(a) * w))
        N = len(P); i = np.arange(N - 1)
        for j in range(s): a, b = k + j * N + i, k + (j + 1) % s * N + i; F += [np.c_[a, b, a + 1], np.c_[b, b + 1, a + 1]]
        k += s * N
    m = tm.Trimesh(np.concatenate(V), np.concatenate(F), process=False); acum(g, mat, m, giro)


GX, GZ, PG = 1040., 32., 160.; G0 = PG - 115                                # grata: eje U a la altura del eje B de la pistola, 207 mm detrás; cerdas a 115 mm del eje U
gV = f"giro_v_{GX * 10:.0f}_{PG * 10:.0f}_{GZ * 10:.0f}"; gU = gV.replace("giro_v", "giro_u"); gr = gV.replace("giro_v", "giro_grata"); az = np.random.default_rng(7)
# copa de alambre ondulado Ø75: falda abierta, casquete, collar con hexágono y vástago de 6 mm
mech = []
for capa, (r0, r1) in enumerate(((27, 37), (24, 32), (20, 26))):
    for a in np.linspace(0, 2 * np.pi, 230 - capa * 30, endpoint=False):
        a += az.normal(0, .02); q = np.linspace(0, 1, 11); f = az.uniform(0, 6.3); rr = r0 + (r1 - r0) * q ** .8 + .9 * np.sin(q * 21 + f); aa = a + .03 * np.cos(q * 21 + f) + az.normal(0, .02) * q
        mech.append(np.c_[GX + rr * np.cos(aa), G0 + 23 - 23 * q + az.uniform(0, .6) * q, GZ + rr * np.sin(aa)])
alambres("grata", "alambre", mech, gr, .36)
torno("grata", "plata", (GX, GZ), [(0, G0 + 40), (22, G0 + 40), (25, G0 + 39), (27, G0 + 36.5), (28.2, G0 + 28), (30, G0 + 23.5), (31.2, G0 + 22.5), (31.2, G0 + 21), (30, G0 + 20.2), (27.5, G0 + 21), (27, G0 + 30), (0, G0 + 32)], gr)
torno("grata", "acero", (GX, GZ), [(0, G0 + 43.5), (7.2, G0 + 43.5), (8, G0 + 42.7), (8, G0 + 40), (0, G0 + 40)], gr)
cil("grata", "acero", (GX, G0 + 43, GZ), (GX, G0 + 62, GZ), 3, gr)
# acople de latón: dos cuerpos Ø14 con cintura, un prisionero por lado
A0 = G0 + 50
torno("grata", "laton", (GX, GZ), [(3.1, A0), (6.4, A0), (7, A0 + .6), (7, A0 + 10), (5.6, A0 + 10.6), (5.6, A0 + 15.4), (7, A0 + 16), (7, A0 + 25.4), (6.4, A0 + 26), (2, A0 + 26)], gr, ang=.35)
for h in (5, 21): cil("grata", "negro", (GX, A0 + h, GZ), (GX + 7.3, A0 + h, GZ), 2, gr, 12); cil("grata", "tornillo", (GX, A0 + h, GZ), (GX + 7.15, A0 + h, GZ), 2.6, gr, 16)
cil("grata", "acero", (GX, A0 + 20, GZ), (GX, A0 + 36, GZ), 1.6, gr)
# motor DC tipo 550: Ø36 x 57, camisa, ventanas, tapa y bornes
B0 = A0 + 31
torno("grata", "plata", (GX, GZ), [(0, B0 - 4), (6, B0 - 4), (6.5, B0 - 3.5), (6.5, B0), (16.5, B0), (17.8, B0 + 1.3), (17.8, B0 + 50), (0, B0 + 50)], gU)
torno("grata", "camisa", (GX, GZ), [(17.8, B0 + 14), (19.2, B0 + 14), (19.2, B0 + 42), (17.8, B0 + 42)], gU)
torno("grata", "goma", (GX, GZ), [(17.8, B0 + 50), (17.8, B0 + 55), (16.5, B0 + 57), (6, B0 + 57), (6, B0 + 60), (0, B0 + 60)], gU)
for k in range(4):
    a = np.pi / 4 + k * np.pi / 2; cil("grata", "negro", (GX + 11.5 * np.cos(a), B0 - .15, GZ + 11.5 * np.sin(a)), (GX + 11.5 * np.cos(a), B0 + 1, GZ + 11.5 * np.sin(a)), 3.2, gU, 16)
for k in (-1, 1): caja("grata", "laton", (GX - 2.4, B0 + 57, GZ + k * 11 - .4), (GX + 2.4, B0 + 63, GZ + k * 11 + .4), gU)
# gira con U: abrazadera partida del motor y eje
prisma("grata", "aluminio", rect(GZ, GX, 24, 25, 5), 1, PG - 9, PG + 9, [((GZ, GX), 19.3)], gU); caja("grata", "negro", (GX - 25.2, PG - 9.2, GZ - .6), (GX - 19, PG + 9.2, GZ + .6), gU)
cil("grata", "tornillo", (GX - 22, PG, GZ + 24), (GX - 22, PG, GZ + 27), 2.7, gU, 14); cil("grata", "acero", (GX + 24, PG, GZ), (GX + 48, PG, GZ), 6, gU)
# tirantes que unen por encima de la viga el soporte de adelante con el de atrás
for a, b in ((-20.5, -14.5), (100.5, 106.5)): caja("carriage", "aluminio", (936, 240, a), (996.7, 246, b))

# Muñeca de 2 ejes: C (giro en Z) con motor NEMA 17 y B (inclinación) con motor NEMA 14; eje B a 130 mm de la punta
CX, CZ, PB = 833., 32., 160.; gC = f"giro_c_{CX * 10:.0f}_{PB * 10:.0f}_{CZ * 10:.0f}"; gB = gC.replace("giro_c", "giro_b")
def nema(g, c, eje, s, lado, largo, giro=None):
    """Paso a paso con la brida en c y el cuerpo hacia s*eje: tapas de aluminio, paquete negro y cuatro tornillos."""
    d = np.zeros(3); d[eje] = s; c = np.array(c, float); o = [i for i in range(3) if i != eje]; h = lado / 2; ej2 = [(eje + 1) % 3, (eje + 2) % 3]
    for a, b, m_, e in ((0, 9, "aluminio", 0), (9, largo - 10, "motor", .4), (largo - 10, largo, "aluminio", 0)):
        u, v = sorted((c[eje] + s * a, c[eje] + s * b)); prisma(g, m_, rect(c[ej2[0]], c[ej2[1]], h - e, h - e, lado * .1), eje, u, v, giro=giro)
    for i in (-1, 1):
        for j in (-1, 1): q = c.copy(); q[o[0]] += i * lado * .37; q[o[1]] += j * lado * .37; cil(g, "tornillo", q + d * largo, q + d * (largo + 1.2), lado * .06, giro, 12)
    q = c.copy(); q[o[1]] += h + 2; cil(g, "goma", q + d * (largo - 6), q + d * (largo - 6) + np.eye(3)[o[1]] * 3, 3.2, giro, 12)


# Muñeca de la grata: V (giro en Z) con NEMA 17 y U (inclinación) con NEMA 14, detrás del carro. En V0 el motor U mira hacia afuera.
px = 999.7; WG = 44
prisma("grata", "aluminio", [(158, -20.5), (246, -20.5), (246, 106.5), (158, 106.5)], 0, px, px + 7)
prisma("grata", "aluminio", [(GZ - 38, px + 7), (GZ + 38, px + 7), (GZ + 30, GX + 28), (GZ + 24, GX + 34), (GZ - 24, GX + 34), (GZ - 30, GX + 28)], 1, 238, 246, [((GZ, GX), 14)])
for k in (-1, 1): a = GZ + k * 35; prisma("grata", "aluminio", [(px + 7, 238), (px + 17, 238), (px + 17, 232), (px + 7, 190)], 2, min(a, a - 6 * k), max(a, a - 6 * k))
for i in (-1, 1):
    for j in (-1, 1): perno("grata", (px + 7, 202 + i * 36, GZ + 11 + j * 52), 0, 1, 4.2, 4.5); perno("grata", (GX + i * 15.5, 238, GZ + j * 15.5), 1, -1, 2.6, 2.6)
nema("grata", (GX, 246, GZ), 1, 1, 42.3, 40); torno("grata", "negro", (GX, GZ), [(14, 238), (24, 238), (24, 229), (10, 229), (10, 238)])
torno("grata", "acero", (GX, GZ), [(0, 229), (21, 229), (22, 228), (22, 222), (0, 222)], gV)
prisma("grata", "aluminio", rect(GZ, GX + WG / 2 + 1, 20, WG / 2 + 21, 4), 1, 214, 222, giro=gV); prisma("grata", "aluminio", rect(PG + 24, GZ, 38, 20, 5), 0, GX + WG - 7, GX + WG + 1, [((PG, GZ), 11.1)], gV)
nema("grata", (GX + WG + 1, PG, GZ), 0, 1, 35.2, 34, gV)

# fijo al carro: placa frontal, ménsula y motor C
prisma("muneca", "aluminio", [(156, -20.5), (246, -20.5), (246, 106.5), (156, 106.5)], 0, 935.7, 943.7, [])
prisma("muneca", "aluminio", [(CZ - 38, 935.7), (CZ + 38, 935.7), (CZ + 30, CX - 30), (CZ + 24, CX - 36), (CZ - 24, CX - 36), (CZ - 30, CX - 30)], 1, 238, 246, [((CZ, CX), 14)])
for k in (-1, 1): a = CZ + k * 35; prisma("muneca", "aluminio", [(935.7, 238), (872, 238), (872, 230), (935.7, 176)], 2, min(a, a - 6 * k), max(a, a - 6 * k))
for i in (-1, 1):
    for j in (-1, 1): perno("muneca", (935.7, 201 + i * 36, CZ + 11 + j * 52), 0, -1, 4.2, 4.5); perno("muneca", (CX + i * 15.5, 238, CZ + j * 15.5), 1, -1, 2.6, 2.6)
nema("muneca", (CX, 246, CZ), 1, 1, 42.3, 40); torno("muneca", "negro", (CX, CZ), [(14, 238), (24, 238), (24, 229), (10, 229), (10, 238)])
# gira con C: disco, brazo en L y motor B
torno("muneca", "acero", (CX, CZ), [(0, 229), (21, 229), (22, 228), (22, 222), (0, 222)], gC); W = 40
prisma("muneca", "aluminio", rect(CZ, CX - W / 2 - 1, 20, W / 2 + 21, 4), 1, 214, 222, giro=gC); prisma("muneca", "aluminio", rect(PB + 24, CZ, 38, 20, 5), 0, CX - W - 1, CX - W + 7, [((PB, CZ), 11.1)], gC)
nema("muneca", (CX - W - 1, PB, CZ), 0, -1, 35.2, 34, gC)
# inclina con B: eje, abrazadera partida, cuerpo recto de la pistola, cuello, boquilla y alambre
cil("muneca", "acero", (CX - W - 3, PB, CZ), (CX - 18, PB, CZ), 6, gB); prisma("muneca", "aluminio", rect(CZ, CX - 4, 19, 21, 5), 1, PB - 13, PB + 13, [((CZ, CX), 11.1)], gB); caja("muneca", "negro", (CX + 11, PB - 13.2, CZ - .6), (CX + 17.2, PB + 13.2, CZ + .6), gB)
for h in (-7, 7): cil("muneca", "tornillo", (CX + 14, PB + h, CZ + 19), (CX + 14, PB + h, CZ + 22), 2.7, gB, 14)
torno("muneca", "gris", (CX, CZ), [(0, PB + 34), (11, PB + 34), (13, PB + 32), (13, PB + 16), (11, PB + 14), (11, PB - 20), (0, PB - 20)], gB); torno("muneca", "azul", (CX, CZ), [(13.2, PB + 30), (13.9, PB + 29), (13.9, PB + 18), (13.2, PB + 17)], gB)
torno("muneca", "acero", (CX, CZ), [(0, PB - 20), (8, PB - 20), (8, PB - 58), (0, PB - 58)], gB); torno("muneca", "negro", (CX, CZ), [(8, PB - 50), (10.6, PB - 50), (10.6, PB - 62), (8, PB - 62)], gB)
torno("muneca", "cobre", (CX, CZ), [(8, PB - 62), (10.6, PB - 62), (10.6, PB - 100), (8.6, PB - 117), (7.2, PB - 117), (7.2, PB - 90)], gB); cil("muneca", "cobre", (CX, PB - 90, CZ), (CX, PB - 113, CZ), 3.2, gB); cil("muneca", "acero", (CX, PB - 112, CZ), (CX, PB - 130, CZ), .7, gB, 8)
cil("muneca", "laton", (CX + 11, PB + 24, CZ), (CX + 22, PB + 24, CZ), 7.5, gB); cil("muneca", "goma", (CX + 22, PB + 24, CZ), (CX + 34, PB + 24, CZ), 9, gB)   # entrada de la manguera, del lado contrario al motor B

cil("muneca", "aluminio", (939.7, 246, 98), (939.7, 338, 98), 4); torno("muneca", "negro", (939.7 - 16, 98), [(10, 326), (13, 326), (13, 338), (10, 338), (10, 326)])   # guía de la manguera
cil("fijo", "acero", (CX, 86, CZ), (CX, 70, CZ), .7, s=8)                     # alambre de la pistola fija: 13 mm fuera de la boquilla

# ---------------------------------------------------------------- Pilotos del tablero (puerta en z = 500)
for x, c in ((820, "verde"), (891.7, "amarillo"), (963.4, "rojo")):
    y = -300; prisma("base", "negro", rect(x, y + 33, 24, 7, 1.5), 2, 500, 501.2); cil("base", "rueda", (x - 13, y + 33, 501.2), (x + 13, y + 33, 501.25), .9, s=8)
    cil("base", "cromo", (x, y, 500), (x, y, 506), 15.5, s=40); cil("base", "piloto" + c, (x, y, 506), (x, y, 513), 11.8, s=40)
    b = tm.creation.icosphere(3, 11.8); b.apply_scale((1, 1, .38)); b.apply_translation((x, y, 513)); acum("base", "piloto" + c, b)

# ---------------------------------------------------------------- Salida
for (g, mat, giro), L in sorted(lote.items(), key=str):
    m = tm.util.concatenate([tm.Trimesh(x.vertices, x.faces, process=False) for x in L]); m.apply_scale(.001); h, me, ru = MAT[mat]; n += 1
    lin = [((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4)] + [1.0]
    m.visual = tm.visual.TextureVisuals(material=PBRMaterial(name=mat, baseColorFactor=lin, metallicFactor=me, roughnessFactor=ru)); nom = f"{g}__{mat}__{n}" + (f"__{giro}" if giro else ""); escena.add_geometry(m, node_name=nom, geom_name=nom)
sal = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[1] / "web/assets/maquina.glb"
sal.write_bytes(escena.export(file_type="glb")); print(sal, len(escena.geometry), "mallas,", sum(len(x.faces) for x in escena.geometry.values()), "triángulos, %.1f MB" % (sal.stat().st_size / 1e6))
