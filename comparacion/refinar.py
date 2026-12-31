"""Refina un modelo de CalculiX hecho con C3D8. Los nodos nuevos llevan la temperatura media de sus extremos.
Uso: python3 refinar.py entrada.inp salida.inp [C3D20R | C3D20 | altura]
  C3D20R, C3D20: elementos cuadraticos con la misma malla.    altura: divide cada elemento en dos en Z (se puede repetir)."""
import sys
ent, sal, tipo = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else 'C3D20R')
AR = [(0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)]
Z = tipo == 'altura'; AR = AR[8:] if Z else AR; SUP = 0
if Z:                                                  # el elemento superior lleva el numero siguiente libre: CalculiX reserva memoria segun el mayor
    on = False
    for l in open(ent):
        if l[0] == '*': on = l.startswith('*ELEMENT,')
        elif on: SUP = max(SUP, int(l.split(',')[0]))
X, med, ele, resto, modo = {}, {}, [], [], None
for l in open(ent):
    l = l.rstrip('\n')
    if l.startswith('*') and not l.startswith('**'): modo = 'N' if l.startswith(('*NODE, NSET=TODOS', '*NODE, NSET=COPIAS')) and not ele else 'E' if l.startswith('*ELEMENT,') else None
    if modo == 'N' and l[0] != '*': p = l.split(','); X[int(p[0])] = [float(v) for v in p[1:]]
    elif modo == 'E':
        if l[0] == '*': ele.append(l if Z else l.replace('C3D8,', tipo + ',')); continue
        if not med: N0 = max(200000, max(X)) + 1
        v = [int(q) for q in l.split(',')]; m = []
        for a, b in AR:
            s = tuple(sorted((v[1 + a], v[1 + b])))
            if s not in med: med[s] = N0 + len(med); X[med[s]] = [(p + q) / 2 for p, q in zip(X[s[0]], X[s[1]])]
            m.append(med[s])
        if Z: ele += [', '.join(map(str, v[:5] + m)), ', '.join(map(str, [v[0] + SUP] + m + v[5:]))]; continue
        w = v + m; ele += [', '.join(map(str, w[:15])) + ',', ', '.join(map(str, w[15:]))]
    elif modo != 'N': resto.append(l)
o = open(sal, 'w'); CP = 100000; fila = lambda i: f'{i}, ' + ', '.join(f'{c:.9g}' for c in X[i]) + '\n'
propio = {k for (i, j), k in med.items() if i > CP and j > CP}; copia = lambda i: CP < i < 2 * CP or i in propio     # nodos medios de la cara inferior de una capa
o.write('*NODE, NSET=TODOS\n' + ''.join(fila(i) for i in X if not copia(i)) + ('*NODE, NSET=COPIAS\n' + ''.join(fila(i) for i in X if copia(i)) if any(map(copia, X)) else '') + '\n'.join(ele) + '\n')
def cierra(b, T, F):
    if b == 'T':
        for (i, j), k in med.items():
            if i in T and j in T: o.write(f'{k}, {(T[i] + T[j]) / 2:.6g}\n')
    if b == 'B':                                    # nodo medio fijo si sus dos extremos lo estan
        for (i, j), k in med.items():
            if i in F and F[i] == F.get(j): o.write(f'{k}, {F[i][0]}, {F[i][1]}\n')
eq = [(k, med[i - CP, j - CP]) for (i, j), k in med.items() if k in propio and (i - CP, j - CP) in med]; sust = set(); on = ini = False
for l in resto:                                        # nodos del sustrato: empiezan a 20 C
    if l.startswith('*'): on, ini = l == '*NSET, NSET=BASE0', l.startswith('*INITIAL')
    elif on: sust |= {int(v) for v in l.split(',') if v.strip()}
    elif ini and l[0].isdigit(): sust.add(int(l.split(',')[0]))        # los que agrego un refinamiento anterior
b, T, F = None, {}, {}
for l in resto:
    if l.startswith('*') and not l.startswith('**'):
        cierra(b, T, F); b = 'T' if l == '*TEMPERATURE' else 'B' if l.startswith('*BOUNDARY') else None; T, F = {}, {}
    elif b == 'T': p = l.split(','); T[int(p[0])] = float(p[1])
    elif b == 'B': p = l.split(','); F[int(p[0])] = (int(p[1]), int(p[2]))
    o.write(l + '\n')
    if l == 'BASE0, 20.': o.write(''.join(f'{k}, 20.\n' for (i, j), k in med.items() if i in sust and j in sust))
    if l == '*EQUATION': o.write(''.join(f'2\n{a}, {d}, 1., {c}, {d}, -1.\n' for a, c in eq for d in (1, 2, 3)))
o.close(); print(sal, len(X), 'nodos')
