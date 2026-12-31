"""Figura del alabeo segun la malla y el programa.   Uso: python3 figura.py"""
import csv, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
R = [r for r in csv.DictReader(open('comparacion.csv')) if 'Alabeo' in r['magnitud']]; H = list(csv.DictReader(open('altura.csv')))
fig, ax = plt.subplots(1, 2, figsize=(11, 3.9)); plt.rcParams['axes.unicode_minus'] = False; J, K, N = '#285f9e', '#c65d28', '#8a9199'
m = [r for r in R if r['caso'].startswith('Muro')]; x = [4, 2.5, 1.7]
for k, c, t, dy in (('calculix_lineal', K, 'CalculiX, C3D8', 9), ('julia', J, 'Julia', -16)):
    y = [float(r[k]) for r in m]; ax[0].plot(range(3), y, 'o-', color=c, lw=2, ms=8)
    for i, v in enumerate(y): ax[0].annotate(f'{v:.2f}'.replace('.', ','), (i, v), (0, dy), textcoords='offset points', ha='center', color='#333')
    ax[0].annotate(t, (2, y[2]), (14, -4), textcoords='offset points', color='#333', weight='bold')
ax[0].set_xticks(range(3), ['4 mm', '2,5 mm', '1,7 mm']); ax[0].set_xlim(-.3, 3); ax[0].set_ylim(0, 1.1); ax[0].set_title('Muro: refinar a lo largo, un elemento por capa', loc='left', weight='bold', fontsize=11)
B = [('Muro\n1 por capa', float(H[0]['alabeo_mm'])), ('Muro\n2 por capa', float(H[1]['alabeo_mm'])), ('Muro\n4 por capa', float(H[2]['alabeo_mm'])), ('Muro\ncuadrático', float(m[0]['calculix_cuadratico'])), ('Cilindro\n1 por capa', float(H[3]['alabeo_mm'])), ('Cilindro\n2 por capa', float(H[4]['alabeo_mm']))]
b = ax[1].bar(range(6), [v for _, v in B], .62, color=[K] * 4 + [N] * 2); ax[1].bar_label(b, [f'{v:.2f}'.replace('.', ',') for _, v in B], padding=3, color='#333'); ax[1].set_xticks(range(6), [t for t, _ in B], fontsize=9); ax[1].set_ylim(0, 1.1); ax[1].set_title('CalculiX, 4 mm: refinar en altura', loc='left', weight='bold', fontsize=11)
for a in ax: a.spines[['top', 'right']].set_visible(False); a.grid(axis='y', alpha=.3); a.set_axisbelow(True); a.set_ylabel('Alabeo [mm]'); a.yaxis.set_major_formatter(lambda v, _: f'{v:.1f}'.replace('.', ','))
fig.tight_layout(); fig.savefig('alabeo.png', dpi=140)
