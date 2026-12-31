# Verificacion contra soluciones exactas.   Uso: julia --project=. pruebas.jl
using WAAMPiezas, Ferrite, Printf, LinearAlgebra, TOML
const W = WAAMPiezas; R = Dict{String,Any}()
"Prisma de nx x ny x nz hexaedros."
function prisma(L, n)
    g = generate_grid(Hexahedron, n, Vec{3}((0.0, 0.0, 0.0)), Vec{3}(L)); return W.Malla(g, ones(Int, getncells(g)))
end
par, m = leer("ER70S-6")

# 1. Barra en traccion elastica: alargamiento F L / (E A), con caras laterales libres
ma = prisma((10.0, 10.0, 60.0), (3, 3, 12)); me = W.Mecanico(ma, m); K = W.rigidez(me, fill(m.E20, getncells(ma.grid))); X = [n.x for n in ma.grid.nodes]; F = 1e4; b = zeros(size(K, 1))
A = zeros(length(X)); for c in 1:getncells(ma.grid); n = ma.grid.cells[c].nodes[5:8]; all(X[k][3] > 60 - 1e-9 for k in n) || continue; for k in n; A[k] += (10 / 3)^2 / 4; end; end
for n in eachindex(X); b[me.nodo_dof[3, n]] = F * A[n] / sum(A); end
o = argmin([norm(x) for x in X]); px = argmin([norm(x - Vec{3}((10.0, 0.0, 0.0))) for x in X]); fijo = unique([[me.nodo_dof[3, n] for n in eachindex(X) if X[n][3] < 1e-9]; me.nodo_dof[1:2, o]; me.nodo_dof[2, px]])
for d in fijo; K[d, :] .= 0; K[:, d] .= 0; K[d, d] = 1; b[d] = 0; end
u = cholesky(Symmetric(K)) \ b; du = sum(u[me.nodo_dof[3, n]] * A[n] for n in eachindex(X)) / sum(A); ex = F * 60 / (m.E20 * 100); R["barra"] = abs(du / ex - 1); @printf("barra en traccion: %.6f mm, exacto %.6f mm, error %.1e\n", du, ex, R["barra"])

# 2. Conduccion en un solido semiinfinito con flujo constante q'' en la cara superior y propiedades constantes
k, rc = 0.03, 0.0045; T0 = 20.0; H = [rc * (i - 1) for i in 1:3000]; mc = W.Material("constante", H .- rc * 1500, -1500.0, fill(k, 3000), m.E20, m.nu, m.sy20, m.su20, 0.01, m.Trec, m.Tt, m.kE, m.kS, m.alfa, 0.0, m.d)
ma = prisma((2.0, 2.0, 60.0), (1, 1, 120)); p2 = deepcopy(par); p2["frontera"] = Dict("h_conv" => 0.0, "emisividad" => 0.0, "h_inferior" => 0.0); th = W.Termico(ma, p2; mat=mc); T = fill(T0, ndofs(th.dh)); act = trues(getncells(ma.grid)); q0 = 1.0      # W/mm2
# el flujo entra como fuente en el ultimo elemento, de espesor 0,5 mm: se compara con la solucion desplazada a su centro
dt = 0.1; t = 0.0; xz = [n.x[3] for n in ma.grid.nodes]; qn = zeros(length(T)); for c in 1:getncells(ma.grid), i in 5:8; n = ma.grid.cells[c].nodes[i]; xz[n] > 60 - 1e-9 && (qn[th.vertices[c][i]] = q0 * 4.0 / 4); end
Kt = zeros(ndofs(th.dh), ndofs(th.dh)); V = zeros(ndofs(th.dh))
for c in 1:getncells(ma.grid); W.reinit!(th.cv, getcoordinates(ma.grid, c)); d = th.vertices[c]; for qp in 1:getnquadpoints(th.cv), i in 1:8; dV = getdetJdV(th.cv, qp); V[d[i]] += shape_value(th.cv, qp, i) * dV; for j in 1:8; Kt[d[i], d[j]] += k * dot(shape_gradient(th.cv, qp, i), shape_gradient(th.cv, qp, j)) * dV; end; end; end
M = lu(Kt + Diagonal(V .* rc ./ dt)); while t < 20 - 1e-9; global T = M \ (V .* rc ./ dt .* T .+ qn); global t += dt; end                       # mismas matrices del programa, flujo de borde
erfc_(x) = (s = 0.0; N = 4000; h = (6 - x) / N; for i in 0:N; w = i == 0 || i == N ? 1 : isodd(i) ? 4 : 2; s += w * exp(-(x + i * h)^2); end; 2 / sqrt(pi) * s * h / 3)
a = k / rc; exa(z) = T0 + 2q0 / k * sqrt(a * t / pi) * exp(-z^2 / (4a * t)) - q0 * z / k * erfc_(z / (2sqrt(a * t))); Tn = W.a_nodos(th, T); e = maximum(abs(Tn[n] - exa(60 - xz[n])) for n in eachindex(xz)) / (exa(0.0) - T0)
R["conduccion"] = e; @printf("conduccion semiinfinita a %.0f s: error maximo %.2e de la subida en la superficie\n", t, e)
# la misma barra con el solucionador no lineal, sin fuente ni perdidas: la energia no cambia
E0 = W.energia(th, T, act); T1 = copy(T); for _ in 1:20; W.paso!(th, T1, act, 0.5, nothing); end; R["energia"] = abs(W.energia(th, T1, act) / E0 - 1); @printf("energia adiabatica: variacion %.1e\n", R["energia"])

# 3. Balance de oxido: lo que se forma es igual a lo atrapado mas lo que retira la grata mas lo que queda en la superficie
A0, eta, fl, n = 0.115, 0.9, 0.8, 30; d = W.oxido(A0, eta, fl, n); s = A0; ret = 0.0; atr = 0.0
for k in 2:n; global ret += eta * s; r = (1 - eta) * s; global atr += (1 - fl) * r; global s = A0 + fl * r; end
R["oxido"] = abs(atr + ret + s - n * A0); @printf("balance de oxido: residuo %.1e, atrapado %.5f\n", R["oxido"], sum(d)); abs(atr - sum(d)) < 1e-12 || error("el balance de oxido no cierra")
R["barra"] < 0.01 && R["conduccion"] < 0.02 && R["energia"] < 1e-5 && R["oxido"] < 1e-12 || error("Una prueba quedo fuera de tolerancia")
open(io -> TOML.print(io, R; sorted=true), joinpath(mkpath(joinpath(W.RAIZ, "resultados")), "pruebas.toml"), "w"); println("Todas las pruebas pasaron")
