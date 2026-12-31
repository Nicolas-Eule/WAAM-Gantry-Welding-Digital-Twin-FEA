"""Graficas del informe. Las llama figuras.py."""
import csv
from figuras import *
from matplotlib.colors import ListedColormap

def historia():
    f, ax = plt.subplots(1, 2, figsize=(10, 3.1), sharey=True)
    for a, p, n in ((ax[0], 'cilindro_d80', 'Cilindro D80'), (ax[1], 'muro_recto', 'Muro recto')):
        for s, c, e in (('sin', NA, 'Sin limpieza, espera de 45 s'), ('con', AZ, 'Con limpieza, espera hasta 150 °C')):
            d = np.genfromtxt(f'{R}/{p}_ER70S-6_{s}_historia.csv', delimiter=',', names=True); r = res(p, s); k = d['t_s'] <= r['t_fabricacion_min'] * 60 + 120; a.plot(d['t_s'][k] / 60, d['Tcapa_C'][k], color=c, lw=.9, label=e)
        a.axhline(150, color=GR, lw=.8, ls='--'); a.set_title(n); a.set_xlabel('Tiempo [min]')
    ax[0].set_ylabel('T media de la capa en curso [°C]'); ax[0].legend(loc='upper left', fontsize=8.5); ax[0].set_ylim(0, 2600); f.savefig(f'{F}/historia.png'); plt.close(f)

def piezas():
    x = np.arange(8); S, C = [res(p, 'sin') for p in P], [res(p, 'con') for p in P]; f, ax = plt.subplots(2, 2, figsize=(11, 6.2)); g = lambda L, k: np.array([r[k] for r in L]); b = .38
    a = ax[0, 0]; a.bar(x - b / 2, g(S, 'interpase_max'), b * .95, color=NA, label='Sin limpieza'); a.bar(x + b / 2, g(C, 'interpase_max'), b * .95, color=AZ, label='Con limpieza'); a.set_title('Temperatura máxima al iniciar una capa [°C]'); a.legend(fontsize=8.5)
    a = ax[0, 1]; a.bar(x - b / 2, g(S, 't_fabricacion_min'), b * .95, color=NA); a.bar(x + b / 2, g(C, 't_fabricacion_min'), b * .95, color=AZ); a.set_title('Tiempo de fabricación [min]')
    a = ax[1, 0]; F0 = g(S, 'F_lim_kN'); w = g(C, 'F_lim_solo_espera_kN') / F0 * 100 - 100; t = g(C, 'F_lim_kN') / F0 * 100 - 100; a.bar(x, w, .55, color=GR, label='Por esperar a 150 °C'); a.bar(x, t - w, .55, bottom=w, color=AZ, label='Por retirar el óxido'); [a.text(i, v + .3, f'+{v:.0f} %'.replace('.', ','), ha='center', fontsize=8.5, color='#333') for i, v in enumerate(t)]; a.set_title('Aumento de la carga de fluencia en tracción vertical [%]'); a.legend(fontsize=8.5, loc='upper left'); a.set_ylim(0, t.max() * 1.45)
    a = ax[1, 1]; a.bar(x - b / 2, g(S, 'fluencia_efectiva'), b * .95, color=NA); a.bar(x + b / 2, g(C, 'fluencia_efectiva'), b * .95, color=AZ); a.set_title('Fluencia efectiva media [MPa]')
    for a in ax.flat: a.set_xticks(x, [n.replace(' ', '\n', 1) for n in N], fontsize=8); a.grid(axis='x', visible=False)
    f.tight_layout(); f.savefig(f'{F}/piezas.png'); plt.close(f)

def materiales():
    M = ['ER70S-6', 'E71T-11', 'ER316LSi', 'ER5356', 'ERNiCrMo-3']; et = ['ER70S-6\n(ajustado)', 'E71T-11\n(supuesto)', 'ER316LSi\n(supuesto)', 'ER5356\n(supuesto)', 'ERNiCrMo-3\n(nulo)']; col = [AZ, NA, VE, '#7a5ea8', GR]
    S, C = [res('cilindro_d80', 'sin', m) for m in M], [res('cilindro_d80', 'con', m) for m in M]; x = np.arange(5); b = .38; f, ax = plt.subplots(1, 3, figsize=(12.5, 3.5), gridspec_kw={'width_ratios': [1.15, 1, 1]})
    a = ax[0]; a.bar(x - b / 2, [r['fluencia_efectiva'] for r in S], b * .95, color=NA, label='Sin limpieza'); a.bar(x + b / 2, [r['fluencia_efectiva'] for r in C], b * .95, color=AZ, label='Con limpieza'); a.set_title('Fluencia efectiva [MPa]'); a.legend(fontsize=8.5); a.set_ylim(0, 520)
    a = ax[1]; a.bar(x - b / 2, [r['interpase_max'] for r in S], b * .95, color=NA); a.bar(x + b / 2, [r['interpase_max'] for r in C], b * .95, color=AZ); a.set_title('Temperatura máxima entre capas [°C]')
    for a in ax[:2]: a.set_xticks(x, et, fontsize=7.2); a.grid(axis='x', visible=False)
    a = ax[2]; Q = {}; [Q.setdefault(r['material'], []).append((float(r['eficacia']), float(r['fluencia_relativa']))) for r in csv.DictReader(open(f'{R}/micro/eficacia.csv'))]
    for m, c in zip(M, col): v = np.array(Q[m]) * 100; a.plot(v[:, 0], v[:, 1], color=c, lw=1.8, label=m)
    a.axvline(90, color=GR, lw=.8, ls='--'); a.set_title('Fluencia conservada según la eficacia [%]'); a.set_xlabel('Óxido que retira la grata [%]'); a.legend(fontsize=7.8, loc='lower right'); f.tight_layout(); f.savefig(f'{F}/materiales.png'); plt.close(f)

