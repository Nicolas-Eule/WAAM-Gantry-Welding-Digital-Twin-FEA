# Cilindro de doble pared (dos cordones concéntricos por capa) con inicios repartidos por el ángulo áureo.
import math
from waam import *

CAPAS, H, Z0 = 12, 2, 4
RADIO, PASO = 40, 4.5                         # radio exterior y separación entre cordones [mm]
AUREO = math.pi * (3 - math.sqrt(5))

inicio(avance=240, voltaje=18, alambre=4)
for n in range(CAPAS):
    capa(n + 1)
    for r in (RADIO, RADIO - PASO):
        trayectoria(circulo(0, 0, r, inicio_ang=n * AUREO), z=Z0 + n * H)
    if n < CAPAS - 1:
        rapido(z=Z0 + n * H + 40)
        esperar(45)
fin(z=Z0 + CAPAS * H + 30)
