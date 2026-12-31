# Equilibrio cuasi-estático termo-elastoplástico (J2, endurecimiento isótropo lineal, propiedades con T).
# Deformación total = elástica + plástica + térmica + referencia. La deformación de referencia se fija
# cuando el punto "nace" o supera la temperatura de recocido: ahí el material queda sin esfuerzo y sin historia.
# Hexaedros de 8 nodos con B-barra (dilatación media) para evitar el bloqueo volumétrico del flujo plástico.

const Sim3 = SymmetricTensor{2,3,Float64,6}

struct Mecanico{Ma<:Malla,D<:DofHandler,C<:CellValues}
    malla::Ma
    dh::D
    cv::C
    K::SparseMatrixCSC{Float64,Int}
    f::Vector{Float64}
    mat::Material
    ep::Matrix{Sim3}; al::Matrix{Float64}       # deformación plástica y su acumulada (convergidas)
    ref::Matrix{Sim3}                            # deformación de referencia
    sig::Matrix{Sim3}
    ep1::Matrix{Sim3}; al1::Matrix{Float64}; ref1::Matrix{Sim3}
    nacido::BitVector
    fE::Vector{Float64}; fs::Vector{Float64}     # factores de rigidez y de fluencia por celda (oxido atrapado, dureza local)
    nodo_dof::Matrix{Int}                        # gdl (3) de cada nodo
end

function Mecanico(malla::Malla, mat::Material)
    g = malla.grid; ip = Lagrange{RefHexahedron,1}()^3; dh = DofHandler(g); add!(dh, :u, ip); close!(dh)
    cv = CellValues(QuadratureRule{RefHexahedron}(2), ip); nq, nc = getnquadpoints(cv), getncells(g)
    nd = zeros(Int, 3, getnnodes(g))
    for c in 1:nc
        d = celldofs(dh, c); for (i, n) in enumerate(g.cells[c].nodes), k in 1:3; nd[k, n] = d[3(i-1)+k]; end
    end
    z() = zeros(Sim3, nq, nc)
    return Mecanico(malla, dh, cv, allocate_matrix(dh), zeros(ndofs(dh)), mat,
                    z(), zeros(nq, nc), z(), z(), z(), zeros(nq, nc), z(), falses(nc), ones(nc), ones(nc), nd)
end

const _I2 = one(Sim3)
const _IDEV = one(SymmetricTensor{4,3,Float64}) - (1 / 3) * (_I2 ⊗ _I2)

"Retorno radial. Devuelve esfuerzo, tangente consistente, ε_plástica y su acumulada."
function retorno(m::Material, ee_tr::Sim3, ep::Sim3, al, T, fE=1.0, fs=1.0)
    E = fE * modulo_E(m, T); G = E / (2 * (1 + m.nu)); Kv = E / (3 * (1 - 2m.nu)); H = m.Hrel * E
    s = 2G * dev(ee_tr); ns = sqrt(s ⊡ s); q = sqrt(1.5) * ns; sy = fs * fluencia(m, T) + H * al
    C = Kv * (_I2 ⊗ _I2) + 2G * _IDEV; p = Kv * tr(ee_tr) * _I2
    q <= sy && return p + s, C, ep, al
    dg = (q - sy) / (3G + H); nn = s / ns; fac = 1 - 3G * dg / q
    C2 = Kv * (_I2 ⊗ _I2) + 2G * fac * _IDEV - 2G * (3G / (3G + H) - 3G * dg / q) * (nn ⊗ nn)
    return p + fac * s, C2, ep + sqrt(1.5) * dg * nn, al + dg
end

