"""Escribe README.md a partir de informe.md y de resultados/*.toml, para que ninguna cifra se copie a mano.   Uso: python3 informe.py"""
import re, sys
from figuras import *
signo = lambda v: '0' if abs(v) < .5 else f'{v:+.0f}'
c = lambda v, d=0: f'{v:.{d}f}'.replace('.', ','); G = 'julia/figuras'
S, C = {p: res(p, 'sin') for p in P}, {p: res(p, 'con') for p in P}
falta = [p for p in P if not (S[p] and C[p])]
if falta: sys.exit('faltan resultados de ' + ', '.join(falta))
sube = lambda p, k: C[p][k] / S[p][k] * 100 - 100
total = {p: sube(p, 'F_lim_kN') for p in P}; espera = {p: C[p]['F_lim_solo_espera_kN'] / S[p]['F_lim_kN'] * 100 - 100 for p in P}; oxido = {p: total[p] - espera[p] for p in P}; tiempo = {p: C[p]['t_fabricacion_min'] / S[p]['t_fabricacion_min'] for p in P}
nom = dict(zip(P, N)); V = {}
baja = lambda p: {'muro_recto': 'el muro recto', 'cilindro_d80': 'el cilindro D80', 'torre_hexagonal': 'la torre hexagonal', 'muro_sinusoidal': 'el muro ondulado', 'cilindro_doble_pared': 'el cilindro doble', 'jarron_hexagonal_girado': 'el jarrón girado', 'brida_con_agujero': 'la brida', 'soporte_L': 'el soporte en L'}[p]
V['dF_min'], V['dF_max'] = c(min(total.values())), c(max(total.values())); V['dt_min'], V['dt_max'] = c(min(tiempo.values()), 1), c(max(tiempo.values()), 1)
frac = np.mean([oxido[p] / total[p] for p in P]) * 100; V['parte_oxido'] = f'{c(frac)} %'
b = tomllib.load(open(f'{R}/pruebas.toml', 'rb')); V['err_barra'] = 'menos de 0,01' if b['barra'] < 1e-4 else c(b['barra'] * 100, 2); V['err_cond'] = c(b['conduccion'] * 100, 2)
err = max(r['error_energia'] for r in [*S.values(), *C.values()]); V['err_E'] = f'$10^{{{int(np.ceil(np.log10(err)))}}}$'
t = tomllib.load(open(f'{R}/micro/micro.toml', 'rb')); V['epi'] = c(t['automata_sin']['epitaxia'] * 100); V['gc'], V['gs'] = c(t['automata_con']['ancho_um']), c(t['automata_sin']['ancho_um']); V['rve12'] = c(100 - t['rve'][1]['relativa'] * 100)
fi = {s: res('muro_recto', s, x='_fina') for s in ('sin', 'con')}; ba = {'sin': S['muro_recto'], 'con': C['muro_recto']}
if not all(fi.values()): sys.exit('falta la malla fina del muro')
def dif(k): v = [fi[s][k] / ba[s][k] * 100 - 100 for s in fi]; m = max(v, key=abs); return f'{m:+.1f}'.replace('.', ',')
V['dm_F'], V['dm_a'], V['dm_T'] = dif('F_lim_kN'), dif('alabeo_mm'), dif('interpase_max')

# Comparacion con CalculiX
import csv
def nc(v, d): return 'sin calcular' if v == '' else c(float(v), d)
filas = list(csv.DictReader(open(f'{A}/../comparacion/comparacion.csv'))); f = ['| Caso | Magnitud | Julia | CalculiX, lineal | CalculiX, cuadrático |', '|---|---|---|---|---|']
for r in filas:
    if 'percentil' in r['magnitud']: continue
    d = 4 if 'carga [' in r['magnitud'] else 2 if '[mm]' in r['magnitud'] else 1 if 'elast' in r['caso'] else 0; f.append(f"| {r['caso'].replace('Muro ', 'Muro, ').replace('D80 ', 'D80, ').replace('elastica', 'elástica').replace('2.5', '2,5').replace('1.7', '1,7')} | {r['magnitud']} | {nc(r['julia'], d)} | {nc(r['calculix_lineal'], d)} | {nc(r['calculix_cuadratico'], d)} |")
V['tabla_ccx'] = '\n'.join(f); V['lectura_ccx'] = open(f'{A}/../comparacion/lectura.md', encoding='utf-8').read().strip()
for k, v in (('@TABLA@', V['tabla_ccx']), ('@LECTURA@', V['lectura_ccx'])):       # las mismas cifras en comparacion/README.md
    q = f'{A}/../comparacion/README.md'; t = open(q, encoding='utf-8').read(); t = t.replace(k, v); open(q, 'w', encoding='utf-8').write(t)

