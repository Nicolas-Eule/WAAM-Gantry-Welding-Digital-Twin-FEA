# Julia: análisis de las piezas de ejemplo

Modelo termomecánico y metalúrgico en Julia, con mallas de Gmsh. El método y los resultados están en el [informe principal](../README.md).

## Uso

Necesita Julia 1.10 o posterior, Gmsh 4.11 o posterior con el comando `gmsh` en el PATH y, para las figuras, Python con numpy, matplotlib, pyvista y Pillow.

```
julia --project=. -e "using Pkg; Pkg.instantiate()"
julia --project=. pruebas.jl                                  # verificación, un minuto
julia -t auto --project=. ejecutar.jl muro_recto              # la pieza más rápida, sin y con limpieza
gmsh resultados/muro_recto_ER70S-6_con_campos.msh             # ver temperatura, dureza y esfuerzos
```

Piezas: `muro_recto`, `cilindro_d80`, `torre_hexagonal`, `muro_sinusoidal`, `cilindro_doble_pared`, `jarron_hexagonal_girado`, `brida_con_agujero` y `soporte_L`.

Materiales: `ER70S-6`, `E71T-11`, `ER316LSi`, `ER5356` y `ERNiCrMo-3`.

## Archivos

| Ruta | Contenido |
|---|---|
| `parametros/analisis.toml` | Proceso, fronteras, limpieza y malla |
| `parametros/materiales.toml` | Propiedades según la temperatura y su respaldo |
| `trayectorias/` | Recorrido con tiempos de cada pieza, exportado por la aplicación |
| `src/` | Térmico, mecánico, metalurgia y prueba de carga |
| `microestructura.jl` | Autómata celular, volumen representativo y fatiga |
| `resultados/` | Un `.toml` por caso y su historia térmica en `.csv` |
| `figuras.py`, `depositos.py`, `informe.py` | Figuras, animaciones y README, a partir de los resultados |

El README principal no se edita a mano: se cambia `informe.md` y se ejecuta `python3 informe.py`.

## Límites

El modelo no está validado con ensayos propios. Los parámetros son de demostración y no constituyen un procedimiento de soldadura.