def micro():
    f = plt.figure(figsize=(12, 7)); G = f.add_gridspec(2, 3, width_ratios=[1, 1, 1.05], hspace=.32, wspace=.42); t = tomllib.load(open(f'{R}/micro/micro.toml', 'rb'))
    for j, (s, n) in enumerate((('con', 'Con limpieza'), ('sin', 'Sin limpieza'))):
        b = open(f'{R}/micro/granos_{s}.bin', 'rb').read(); nx, nz = np.frombuffer(b, np.int32, 2); g = np.frombuffer(b, np.int32, nx * nz, 8).reshape(nz, nx); na = np.frombuffer(b, np.int32, 1, 8 + 4 * nx * nz)[0]; an = np.degrees(np.frombuffer(b, np.float32, na, 12 + 4 * nx * nz)); v = np.where(g > 0, an[np.maximum(g, 1) - 1], np.nan)
        a = f.add_subplot(G[0, j]); cm = plt.get_cmap('coolwarm').copy(); cm.set_bad('#111'); im = a.imshow(v, origin='lower', cmap=cm, vmin=-45, vmax=45, extent=[0, nx * 4 / 1000, 0, nz * 4 / 1000], interpolation='nearest'); a.grid(False); a.set_title(n + ': granos'); a.set_xlabel('mm'); a.set_ylabel('mm'); [a.axhline(.6 * k, color='w', lw=.7, ls=':') for k in (1, 2)]; a.text(.02, 1.71, f"continuidad epitaxial {t['automata_' + s]['epitaxia'] * 100:.0f} %", color='#111', fontsize=8.5, bbox=dict(fc='white', ec='none', alpha=.85, pad=2))
    f.colorbar(im, ax=a, shrink=.8, pad=.03).set_label('Eje <100> [°]', labelpad=1)
    a = f.add_subplot(G[0, 2]); D = {}; [D.setdefault(float(r['cobertura']), []).append((float(r['deformacion']) * 100, float(r['esfuerzo_MPa']))) for r in csv.DictReader(open(f'{R}/micro/rve.csv'))]
    for (d, v), c in zip(sorted(D.items()), ['#16324f', AZ, VE, '#c79a2e', NA]): v = np.array(v); a.plot(v[:, 0], v[:, 1], color=c, lw=1.7, label=f'{d * 100:.0f} %'.replace('.', ','))
    a.set_title('Tracción de la interfaz'); a.set_xlabel('Deformación media [%]'); a.set_ylabel('Esfuerzo medio [MPa]'); a.legend(title='Islas sin unión', fontsize=8, title_fontsize=8)
    b = open(f'{R}/micro/rve_campo.bin', 'rb').read(); nx, nz = np.frombuffer(b, np.int32, 2); xs = np.frombuffer(b, np.float32, nx + 1, 8); zs = np.frombuffer(b, np.float32, nz + 1, 8 + 4 * (nx + 1)); v = np.frombuffer(b, np.float32, nx * nz, 8 + 4 * (nx + nz + 2)).reshape(nz, nx)
    a = f.add_subplot(G[1, 0:2]); im = a.pcolormesh(xs, zs, v * 100, cmap='magma', vmin=0, vmax=np.percentile(v * 100, 98.5)); a.set_ylim(-.35, .35); a.grid(False); a.set_title('Deformación plástica entre islas, cobertura de 25 %'); a.set_xlabel('mm'); a.set_ylabel('mm'); f.colorbar(im, ax=a, label='%')
    a = f.add_subplot(G[1, 2]); K = t['rve']; x = [k['cobertura'] * 100 for k in K]; a.plot(x, [k['relativa'] * 100 for k in K], 'o-', color=AZ, lw=1.7, ms=5, label='Volumen representativo'); a.plot([0, 50], [100, 50], '--', color=GR, lw=1.3, label='Ley de sección neta usada'); a.set_title('Resistencia de la interfaz [%]'); a.set_xlabel('Interfaz sin unión [%]'); a.set_ylim(40, 104); a.legend(fontsize=8.5, loc='lower left')
    f.savefig(f'{F}/micro.png'); plt.close(f)

def fatiga():
    d = np.genfromtxt(f'{R}/micro/fatiga.csv', delimiter=',', names=True); f, a = plt.subplots(figsize=(5.4, 3)); a.semilogx(d['lado_um'], d['fatiga_MPa'], color=AZ, lw=2); a.set_title('Límite de fatiga y tamaño del defecto, 165 HV'); a.set_xlabel('Raíz del área del defecto [µm]'); a.set_ylabel('MPa'); a.set_ylim(100, 290)
    for l, t in ((10, 'Partícula\naislada'), (200, 'Isla de\nsilicato'), (1000, 'Escoria\natrapada')): v = np.interp(l, d['lado_um'], d['fatiga_MPa']); a.plot(l, v, 'o', color=NA, ms=6); a.annotate(t, (l, v), xytext=(0, -30), textcoords='offset points', ha='center', fontsize=8)
    f.savefig(f'{F}/fatiga.png'); plt.close(f)

def todas():
    for g in (historia, piezas, materiales, micro, fatiga):
        try: g(); print('grafica', g.__name__)
        except (TypeError, FileNotFoundError) as e: print('faltan datos para', g.__name__, e)
