# Escala microestructural del efecto de limpiar.   Uso: julia --project=. microestructura.jl
#   1. Automata celular: solidificacion de tres capas con islas de oxido en las interfaces.
#   2. Volumen representativo elastoplastico: curva esfuerzo-deformacion de una interfaz con islas sin union.
#   3. Acumulacion de oxido, fluencia y fatiga segun la eficacia de la limpieza, para los cinco materiales.
using WAAMPiezas, Ferrite, Printf, Random, Statistics, TOML
const W = WAAMPiezas; const SAL = mkpath(joinpath(W.RAIZ, "resultados", "micro"))

"""
Solidificacion direccional en una seccion de ancho L y tres capas (um). Cada celda liquida del frente toma la orientacion de una
vecina solida con probabilidad creciente con cos(theta), donde theta es el angulo entre su direccion facil <100> y el flujo de calor.
Las islas de oxido son inertes: detienen el crecimiento epitaxial y sobre ellas nacen granos nuevos.
"""
function automata(d; L=1600, capa=600, refusion=150, dx=4, semilla=3, isla=200, inicio=60)
    r = MersenneTwister(semilla); nx = L ÷ dx; nk = capa ÷ dx; nz = 3nk; G = zeros(Int32, nx, nz); ang = Float64[]
    nuevo() = (push!(ang, (rand(r) - 0.5) * pi / 2); Int32(length(ang)))
    base = [zero(Int32) for _ in 1:nx]; i = 1; while i <= nx; g = nuevo(); w = max(3, round(Int, inicio / dx * (0.5 + rand(r)))); base[i:min(nx, i + w - 1)] .= g; i += w; end
    ni = round(Int, d * L / isla); paso = nx / max(ni, 1); granos = Int[]; cortados = Float64[]
    for k in 1:3
        z0 = (k - 1) * nk + 1 - (k > 1 ? refusion ÷ dx : 0); z1 = k * nk; k > 1 && (G[:, z0:end] .= 0)
        if k > 1 && ni > 0                                        # islas que el bano no refundio, sobre la cara de la capa anterior
            for q in 1:ni; c = round(Int, (q - 0.5) * paso + (rand(r) - 0.5) * 0.4paso); h = max(1, round(Int, isla / dx / 12)); for a in -(isla ÷ dx ÷ 2):(isla ÷ dx ÷ 2), b in 0:h-1; x = mod1(c + a, nx); (a / (isla / dx / 2))^2 + (b / h)^2 <= 1 && (G[x, z0+b] = -1); end; end
        end
        for z in z0:z1
            abajo(x) = z == 1 ? base[x] : G[x, z-1]; fila = zeros(Int32, nx)
            for x in 1:nx
                G[x, z] == -1 && continue; o = [abajo(mod1(x + s, nx)) for s in (-1, 0, 1)]; p = [q > 0 ? exp(-9.0 * (1 - cos(ang[q]))) * (s == 0 ? 1.0 : 0.34 + 0.6 * max(0, -s * sin(ang[q]))) : 0.0 for (s, q) in zip((-1, 0, 1), o)]
                # sobre oxido no hay epitaxia: nucleacion heterogenea
                if o[2] == -1 && rand(r) < 0.10 || sum(p) == 0; fila[x] = sum(p) == 0 && x > 1 && fila[x-1] > 0 && rand(r) < 0.85 ? fila[x-1] : nuevo(); else; u = rand(r) * sum(p); fila[x] = u < p[1] ? o[1] : u < p[1] + p[2] ? o[2] : o[3]; end
            end
            for x in 1:nx; G[x, z] == 0 && (G[x, z] = fila[x]); end
        end
        n = count(G[x, z1] != G[mod1(x + 1, nx), z1] for x in 1:nx); push!(granos, n)
        k > 1 && (za = z0 - 1; zb = z0 + 150 ÷ dx; prev = Set(G[:, za]); push!(cortados, count(G[x, zb] in prev for x in 1:nx) / nx))
    end
    return (; G, ang, ancho=[L / max(n, 1) for n in granos], epitaxia=mean(cortados), dx)
end

