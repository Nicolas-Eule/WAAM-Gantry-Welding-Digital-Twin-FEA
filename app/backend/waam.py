"""Ayudas para escribir programas WAAM en Python dentro de DT-WAAM.

Todo lo que el script imprime con print() se interpreta como G-code (coordenadas de pieza, mm).
Estas funciones solo imprimen líneas de G-code; también puede imprimir G-code a mano.

    from waam import *
    inicio(avance=240)
    for n in range(10):
        capa(n + 1)
        trayectoria([(0, 0), (100, 0)], z=4 + 2 * n)
        esperar(45)
    fin()
"""
import math

_estado = {"avance": 240.0, "z_salto": 10.0, "espera_arco": 0.3, "retroceso": 1.0}


def _n(v):
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def _xyz(x=None, y=None, z=None):
    return "".join(f" {k}{_n(v)}" for k, v in (("X", x), ("Y", y), ("Z", z)) if v is not None)


def comentario(texto):
    print(f"({texto})")


def inicio(avance=240, z_seguro=20, voltaje=None, alambre=None, z_salto=10, espera_arco=0.3, retroceso=1.0):
    """Encabezado: unidades, modo absoluto, altura segura y avance de soldadura [mm/min]."""
    _estado.update(avance=float(avance), z_salto=float(z_salto), espera_arco=float(espera_arco), retroceso=float(retroceso))
    print("%")
    if voltaje is not None and alambre is not None:
        print(f"(SET V={_n(voltaje)} WFS={_n(alambre)})")
    print("G21 G90")
    print(f"G0 Z{_n(z_seguro)}")
    print(f"G1 F{_n(avance)}")


def capa(n):
    print(f"(CAPA {n})")


def rapido(x=None, y=None, z=None):
    print("G0" + _xyz(x, y, z))


def soldar(x=None, y=None, z=None, f=None):
    print("G1" + _xyz(x, y, z) + (f" F{_n(f)}" if f else ""))


def arco(encendido=True, espera=None):
    if encendido:
        print("M3")
        e = _estado["espera_arco"] if espera is None else espera
        if e:
            print(f"G04 P{_n(e)}")
    else:
        print("M5")


def esperar(segundos):
    print(f"G04 P{_n(segundos)}")


def trayectoria(puntos, z, cerrar=False, retroceso=None):
    """Un cordón completo: aproximación en rápido, arco encendido, recorrido, retroceso, arco apagado y salto en Z."""
    pts = [tuple(p[:2]) for p in puntos]
    if cerrar and pts[0] != pts[-1]:
        pts.append(pts[0])
    rapido(pts[0][0], pts[0][1])
    rapido(z=z)
    arco(True)
    for x, y in pts[1:]:
        soldar(x, y)
    r = _estado["retroceso"] if retroceso is None else retroceso
    if r and len(pts) > 1:
        (ax, ay), (bx, by) = pts[-1], pts[-2]
        d = math.hypot(bx - ax, by - ay) or 1.0
        u = min(1.0, r / d)
        soldar(ax + (bx - ax) * u, ay + (by - ay) * u)
    arco(False)
    rapido(z=z + _estado["z_salto"])


def poligono(cx, cy, radio, lados, giro=0.0):
    """Vértices de un polígono regular (lista cerrada no incluida)."""
    return [(cx + radio * math.cos(giro + 2 * math.pi * i / lados), cy + radio * math.sin(giro + 2 * math.pi * i / lados)) for i in range(lados)]


def circulo(cx, cy, radio, paso=3.0, inicio_ang=0.0):
    n = max(24, int(2 * math.pi * radio / paso))
    return [(cx + radio * math.cos(inicio_ang + 2 * math.pi * i / n), cy + radio * math.sin(inicio_ang + 2 * math.pi * i / n)) for i in range(n + 1)]


def fin(z=None):
    if z is not None:
        rapido(z=z)
    rapido(0, 0)
    print("M30")
    print("%")
