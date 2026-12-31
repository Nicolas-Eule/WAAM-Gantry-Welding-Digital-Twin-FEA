# Uso, desde la carpeta analisis:
#   julia -t auto --project=. ejecutar.jl                          todas las piezas, ER70S-6, sin y con limpieza
#   julia -t auto --project=. ejecutar.jl cilindro_d80             una pieza
#   julia -t auto --project=. ejecutar.jl cilindro_d80 ER316LSi    una pieza con otro material de aporte
#   julia -t auto --project=. ejecutar.jl cilindro_d80 todos       los cinco materiales
using WAAMPiezas, TOML
ps = isempty(ARGS) || ARGS[1] == "todas" ? PIEZAS : [ARGS[1]]
ms = length(ARGS) < 2 ? ["ER70S-6"] : ARGS[2] == "todos" ? sort(collect(keys(TOML.parsefile(joinpath(WAAMPiezas.RAIZ, "parametros", "materiales.toml"))))) : [ARGS[2]]
for p in ps, m in ms, l in (false, true); simular(p; limpia=l, mat=m); flush(stdout); end