"Rejilla de hexaedros de un elemento de espesor: ancho L, alto H [mm], con una interfaz a media altura cubierta en fraccion d por islas sin union."
function rve(d; L=1.6, H=2.0, isla=0.2, esp=0.017, mat="ER70S-6", ef=0.008, pasos=10)
    _, m0 = leer(mat); m = W.Material(m0.clave, m0.H, m0.T0, m0.k, m0.E20, m0.nu, m0.sy20, m0.su20, 0.005, m0.Trec, m0.Tt, m0.kE, m0.kS, m0.alfa, m0.Q, m0.d)
    nx = 64; zc = sort(unique([-reverse(esp / 2 .+ (H / 2 - esp / 2) .* range(0, 1; length=15) .^ 1.6); esp / 2 .+ (H / 2 - esp / 2) .* range(0, 1; length=15) .^ 1.6])); xs = range(0, L; length=nx + 1); hx = L / nx
    nod(i, j, k) = (k - 1) * (nx + 1) * 2 + (j - 1) * (nx + 1) + i; X = [Node(Vec{3}((xs[i], (j - 1) * hx, zc[k]))) for k in eachindex(zc) for j in 1:2 for i in 1:nx+1]
    C = [Hexahedron((nod(i, 1, k), nod(i + 1, 1, k), nod(i + 1, 2, k), nod(i, 2, k), nod(i, 1, k + 1), nod(i + 1, 1, k + 1), nod(i + 1, 2, k + 1), nod(i, 2, k + 1))) for k in 1:length(zc)-1 for i in 1:nx]
    malla = W.Malla(Grid(C, X), ones(Int, length(C))); me = W.Mecanico(malla, m); me.nacido .= true; kc = searchsortedfirst(zc, -esp / 2 - 1e-9); ni = round(Int, d * L / isla)
    malas = Int[]; for i in 1:nx; x = (i - 0.5) * hx; any(abs(x - (q - 0.5) * L / ni) < isla / 2 for q in 1:ni) && push!(malas, (kc - 1) * nx + i); end; me.fE[malas] .= 1e-3; me.fs[malas] .= 1e-3
    u = zeros(ndofs(me.dh)); f(sel, c) = [me.nodo_dof[c, n] for n in eachindex(X) if sel(X[n].x)]; abajo = f(x -> x[3] < zc[1] + 1e-9, 3); arriba = f(x -> x[3] > zc[end] - 1e-9, 3)
    fijos = unique([abajo; arriba; f(x -> x[1] < 1e-9, 1); f(x -> true, 2)]); T = fill(20.0, length(X)); act = trues(length(C)); curva = [(0.0, 0.0)]; pico = 0.0; Kt = 0.0; g = malla.grid
    for s in 1:pasos
        for n in eachindex(X); u[me.nodo_dof[3, n]] += ef / pasos * (X[n].x[3] - zc[1]); end                 # prediccion lineal: el borde no recibe la carga de golpe
        it, _ = W.equilibrio!(me, u, T, act, fijos; tol=2e-3, maxit=60); it < 60 || error("El volumen representativo no converge"); W.aceptar!(me, act); V = 0.0; S = 0.0; mx = 0.0
        for c in eachindex(C); W.reinit!(me.cv, getcoordinates(g, c)); for q in 1:8; dV = getdetJdV(me.cv, q); V += dV; S += me.sig[q, c][3, 3] * dV; mx = max(mx, me.sig[q, c][3, 3]); end; end
        push!(curva, (ef * s / pasos, S / V)); s == 1 && (Kt = mx / (S / V))
    end
    return (; curva, Kt, dreal=length(malas) / nx, peeq=[sum(me.al[:, c]) / 8 for c in eachindex(C)], nx, zc, xs)
end

# 1. automata
res = Dict{String,Any}(); P = TOML.parsefile(joinpath(W.RAIZ, "parametros", "analisis.toml"))["limpieza"]
for (n, d) in (("con", 0.0), ("sin", 0.25))
    as = [automata(d; semilla=s) for s in 1:8]; a = as[1]; open(joinpath(SAL, "granos_$n.bin"), "w") do io; write(io, Int32[size(a.G)...], a.G, Int32(length(a.ang)), Float32.(a.ang)); end
    res["automata_$n"] = Dict("epitaxia" => mean(x.epitaxia for x in as), "epitaxia_desv" => std([x.epitaxia for x in as]), "ancho_um" => mean(x.ancho[3] for x in as), "ancho_desv" => std([x.ancho[3] for x in as]), "cobertura" => d)
    @printf("automata %s limpieza: continuidad epitaxial %.2f, ancho de grano %.0f um\n", n, res["automata_$n"]["epitaxia"], res["automata_$n"]["ancho_um"]); flush(stdout)
end
# 2. volumen representativo
open(joinpath(SAL, "rve.csv"), "w") do io
    println(io, "cobertura,deformacion,esfuerzo_MPa"); global K = []
    for d in (0.0, 0.125, 0.25, 0.375, 0.5)
        r = rve(d); for (e, s) in r.curva; @printf(io, "%.4f,%.5f,%.2f\n", r.dreal, e, s); end; push!(K, (r.dreal, r.Kt, r.curva[end][2]))
        d == 0.25 && open(joinpath(SAL, "rve_campo.bin"), "w") do o; write(o, Int32[r.nx, length(r.zc) - 1], Float32.(collect(r.xs)), Float32.(r.zc), Float32.(r.peeq)); end
        @printf("RVE cobertura %.3f: Kt %.2f, resistencia relativa %.3f (seccion neta %.3f)\n", r.dreal, r.Kt, r.curva[end][2] / K[1][3], 1 - r.dreal); flush(stdout)
    end
end
res["rve"] = [Dict("cobertura" => a, "Kt" => b, "relativa" => c / K[1][3]) for (a, b, c) in K]
# 3. eficacia de la limpieza
M = TOML.parsefile(joinpath(W.RAIZ, "parametros", "materiales.toml"))
open(joinpath(SAL, "eficacia.csv"), "w") do io
    println(io, "material,eficacia,oxido,fluencia_relativa"); for m in sort(collect(keys(M))), e in 0:0.05:1; d = maximum(W.oxido(M[m]["A0"], e, P["flota"], 30)); @printf(io, "%s,%.2f,%.5f,%.5f\n", m, e, d, 1 - d); end
end
open(joinpath(SAL, "fatiga.csv"), "w") do io; println(io, "HV,lado_um,fatiga_MPa"); for HV in (165.0,), l in exp10.(0.5:0.05:3); @printf(io, "%.0f,%.2f,%.2f\n", HV, l, W.fatiga(HV, l)); end; end
open(io -> TOML.print(io, res; sorted=true), joinpath(SAL, "micro.toml"), "w")