# Tabla general
f = ['| Pieza | Tiempo [min] | T máxima entre capas [°C] | Fluencia efectiva [MPa] | $F_{lim}$ sin limpieza [kN] | Solo espera [kN] | Con limpieza [kN] | Aumento [%] |', '|---|---|---|---|---|---|---|---|']
par = lambda p, k, d=0: f'{c(S[p][k], d)} / {c(C[p][k], d)}'
for p in P: f.append(f"| {nom[p]} | {par(p, 't_fabricacion_min')} | {par(p, 'interpase_max')} | {par(p, 'fluencia_efectiva')} | {c(S[p]['F_lim_kN'])} | {c(C[p]['F_lim_solo_espera_kN'])} | **{c(C[p]['F_lim_kN'])}** | {c(total[p])} |")
V['tabla_piezas'] = '\n'.join(f) + '\n\nDonde hay dos valores, el primero es sin limpieza y el segundo con limpieza.'
mx, mn = max(P, key=lambda p: total[p]), min(P, key=lambda p: total[p]); cal = max(P, key=lambda p: S[p]['interpase_max']); al = [C[p]['alabeo_mm'] - S[p]['alabeo_mm'] for p in P]; rs = [C[p]['residual_media'] / S[p]['residual_media'] * 100 - 100 for p in P]
V['lectura_piezas'] = f"""- **La pieza que más se beneficia es {baja(mx)}** ({c(total[mx])} %); la que menos, {baja(mn)} ({c(total[mn])} %). Las piezas de capa corta acumulan más calor: sin control de temperatura, {baja(cal)} llega a {c(S[cal]['interpase_max'])} °C entre capas.
- **Retirar el óxido aporta entre {c(min(oxido.values()))} y {c(max(oxido.values()))} puntos porcentuales**, casi igual en todas las piezas. El aporte de la espera sí depende de la geometría: de {c(min(espera.values()))} a {c(max(espera.values()))} puntos.
- **No hay conclusión sobre el alabeo ni la tensión residual.** Con un elemento por capa no han convergido (sección 6.3), así que no se comparan aquí. Los campos de tensión de las figuras son solo cualitativos."""
D = {'muro_recto': 'Muro de un cordón, 150 mm de largo. Es la geometría de referencia para extraer probetas.', 'cilindro_d80': 'Pared circular de un cordón. No tiene extremos libres, por lo que retiene más tensión circunferencial que el muro.', 'torre_hexagonal': 'Pared hexagonal alta y de perímetro corto. Es el caso típico de acumulación de calor.', 'muro_sinusoidal': 'Muro de curvatura alternada. La ondulación aumenta su rigidez lateral.', 'cilindro_doble_pared': 'Dos paredes concéntricas unidas. La segunda pasada recalienta la primera.', 'jarron_hexagonal_girado': 'Hexágono que gira 1° por milímetro de altura. Cada capa queda desplazada respecto a la anterior.', 'brida_con_agujero': 'Pieza maciza baja, con relleno. Tiene la mayor sección y la capa más larga.', 'soporte_L': 'Dos paredes en ángulo recto, con relleno. Su asimetría favorece el alabeo.'}
f = []
for i, p in enumerate(P, 1):
    s, k = S[p], C[p]
    f.append(f"""### 7.{i} {k['pieza']}

{D[p]} {k['capas']} capas, {k['celdas']} elementos.

| Depósito y limpieza en el gemelo |
|---|
| ![Depósito: {nom[p]}]({G}/deposito_{p}.gif) |

![Temperatura calculada: {nom[p]}]({G}/termica_{p}.gif)

![Campos finales: {nom[p]}]({G}/campos_{p}.png)

| Magnitud | Sin limpieza | Con limpieza |
|---|---|---|
| Enfriamiento $t_{{8/5}}$ medio | {c(s['t85_media'], 1)} s | {c(k['t85_media'], 1)} s |
| Tamaño de grano medio | {c(s['micro_um'], 1)} µm | {c(k['micro_um'], 1)} µm |
| Dureza media | {c(s['dureza_media'])} HV | {c(k['dureza_media'])} HV |
| Óxido atrapado en la interfaz | {c(s['oxido_interfaz'] * 100, 1)} % | {c(k['oxido_interfaz'] * 100, 1)} % |
| Carga lateral al inicio de la fluencia | {c(s['F_adm_lateral_kN'], 1)} kN | {c(k['F_adm_lateral_kN'], 1)} kN |
| Límite de fatiga estimado | {c(s['fatiga'])} MPa | {c(k['fatiga'])} MPa |
""")
V['fichas'] = '\n'.join(f)

