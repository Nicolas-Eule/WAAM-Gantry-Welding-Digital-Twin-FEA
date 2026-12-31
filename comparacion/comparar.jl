# Compara los resultados de CalculiX con los de Julia. No necesita instalar paquetes.
# Uso:  julia comparar.jl [carpeta con los .dat]      (por defecto, calculix/)
# <caso>.dat es el modelo con elementos lineales C3D8; <caso>_q.dat, con cuadraticos (refinar.py).
using LinearAlgebra, Printf, Statistics
const D = joinpath(@__DIR__, "calculix"); const SAL = isempty(ARGS) ? D : ARGS[1]
ref(f) = (L = Iterators.drop(eachline(joinpath(D, "referencia", f)), 1); reduce(vcat, [permutedims(parse.(Float64, split(l, ","))) for l in L]))
"Ultimo bloque de desplazamientos y de esfuerzos (promedio de los puntos de integracion) de un .dat."
function leer(f, nn, ne)
    U = zeros(nn, 3); S = zeros(ne, 6); m = zeros(Int, ne); que = 0
    for l in eachline(f)
        if occursin("displacements", l); que = 1; elseif occursin("stresses", l); que = 2; S .= 0; m .= 0
        elseif que > 0 && !isempty(strip(l))
            p = split(l); i = parse(Int, p[1]); if que == 1; i <= nn && (U[i, :] = parse.(Float64, p[2:4])); elseif i <= ne; S[i, :] .+= parse.(Float64, p[3:8]); m[i] += 1; end
        end
    end
    all(>(0), m) || error("$f esta incompleto"); return U, S ./ m
end
vm(s) = [sqrt(0.5 * ((r[1] - r[2])^2 + (r[2] - r[3])^2 + (r[3] - r[1])^2) + 3 * (r[4]^2 + r[5]^2 + r[6]^2)) for r in eachrow(s)]
function alabeo(nod, w); b = nod[:, 5] .== 1; A = hcat(ones(count(b)), nod[b, 2:3]); r = w[b] - A * (A \ w[b]); return maximum(r) - minimum(r); end
filas = Tuple{String,String,Float64,Float64,Float64}[]
function medir(n, f, nod, w, k, p); U, S = leer(f, size(nod, 1), length(p)); v = vm(S[p, :]); return (n == "elastico" ? dot(w, U[:, k]) : alabeo(nod, U[:, 3])), mean(v), quantile(v, 0.95); end
for (n, t) in (("elastico", "Muro, carga lateral elastica"), ("muro_4mm", "Muro, malla de 4 mm"), ("muro_2p5mm", "Muro, malla de 2.5 mm"), ("muro_1p7mm", "Muro, malla de 1.7 mm"), ("cilindro_4mm", "Cilindro D80, malla de 4 mm"))
    f = joinpath(SAL, n * ".dat"); isfile(f) || (println("Falta $n.dat"); continue)
    nod = ref(n * "_nodos.csv"); U = ref(n * "_u.csv")[:, 2:4]; S = ref(n * "_s.csv"); p = S[:, 2] .> 0; w = nod[:, 6] ./ max(sum(nod[:, 6]), 1e-30); k = argmax(abs.(vec(w' * U))); v = vm(S[p, 3:8])
    j = ((n == "elastico" ? dot(w, U[:, k]) : alabeo(nod, U[:, 3])), mean(v), quantile(v, 0.95)); a = medir(n, f, nod, w, k, p); g = joinpath(SAL, n * "_q.dat"); b = isfile(g) && filesize(g) > 0 ? medir(n, g, nod, w, k, p) : (NaN, NaN, NaN)
    for (q, m) in enumerate((n == "elastico" ? "Desplazamiento de la carga [mm]" : "Alabeo [mm]", "von Mises medio de la pieza [MPa]", "von Mises percentil 95 [MPa]")); push!(filas, (t, m, j[q], a[q], b[q])); end
end
@printf("%-32s %-36s %10s %10s %10s\n", "Caso", "Magnitud", "Julia", "C3D8", "C3D20R")
r6(x) = isnan(x) ? "" : string(round(x, sigdigits=6))
open(joinpath(@__DIR__, "comparacion.csv"), "w") do io
    println(io, "caso,magnitud,julia,calculix_lineal,calculix_cuadratico")
    for (t, m, a, b, c) in filas; @printf("%-32s %-36s %10.4g %10.4g %10.4g\n", t, m, a, b, c); println(io, join((replace(t, "," => ""), m, r6(a), r6(b), r6(c)), ",")); end
end
# Alabeo con la capa dividida en altura: <caso>_z2.dat y <caso>_z4.dat, hechos con "refinar.py ... altura"
println("\nAlabeo segun los elementos en la altura de cada capa [mm]")
open(joinpath(@__DIR__, "altura.csv"), "w") do io
    println(io, "caso,elementos_por_capa,alabeo_mm")
    for n in ("muro_4mm", "cilindro_4mm"), (e, x) in ((1, ""), (2, "_z2"), (4, "_z4"))
        f = joinpath(SAL, n * x * ".dat"); isfile(f) && filesize(f) > 0 || continue; nod = ref(n * "_nodos.csv"); a = alabeo(nod, leer(f, size(nod, 1), countlines(joinpath(D, "referencia", n * "_s.csv")) - 1)[1][:, 3])
        @printf("%-14s %d   %.3f\n", n, e, a); println(io, "$n,$e,", round(a, digits=4))
    end
end
