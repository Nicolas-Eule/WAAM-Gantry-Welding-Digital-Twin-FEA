# Torre hexagonal de 20 capas con inicio rotado en cada capa y 45 s de enfriamiento entre capas.
from waam import *

CAPAS, H, Z0 = 20, 2, 4        # número de capas, altura de capa y Z de la primera capa [mm]
R = 35                             # radio del hexágono [mm]

inicio(avance=240, voltaje=18, alambre=4)
for n in range(CAPAS):
    capa(n + 1)
    vertices = poligono(0, 0, R, 6, giro=0)
    k = n % 6                                  # el cordón empieza en un vértice distinto en cada capa
    trayectoria(vertices[k:] + vertices[:k], z=Z0 + n * H, cerrar=True)
    if n < CAPAS - 1:
        rapido(z=Z0 + n * H + 40)
        esperar(45)
fin(z=Z0 + CAPAS * H + 30)
