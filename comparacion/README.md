# Comparación: Julia y CalculiX

Contraste de la mecánica del modelo en Julia con [CalculiX](https://www.calculix.de/) 2.21, un programa de elementos finitos de código abierto con licencia GPL. Los archivos de entrada se generan desde Julia, con la misma malla, las mismas propiedades y las mismas temperaturas.

## Resultados

| Caso | Magnitud | Julia | CalculiX, lineal | CalculiX, cuadrático |
|---|---|---|---|---|
| Muro, carga lateral elástica | Desplazamiento de la carga [mm] | 0,0101 | 0,0085 | 0,0098 |
| Muro, carga lateral elástica | von Mises medio de la pieza [MPa] | 6,9 | 5,9 | 6,3 |
| Muro, malla de 4 mm | Alabeo [mm] | 0,52 | 0,77 | 0,08 |
| Muro, malla de 4 mm | von Mises medio de la pieza [MPa] | 98 | 114 | 83 |
| Muro, malla de 2,5 mm | Alabeo [mm] | 0,71 | 0,90 | sin calcular |
| Muro, malla de 2,5 mm | von Mises medio de la pieza [MPa] | 96 | 124 | sin calcular |
| Muro, malla de 1,7 mm | Alabeo [mm] | 0,83 | 0,95 | sin calcular |
| Muro, malla de 1,7 mm | von Mises medio de la pieza [MPa] | 233 | 179 | sin calcular |
| Cilindro D80, malla de 4 mm | Alabeo [mm] | 0,31 | 0,42 | sin calcular |
| Cilindro D80, malla de 4 mm | von Mises medio de la pieza [MPa] | 178 | 196 | sin calcular |

El elemento lineal es C3D8 y el cuadrático, C3D20 en la prueba elástica y C3D20R en las demás. Los valores completos están en `comparacion.csv`.

![Alabeo según la malla y el programa](alabeo.png)

- **Los dos programas calculan lo mismo, pero con elementos distintos.** En la carga elástica, el elemento cuadrático sirve de referencia: Julia queda a 3,5 % y el lineal de CalculiX, a 12,6 %.
- **El alabeo no es confiable en ninguno de los dos.** Con un elemento por capa, CalculiX da entre 15 y 48 % más que Julia. La diferencia baja al refinar a lo largo del cordón, pero ambos valores siguen subiendo.
- **La altura de la capa es lo que más pesa.** Al dividirla en dos y en cuatro, el alabeo del muro pasa de 0,77 a 0,20 y 0,28 mm; con elementos cuadráticos es 0,08 mm. En el cilindro pasa de 0,42 a 0,06 mm con dos. Todavía no converge.
- **Causa probable.** Cada capa nueva se contrae cerca de 1,2 % y deforma plásticamente la anterior. Un solo elemento lineal no representa ese gradiente.
- **La carga de fluencia no usa esta solución mecánica.** Depende de la temperatura y de la metalurgia, que no se compararon con CalculiX.

## Verificaciones anteriores

Un código independiente en Python, con la misma formulación que Julia, reprodujo el alabeo del muro (4 y 2,5 mm) y del cilindro con diferencias menores de 2 %. Eso descarta un error de programación en Julia, no la limitación de la malla.

## Cómo repetirla

Necesita Julia, Gmsh, Python 3 y CalculiX con el comando `ccx` en el PATH. En Linux:

```
sh correr.sh
```

Tarda cerca de dos horas. `comparar.jl` se puede ejecutar solo si ya existen los resultados en `calculix/`.

| Archivo | Función |
|---|---|
| `../julia/exportar_calculix.jl` | Escribe los modelos y los valores de referencia |
| `refinar.py` | Convierte la malla a elementos cuadráticos o divide cada capa en altura |
| `comparar.jl` | Lee ambos resultados y escribe `comparacion.csv` y `altura.csv` |

## Detalles del modelo en CalculiX

- Cada capa tiene nodos propios en su cara inferior, unidos por ecuaciones a la capa previa. Así nace entera a la temperatura de recocido, sin esfuerzo, y luego se enfría.
- Usa grandes desplazamientos; Julia, pequeños. En el muro, ese cambio modificó el alabeo cerca de 2 %.
- No restablece la historia plástica cuando el metal supera la temperatura de recocido. Julia sí.
- La carga elástica no incluye temperatura ni plasticidad.
