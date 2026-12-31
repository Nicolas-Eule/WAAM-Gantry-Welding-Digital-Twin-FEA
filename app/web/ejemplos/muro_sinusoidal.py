# Muro ondulado de 160 mm: el sentido del cordón se alterna en cada capa (zigzag).
import math
from waam import *

CAPAS, H, Z0 = 15, 2, 4
LARGO, AMPLITUD, ONDAS = 160, 10, 2
N = 80                                        # puntos por cordón

puntos = [(-LARGO / 2 + LARGO * i / N, AMPLITUD * math.sin(2 * math.pi * ONDAS * i / N)) for i in range(N + 1)]
inicio(avance=240, voltaje=18, alambre=4)
for n in range(CAPAS):
    capa(n + 1)
    trayectoria(puntos if n % 2 == 0 else puntos[::-1], z=Z0 + n * H)
    if n < CAPAS - 1:
        rapido(z=Z0 + n * H + 40)
        esperar(45)
fin(z=Z0 + CAPAS * H + 30)