"""
Actualiza u hasta el equilibrio con el campo de temperatura nodal `Tn`. `fijos`: gdl con desplazamiento impuesto (el valor que ya tienen).
Si no converge, deja u como estaba y devuelve 0 iteraciones: quien llama debe repetir con un incremento menor.
"""
function equilibrio!(me::Mecanico, u, Tn, activa, fijos; tol=2e-3, maxit=30)
    ui = copy(u)
    g = me.malla.grid; nq = getnquadpoints(me.cv); ke = zeros(24, 24); re = zeros(24); libre = trues(length(u)); libre[fijos] .= false
    toca = falses(length(u)); for c in findall(activa), d in celldofs(me.dh, c); toca[d] = true; end
    Bv = [zero(Sim3) for _ in 1:24]; esc = 1.0; du = zeros(length(u)); rant = Inf; cortes = 0
    for it in 1:maxit
        ens = start_assemble(me.K, me.f); fint = 0.0
        for c in findall(activa)
            nod = g.cells[c].nodes; dofs = celldofs(me.dh, c); reinit!(me.cv, getcoordinates(g, c)); fill!(ke, 0); fill!(re, 0)
            Vol = 0.0; dm = zeros(24)
            for q in 1:nq; dV = getdetJdV(me.cv, q); Vol += dV; for i in 1:24; dm[i] += shape_divergence(me.cv, q, i) * dV; end; end
            dm ./= Vol
            # La dilatación térmica también se promedia: si variara dentro del elemento, la B-barra daría presión espuria
            em = 0.0
            for q in 1:nq
                T = 0.0; for i in 1:8; T += shape_value(me.cv, q, 3i - 2)[1] * Tn[nod[i]]; end
                em += eps_termica(me.mat, T) * getdetJdV(me.cv, q) / Vol
            end
            eth = em * _I2
            for q in 1:nq
                dV = getdetJdV(me.cv, q); T = 0.0; ep = zero(Sim3)
                for i in 1:8; T += shape_value(me.cv, q, 3i - 2)[1] * Tn[nod[i]]; end
                for i in 1:24
                    b = shape_symmetric_gradient(me.cv, q, i); Bv[i] = b + ((dm[i] - tr(b)) / 3) * _I2; ep += Bv[i] * u[dofs[i]]
                end
                if T >= me.mat.Trec
                    me.ref1[q, c] = ep - eth; me.ep1[q, c] = zero(Sim3); me.al1[q, c] = 0.0
                    s = zero(Sim3); C = 1e-2 * retorno(me.mat, zero(Sim3), zero(Sim3), 0.0, T, me.fE[c], me.fs[c])[2]    # sin esfuerzo: solo rigidez residual
                else
                    me.ref1[q, c] = me.ref[q, c]
                    s, C, me.ep1[q, c], me.al1[q, c] = retorno(me.mat, ep - eth - me.ref[q, c] - me.ep[q, c], me.ep[q, c], me.al[q, c], T, me.fE[c], me.fs[c])
                    # Primera iteración con rigidez elástica: los puntos ya en fluencia pueden estar descargando
                    it == 1 && (C = retorno(me.mat, zero(Sim3), zero(Sim3), 0.0, T, me.fE[c], me.fs[c])[2])
                end
                me.sig[q, c] = s
                for i in 1:24
                    re[i] += (Bv[i] ⊡ s) * dV; CB = (Bv[i] ⊡ C) * dV
                    for j in 1:24; ke[i, j] += CB ⊡ Bv[j]; end
                end
            end
            fint += sum(abs, re); assemble!(ens, dofs, ke, re)
        end
        r = me.f; esc = max(fint / 2, 1.0)
        for d in eachindex(u); (libre[d] && toca[d]) || (r[d] = 0.0); end
        rn = norm(r, 1) / esc
        rn < tol && it > 1 && return it, rn
        (isfinite(rn) && rn < 1e4) || break
        if rn > 1.2rant && cortes < 5                # búsqueda lineal: retrocede a la mitad del último paso
            du ./= 2; u .-= du; cortes += 1; continue
        end
        rant = rn; cortes = 0
        # Condiciones de borde y nodos sin material: fila y columna unitarias
        rv, nz = rowvals(me.K), nonzeros(me.K)
        for j in 1:size(me.K, 2), p in nzrange(me.K, j)
            i = rv[p]; if !(libre[i] && libre[j] && toca[i] && toca[j]); nz[p] = i == j ? 1.0 : 0.0; end
        end
        du .= cholesky(Symmetric(me.K)) \ (-r)
        u .+= du
    end
    u .= ui; return 0, NaN
end

"""
Quita de `u` el movimiento de sólido rígido (traslación y giro) que mejor ajusta los nodos `ns`.
Sin apoyos, la matriz es singular pero el sistema es consistente (las fuerzas internas se autoequilibran):
el gradiente conjugado lo resuelve bien, y el movimiento rígido, que no produce esfuerzo, se elimina aquí.
"""
function quitar_rigido!(me::Mecanico, u, ns)
    g = me.malla.grid; X = [n.x for n in g.nodes]; o = sum(X[n] for n in ns) / length(ns)
    fila(x, k) = (r = x - o; k == 1 ? [1 0 0 0 r[3] -r[2]] : k == 2 ? [0 1 0 -r[3] 0 r[1]] : [0 0 1 r[2] -r[1] 0])
    A = reduce(vcat, fila(X[n], k) for n in ns for k in 1:3); b = [u[me.nodo_dof[k, n]] for n in ns for k in 1:3]
    a = A \ b
    for n in eachindex(X), k in 1:3; u[me.nodo_dof[k, n]] -= (fila(X[n], k)*a)[1]; end
    return u
end

"Acepta el paso: guarda el estado plástico y marca las celdas activas como nacidas."
function aceptar!(me::Mecanico, activa)
    for c in findall(activa); me.ep[:, c] = me.ep1[:, c]; me.al[:, c] = me.al1[:, c]; me.ref[:, c] = me.ref1[:, c]; me.nacido[c] = true; end
end

vonmises(s) = sqrt(1.5 * (dev(s) ⊡ dev(s)))
