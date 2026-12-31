# Escribe los modelos de CalculiX y los valores de referencia de Julia para la comparacion entre programas.
# Uso:  julia --project=. exportar_calculix.jl [carpeta]
# Misma malla, mismas propiedades y mismas condiciones. Unidades: mm, s, C, N, MPa.
using WAAMPiezas, Ferrite, Printf, LinearAlgebra
const W = WAAMPiezas; const SAL = mkpath(isempty(ARGS) ? joinpath(W.RAIZ, "..", "comparacion", "calculix") : ARGS[1]); mkpath(joinpath(SAL, "referencia"))
lista(io, v) = for i in 1:12:length(v); println(io, join(v[i:min(i + 11, end)], ", "), i + 11 < length(v) ? "," : ""); end
const COPIA = 100000      # la cara inferior de cada capa tiene nodos propios (numero + COPIA), unidos a los de abajo
"Malla. Con `copias`, cada capa tiene su propia temperatura en la interfaz, y puede nacer entera a la temperatura de recocido."
function malla_ccx(io, ma, t; copias=false)
    X = [n.x for n in ma.grid.nodes]; vis = falses(length(X)); dup = Int[]; el = [collect(c.nodes) for c in ma.grid.cells]
    if copias; for k in 0:maximum(ma.seg); cs = findall(==(k), ma.seg); for c in cs, j in 1:8; n = ma.grid.cells[c].nodes[j]; k > 0 && vis[n] && (el[c][j] = n + COPIA; push!(dup, n)); end; for c in cs, n in ma.grid.cells[c].nodes; vis[n] = true; end; end; dup = sort(unique(dup)); end
    println(io, "** $t\n** DT-WAAM. Jorge Nicolas Garzon Acevedo. Generado por exportar_calculix.jl\n*NODE, NSET=TODOS"); for (i, n) in enumerate(ma.grid.nodes); @printf(io, "%d, %.9g, %.9g, %.9g\n", i, n.x...); end
    if copias; println(io, "*NODE, NSET=COPIAS"); for i in dup; @printf(io, "%d, %.9g, %.9g, %.9g\n", i + COPIA, X[i]...); end; end
    for k in 0:maximum(ma.seg); println(io, "*ELEMENT, TYPE=C3D8, ELSET=CAPA_$k"); for c in findall(==(k), ma.seg); println(io, c, ", ", join(el[c], ", ")); end; end
    println(io, "*ELSET, ELSET=PIEZA"); for k in 0:maximum(ma.seg); println(io, "CAPA_$k"); end
    if copias; println(io, "*EQUATION"); for i in dup, d in 1:3; println(io, "2\n$(i + COPIA), $d, 1., $i, $d, -1."); end; end
    return Set(dup)
end
escribir(f, h, M) = open(joinpath(SAL, "referencia", f), "w") do io; println(io, h); for r in eachrow(M); println(io, join((x isa Integer ? string(x) : @sprintf("%.8g", x) for x in r), ",")); end; end
esf(ma, S) = reduce(vcat, [Any[c ma.seg[c] S[c][1, 1] S[c][2, 2] S[c][3, 3] S[c][1, 2] S[c][2, 3] S[c][1, 3]] for c in eachindex(S)])
nodos(n, X, z0, A=zeros(length(X))) = escribir("$(n)_nodos.csv", "nodo,x,y,z,base,peso", reduce(vcat, [Any[i X[i][1] X[i][2] X[i][3] Int(X[i][3] < z0 + 1e-6) A[i]] for i in eachindex(X)]))
const PEDIR = "*NODE PRINT, NSET=TODOS\nU\n*EL PRINT, ELSET=PIEZA\nS"

"Carga lateral elastica de 1 kN sobre la cara superior, con la base empotrada."
function elastico(r, n)
    ma, m = r[:malla], r[:mat]; g = ma.grid; X = [q.x for q in g.nodes]; z0 = minimum(x[3] for x in X); L = maximum(ma.seg); A = zeros(length(X)); s = r[:lateral]; me = W.Mecanico(ma, m)
    for c in 1:getncells(g); ma.seg[c] == L || continue; k = g.cells[c].nodes[5:8]; a = norm((X[k[3]] - X[k[1]]) × (X[k[4]] - X[k[2]])) / 2; for q in k; A[q] += a / 4; end; end
    top = [X[i] for i in eachindex(X) if A[i] > 0]; ex(k) = maximum(x[k] for x in top) - minimum(x[k] for x in top); kl = ex(1) < 0.5ex(2) ? 1 : 2
    open(joinpath(SAL, "$n.inp"), "w") do io
        malla_ccx(io, ma, "Carga lateral elastica de 1 kN"); for k in 0:L; c = findfirst(==(k), ma.seg); @printf(io, "*MATERIAL, NAME=M%d\n*ELASTIC\n%.8g, %g\n*SOLID SECTION, ELSET=CAPA_%d, MATERIAL=M%d\n", k, m.E20 * r[:fE][c], m.nu, k, k); end
        println(io, "*STEP\n*STATIC\n*BOUNDARY"); for i in findall(x -> x[3] < z0 + 1e-6, X); println(io, "$i, 1, 3"); end
        println(io, "*CLOAD"); for i in eachindex(X); A[i] > 0 && @printf(io, "%d, %d, %.9g\n", i, kl, s.F * A[i] / sum(A)); end; println(io, PEDIR, "\n*END STEP")
    end
    escribir("$(n)_u.csv", "nodo,ux,uy,uz", hcat(Any[i for i in eachindex(X)], [s.u[me.nodo_dof[k, i]] for i in eachindex(X), k in 1:3])); escribir("$(n)_s.csv", "elemento,capa,sx,sy,sz,sxy,syz,sxz", esf(ma, s.S)); nodos(n, X, z0, A)