# Materiales
M = [('ER70S-6', 'Acero al carbono', 'Ajustada a una medida [1]'), ('E71T-11', 'Acero, tubular autoprotegido', 'Supuesta'), ('ER316LSi', 'Acero inoxidable', 'Supuesta'), ('ER5356', 'Aluminio y magnesio', 'Supuesta'), ('ERNiCrMo-3', 'Níquel (tipo 625)', 'Sin efecto, según ensayos en níquel [2]')]
f = ['| Alambre | Aleación | Óxido por capa, $A_0$ | Origen | Fluencia sin / con [MPa] | Cambio [%] | Tiempo sin / con [min] |', '|---|---|---|---|---|---|---|']; q = {}
A0 = tomllib.load(open(f'{A}/parametros/materiales.toml', 'rb'))
for m, a, o in M:
    s, k = res('cilindro_d80', 'sin', m), res('cilindro_d80', 'con', m)
    if not (s and k): sys.exit('faltan resultados de ' + m)
    q[m] = k['fluencia_efectiva'] / s['fluencia_efectiva'] * 100 - 100; x = A0[m]; a0 = x.get('A0', x.get('oxido', {}).get('A0') if isinstance(x.get('oxido'), dict) else None)
    f.append(f"| {m} | {a} | {c(a0, 3).rstrip('0').rstrip(',')} | {o} | {c(s['fluencia_efectiva'])} / {c(k['fluencia_efectiva'])} | {signo(q[m])} | {c(s['t_fabricacion_min'])} / {c(k['t_fabricacion_min'])} |")
V['tabla_materiales'] = '\n'.join(f)
V['lectura_materiales'] = f"El alambre tubular sin gas es el que más depende de la limpieza ({q['E71T-11']:+.0f} % de fluencia efectiva), seguido por ER70S-6 ({q['ER70S-6']:+.0f} %). En ERNiCrMo-3 el cambio es de {signo(q['ERNiCrMo-3'])} %, por construcción: su óxido se tomó sin efecto. Los valores supuestos ordenan los materiales por sensibilidad, pero **no deben citarse como datos medidos**."
V['conclusiones'] = f"""1. En ER70S-6, limpiar cada capa a 150 °C aumentó la carga de fluencia calculada entre {V['dF_min']} y {V['dF_max']} % en las ocho piezas, a cambio de {V['dt_min']} a {V['dt_max']} veces el tiempo de fabricación.
2. Cerca de {c(frac)} % de ese aumento proviene de retirar el óxido. El resto se obtiene solo con esperar, y es mayor en las piezas de capa corta.
3. El modelo no permite concluir si la limpieza cambia el alabeo o la tensión residual. Con un elemento por capa, ambos dependen de la malla: Julia y CalculiX coinciden en esa limitación.
4. A escala de grano, el óxido interrumpe el crecimiento epitaxial y concentra la deformación. Por eso la fatiga es más sensible que la resistencia estática.
5. La decisión depende del alambre: obligatoria en tubular autoprotegido, conveniente en ER70S-6 y no justificada por resistencia estática en aleaciones de níquel.
6. El gemelo ejecuta, simula y exporta la misma trayectoria que se analiza, y se conecta con un PLC, un PAC o una Raspberry Pi por cuatro protocolos."""
s = open(f'{A}/informe.md', encoding='utf-8').read(); falt = set(re.findall(r'\{\{(\w+)\}\}', s)) - set(V)
if falt: sys.exit(f'sin valor: {falt}')
for k, v in V.items(): s = s.replace('{{' + k + '}}', v)
# Formulas con la sintaxis de GitHub que Markdown no altera
tz = re.split(r'(```.*?```|`[^`\n]*`)', s, flags=re.S)
for i in range(0, len(tz), 2): tz[i] = re.sub(r'\$\$\s*(.*?)\s*\$\$', r'```math\n\1\n```', tz[i], flags=re.S)
s = ''.join(tz); tz = re.split(r'(```.*?```|`[^`\n]*`)', s, flags=re.S)
for i in range(0, len(tz), 2): tz[i] = re.sub(r'\$([^$\n]+)\$', r'$`\1`$', tz[i])
s = ''.join(tz)
for r in re.findall(r'\]\((?!http|#|\.\./)([^)#]+)', s):
    if not os.path.exists(f'{A}/../{r}'): print('enlace roto:', r)
open(f'{A}/../README.md', 'w', encoding='utf-8').write(s); print('README.md', len(s) // 1000, 'kB'); print(V['tabla_piezas']); print(V['lectura_piezas']); print(V['tabla_materiales']); print({k: V[k] for k in ('dF_min', 'dF_max', 'parte_oxido', 'dm_F', 'dm_a', 'dm_T', 'err_E')})
