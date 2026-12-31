#!/bin/sh
# Resuelve los casos con CalculiX (ccx en el PATH) y compara.   Uso, desde esta carpeta:  sh correr.sh
set -e
(cd ../julia && julia --project=. exportar_calculix.jl)
cd calculix
for c in elastico muro_4mm muro_2p5mm muro_1p7mm cilindro_4mm; do ccx $c > $c.log; done
python3 ../refinar.py elastico.inp elastico_q.inp C3D20 && ccx elastico_q > elastico_q.log
for c in muro_4mm; do python3 ../refinar.py $c.inp ${c}_q.inp && ccx ${c}_q > ${c}_q.log; done
for c in muro_4mm cilindro_4mm; do python3 ../refinar.py $c.inp ${c}_z2.inp altura && ccx ${c}_z2 > ${c}_z2.log; done
python3 ../refinar.py muro_4mm_z2.inp muro_4mm_z4.inp altura && ccx muro_4mm_z4 > muro_4mm_z4.log
cd .. && julia comparar.jl && python3 figura.py
