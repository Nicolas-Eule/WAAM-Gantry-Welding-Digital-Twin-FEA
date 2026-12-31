# Prueba de carga de la pieza terminada, a temperatura ambiente y con la base del sustrato empotrada.
"Rigidez elastica con el modulo de cada celda."
function rigidez(me::Mecanico, E)
    g = me.malla.grid; nu = me.mat.nu; K = allocate_matrix(me.dh); f = zeros(ndofs(me.dh)); ens = start_assemble(K, f); ke = zeros(24, 24); nq = getnquadpoints(me.cv)
    Bv = [zero(Sim3) for _ in 1:24]
    for c in 1:getncells(g)
        fill!(ke, 0); reinit!(me.cv, getcoordinates(g, c)); G = E[c] / (2 * (1 + nu)); Kv = E[c] / (3 * (1 - 2nu)); C = Kv * (_I2 ⊗ _I2) + 2G * _IDEV
        Vol = 0.0; dm = zeros(24); for q in 1:nq; dV = getdetJdV(me.cv, q); Vol += dV; for i in 1:24; dm[i] += shape_divergence(me.cv, q, i) * dV; end; end; dm ./= Vol
        for q in 1:nq
            dV = getdetJdV(me.cv, q); for i in 1:24; b = shape_symmetric_gradient(me.cv, q, i); Bv[i] = b + ((dm[i] - tr(b)) / 3) * _I2; end
            for i in 1:24; CB = (Bv[i] ⊡ C) * dV; for j in 1:24; ke[i, j] += CB ⊡ Bv[j]; end; end
        end
        assemble!(ens, celldofs(me.dh, c), ke, zeros(24))
    end
    return K
end
"Esfuerzo medio de cada celda."
function esfuerzos(me, u, E)
    g = me.malla.grid; nu = me.mat.nu; S = zeros(Sim3, getncells(g))
    for c in 1:getncells(g)
        reinit!(me.cv, getcoordinates(g, c)); d = celldofs(me.dh, c); G = E[c] / (2 * (1 + nu)); Kv = E[c] / (3 * (1 - 2nu)); C = Kv * (_I2 ⊗ _I2) + 2G * _IDEV; e = zero(Sim3); V = 0.0
        for q in 1:getnquadpoints(me.cv); dV = getdetJdV(me.cv, q); V += dV; for i in 1:24; e += shape_symmetric_gradient(me.cv, q, i) * u[d[i]] * dV; end; end
        S[c] = C ⊡ (e / V)
    end
    return S
end
"""
Carga que inicia la fluencia: F_adm = F min(sy_ef / von Mises). Se descarta el 0,5 % de celdas mas cargadas,
porque la esquina con el sustrato es una singularidad y su valor depende de la malla.
"""
function carga_admisible(vm, sy, pieza, F)
    s = sort([sy[c] / vm[c] for c in pieza]); return F * s[max(1, ceil(Int, 0.005length(s)))]
end
"Carga vertical que lleva a fluencia (o rotura) toda la seccion de la capa mas debil."
function carga_limite(malla, s, capas)
    X = [n.x for n in malla.grid.nodes]; F = zeros(capas)
    for c in eachindex(malla.seg); k = malla.seg[c]; k == 0 && continue; n = malla.grid.cells[c].nodes; F[k] += s[c] * norm((X[n[3]] - X[n[1]]) × (X[n[4]] - X[n[2]])) / 2; end
    return minimum(F), argmin(F)
end
function servicio(me::Mecanico, E, par)
    g = me.malla.grid; X = [n.x for n in g.nodes]; z0, z1 = extrema(x[3] for x in X); base = findall(x -> x[3] < z0 + 1e-6, X)
    A = zeros(length(X)); for c in 1:getncells(g); me.malla.seg[c] == maximum(me.malla.seg) || continue; n = g.cells[c].nodes[5:8]; a = norm((X[n[3]] - X[n[1]]) × (X[n[4]] - X[n[2]])) / 2; for k in n; A[k] += a / 4; end; end
    K = rigidez(me, E); fijo = falses(size(K, 1)); for n in base, k in 1:3; fijo[me.nodo_dof[k, n]] = true; end
    rv, nz = rowvals(K), nonzeros(K); for j in 1:size(K, 2), p in nzrange(K, j); i = rv[p]; if fijo[i] || fijo[j]; nz[p] = i == j ? 1.0 : 0.0; end; end
    F = cholesky(Symmetric(K)); r = Dict{String,Any}()
    top = [X[n] for n in eachindex(X) if A[n] > 0]; ex(k) = (-)(reverse(extrema(x[k] for x in top))...); kl = ex(1) < 0.5ex(2) ? 1 : 2      # la carga lateral va en la direccion delgada
    for (nm, k, Q) in (("traccion", 3, par["servicio"]["traccion"]), ("lateral", kl, par["servicio"]["lateral"]))
        b = zeros(size(K, 1)); for n in eachindex(X); b[me.nodo_dof[k, n]] = Q * A[n] / sum(A); end
        u = F \ b; r[nm] = (; u, S=esfuerzos(me, u, E), F=Q, rigidez=Q / (sum(u[me.nodo_dof[k, n]] * A[n] for n in eachindex(X)) / sum(A)))
    end
    return r
end
