"""Escribe index.html a partir de plantilla.html y de los resultados.   Uso: python3 construir.py"""
import csv, json, os, sys
A = os.path.dirname(os.path.abspath(__file__)); C = f'{A}/../comparacion'
al = list(csv.DictReader(open(f'{C}/altura.csv'))); R = list(csv.DictReader(open(f'{C}/comparacion.csv'))); g = lambda c, m: next(r for r in R if r['caso'].startswith(c) and m in r['magnitud']); m4 = g('Muro malla de 4', 'Alabeo')
ALT = [['Julia, 1 por capa', float(m4['julia']), 'ink']] + [[f"CalculiX, {r['elementos_por_capa']} por capa", float(r['alabeo_mm']), 'arc'] for r in al if r['caso'] == 'muro_4mm'] + [['CalculiX, cuadrático', float(m4['calculix_cuadratico']), 'arc']]
CCX = [[t, u, float(g(c, k)['julia']), float(g(c, k)['calculix_lineal']), d] for c, k, t, u, d in (('Muro carga', 'Desplaz', 'Muro, carga lateral elástica', 'Desplazamiento [mm]', 4), ('Muro malla de 4', 'Alabeo', 'Muro, 4 mm', 'Alabeo [mm]', 2), ('Muro malla de 2.5', 'Alabeo', 'Muro, 2,5 mm', 'Alabeo [mm]', 2), ('Muro malla de 1.7', 'Alabeo', 'Muro, 1,7 mm', 'Alabeo [mm]', 2), ('Cilindro', 'Alabeo', 'Cilindro D80', 'Alabeo [mm]', 2), ('Cilindro', 'medio', 'Cilindro D80', 'Tensión media [MPa]', 0))]
s = open(f'{A}/plantilla.html', encoding='utf-8').read(); j = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
for k, v in (('/*P*/', json.load(open(f'{A}/piezas.json'))), ('/*ALT*/', ALT), ('/*CCX*/', CCX)): s = s.replace(k, j(v))
open(f'{A}/index.html', 'w', encoding='utf-8').write(s)