end

"Tension residual y alabeo, con las temperaturas de Julia al cerrar cada capa."
function mecanico(r, n)
    ma, m = r[:malla], r[:mat]; g = ma.grid; X = [q.x for q in g.nodes]; z0 = minimum(x[3] for x in X); L = maximum(ma.seg); vivo = falses(length(X)); marca(k) = for c in findall(==(k), ma.seg), q in g.cells[c].nodes; vivo[q] = true; end
    marca(0); e(T) = W.eps_termica(m, T); Tz = m.Trec
    open(joinpath(SAL, "$n.inp"), "w") do io
        dup = malla_ccx(io, ma, "Tension residual y alabeo"; copias=true); propia = [Int[] for _ in 1:L]      # copias de cada capa
        for c in 1:getncells(g), q in g.cells[c].nodes[1:4]; ma.seg[c] > 0 && q in dup && push!(propia[ma.seg[c]], q); end; foreach(v -> (sort!(v); unique!(v)), propia); con = Int[]
        println(io, "*NSET, NSET=BASE0"); lista(io, sort(unique(q for c in findall(==(0), ma.seg) for q in g.cells[c].nodes)))
        for k in 0:L
            c = findfirst(==(k), ma.seg); fE, fs = r[:fE][c], r[:fs][c]; println(io, "*MATERIAL, NAME=M$k\n*ELASTIC"); for T in m.Tt; @printf(io, "%.8g, %g, %g\n", W.modulo_E(m, T) * fE, m.nu, T); end
            println(io, "*PLASTIC"); for T in m.Tt; H = m.Hrel * W.modulo_E(m, T) * fE; sy = W.fluencia(m, T) * fs; @printf(io, "%.8g, 0, %g\n%.8g, 1, %g\n", sy, T, sy + H, T); end
            Tr = k == 0 ? 20.0 : Tz; println(io, "*EXPANSION, ZERO=$Tr"); for T in 20.5:40:Tz; @printf(io, "%.8g, %g\n", (e(T) - e(Tr)) / (T - Tr), T); end; @printf(io, "%.8g, %g\n", (e(Tz - 0.5) - e(Tr)) / (Tz - 0.5 - Tr), Tz - 0.5)
            println(io, "*SOLID SECTION, ELSET=CAPA_$k, MATERIAL=M$k")
        end
        println(io, "*INITIAL CONDITIONS, TYPE=TEMPERATURE\nTODOS, $Tz\nCOPIAS, $Tz\nBASE0, 20.")
        temp(T) = (println(io, "*TEMPERATURE"); for i in eachindex(X); @printf(io, "%d, %.6g\n", i, vivo[i] ? T[i] : Tz); end; for i in con; @printf(io, "%d, %.6g\n", i + COPIA, T[i]); end)
        println(io, "** Sustrato a 20 C, sin deposito\n*STEP, NLGEOM, INC=1000\n*STATIC, DIRECT\n1., 1.\n*MODEL CHANGE, TYPE=ELEMENT, REMOVE"); for k in 1:L; println(io, "CAPA_$k"); end
        println(io, "*BOUNDARY"); for q in r[:bridas]; println(io, "$q, 1, 3"); end; temp(fill(20.0, length(X))); println(io, "*NODE PRINT, NSET=TODOS, FREQUENCY=0\n*END STEP")
        for (T, pend) in r[:estados]
            if !isempty(pend)      # la capa nace entera a la temperatura de recocido; el paso siguiente la enfria
                k = ma.seg[pend[1]]; println(io, "** Capa $k\n*STEP, NLGEOM, INC=1000\n*STATIC, DIRECT\n1., 1.\n*MODEL CHANGE, TYPE=ELEMENT, ADD=STRAIN FREE\nCAPA_$k\n*END STEP"); marca(k); append!(con, propia[k])
            end
            println(io, "*STEP, NLGEOM, INC=1000\n*STATIC\n0.1, 1., 1.e-5, 0.25"); temp(T); println(io, "*END STEP")
        end
        a, b, c = r[:iso]; println(io, "** Se sueltan las bridas\n*STEP, NLGEOM, INC=1000\n*STATIC\n0.25, 1., 1.e-5, 0.5\n*BOUNDARY, OP=NEW\n$a, 1, 3\n$b, 2, 3\n$c, 3, 3\n", replace(PEDIR, "TODOS" => "TODOS, FREQUENCY=1000", "PIEZA" => "PIEZA, FREQUENCY=1000"), "\n*END STEP")
    end
    me = W.Mecanico(ma, m); u = r[:u]; escribir("$(n)_u.csv", "nodo,ux,uy,uz", hcat(Any[i for i in eachindex(X)], [u[me.nodo_dof[k, i]] for i in eachindex(X), k in 1:3])); escribir("$(n)_s.csv", "elemento,capa,sx,sy,sz,sxy,syz,sxz", esf(ma, r[:sig])); nodos(n, X, z0)
end
caso(p; a...) = (r = Dict{Symbol,Any}(:pasos => [], :cierres => Int[]); simular(p; limpia=false, registro=r, salida=mktempdir(), a...); r)
if abspath(PROGRAM_FILE) == @__FILE__
    r = caso("muro_recto"); elastico(r, "elastico"); mecanico(r, "muro_4mm"); GC.gc()
    mecanico(caso("cilindro_d80"), "cilindro_4mm"); mecanico(caso("muro_recto"; tamano=2.5, dt_arco=0.8), "muro_2p5mm"); mecanico(caso("muro_recto"; tamano=1.7), "muro_1p7mm")
end
