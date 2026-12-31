# Conducción transitoria no lineal con cambio de fase y dominio que crece (element birth).
#
#   dH(T)/dt = div(k(T) grad T) + q_Goldak     H: entalpía volumétrica (incluye el calor latente)
#
# Euler implícito, capacidad concentrada en los nodos, Newton en H y Picard en k (matriz simétrica).

struct Termico{M<:Malla,D<:DofHandler,C<:CellValues,F<:FacetValues}
    malla::M
    dh::D
    cv::C
    fv::F
    K::SparseMatrixCSC{Float64,Int}
    f::Vector{Float64}
    mat::Material
    par::Dict{String,Any}
    vecinos::Matrix{Int}            # celda vecina por cada cara (0 = exterior)
    inferior::Matrix{Bool}          # cara apoyada en la mesa
    centro::Vector{Vec{3,Float64}}
    radio::Vector{Float64}
    vertices::Vector{NTuple{8,Int}} # gdl térmicos de cada celda
    fk::Vector{Float64}             # factor de conductividad de cada celda por la interfaz sin limpiar
    desglose::Vector{Float64}       # potencia perdida en el último paso: convección, radiación, contacto inferior
end

function Termico(malla::Malla, par; mat::Material)
    g = malla.grid; ip = Lagrange{RefHexahedron,1}(); qr = QuadratureRule{RefHexahedron}(2)
    dh = DofHandler(g); add!(dh, :T, ip); close!(dh)
    cv = CellValues(qr, ip); fv = FacetValues(FacetQuadratureRule{RefHexahedron}(2), ip)
    nc = getncells(g); vec_ = zeros(Int, 6, nc); inf_ = zeros(Bool, 6, nc)
    d = Dict{NTuple{4,Int},Tuple{Int,Int}}(); zmin = minimum(n.x[3] for n in g.nodes)
    for c in 1:nc, (k, fc) in enumerate(Ferrite.facets(g.cells[c]))
        key = Tuple(sort(collect(fc)))
        if haskey(d, key)
            o, ko = d[key]; vec_[k, c] = o; vec_[ko, o] = c
        else
            d[key] = (c, k)
        end
        inf_[k, c] = all(abs(g.nodes[n].x[3] - zmin) < 1e-6 for n in fc)
    end
    cen = [sum(g.nodes[n].x for n in c.nodes) / 8 for c in g.cells]
    rad = [maximum(norm(g.nodes[n].x - cen[i]) for n in c.nodes) for (i, c) in enumerate(g.cells)]
    return Termico(malla, dh, cv, fv, allocate_matrix(dh), zeros(ndofs(dh)), mat, par,
                   vec_, inf_, cen, rad, [Tuple(celldofs(dh, c)) for c in 1:nc], ones(nc), zeros(3))
end

"Estado de la fuente: posición de la punta del arco (cara superior de la capa) y dirección de avance."
struct Fuente
    x::Float64; y::Float64; z::Float64
    dx::Float64; dy::Float64
    Q::Float64
end

"Densidad de potencia del doble elipsoide de Goldak [W/mm³], sin normalizar."
@inline function goldak(s::Fuente, F, x)
    u, v = x[1] - s.x, x[2] - s.y
    xi = u * s.dx + v * s.dy; et = -u * s.dy + v * s.dx; ze = x[3] - s.z
    af, ar = F.af, F.ar; a = xi >= 0 ? af : ar; ff = 2 * a / (af + ar)
    return 6sqrt(3) * ff * s.Q / (a * F.b * F.c * pi^1.5) * exp(-3 * ((xi / a)^2 + (et / F.b)^2 + (ze / F.c)^2))
end

"""
Avanza un paso de tiempo. `T` se modifica. Devuelve (iteraciones, potencia aportada, potencia perdida).
La fuente se integra solo en celdas activas y se reescala para que la potencia discreta sea exactamente Q.
"""
function paso!(th::Termico, T, activa, dt, fuente::Union{Nothing,Fuente})
    m, B = th.mat, th.par["frontera"]; Tinf = num(th.par["proceso"]["T_ambiente"]); G = th.par["fuente"]
    F = (af=num(G["af"]), ar=num(G["ar"]), b=num(G["b"]), c=num(G["c"]))       # tipos concretos: evita asignaciones en los lazos
    n = length(T); T0 = copy(T); g = th.malla.grid; tol = num(th.par["numerico"]["tol"])
    # Potencia nodal (no cambia dentro del paso) y volumen nodal activo
    q = zeros(n); V = zeros(n); total = 0.0; alcance = 1.6max(F.ar, F.af, F.b, F.c)
    for c in findall(activa)
        cerca = fuente !== nothing && norm(th.centro[c] - Vec{3}((fuente.x, fuente.y, fuente.z))) < alcance + th.radio[c]
        reinit!(th.cv, getcoordinates(g, c)); dofs = th.vertices[c]; co = getcoordinates(g, c)
        for qp in 1:getnquadpoints(th.cv)
            dV = getdetJdV(th.cv, qp); w = cerca ? goldak(fuente, F, spatial_coordinate(th.cv, qp, co)) * dV : 0.0
            for i in 1:8; N = shape_value(th.cv, qp, i); V[dofs[i]] += N * dV; q[dofs[i]] += N * w; end
            total += w
        end
    end
    fuente !== nothing && total > 0 && (q .*= fuente.Q / total)
    H0 = [entalpia(m, t)[1] for t in T0]
    sig = 5.670374e-14; hc = num(B["h_conv"]) * 1e-6; em = num(B["emisividad"]); hi = num(B["h_inferior"]) * 1e-6; Tk = Tinf + 273.15
    ke = zeros(8, 8); re = zeros(8); ds = zeros(Int, 8); perd = 0.0; rprev = Inf; lam = 1.0; esc = max(sum(abs, q), 1.0)
    for it in 1:60
        ens = start_assemble(th.K, th.f); r = th.f; perd = 0.0; fill!(th.desglose, 0.0)
        for c in findall(activa)
            fill!(ke, 0); dofs = th.vertices[c]; co = getcoordinates(g, c); reinit!(th.cv, co)
            for qp in 1:getnquadpoints(th.cv)
                Tq = 0.0; for i in 1:8; Tq += shape_value(th.cv, qp, i) * T[dofs[i]]; end
                kd = th.fk[c] * conductividad(m, Tq) * getdetJdV(th.cv, qp)
                for i in 1:8, j in 1:8; ke[i, j] += kd * dot(shape_gradient(th.cv, qp, i), shape_gradient(th.cv, qp, j)); end
            end
            fill!(re, 0.0); for i in 1:8, j in 1:8; re[i] += ke[i, j] * T[dofs[j]]; end
            for k in 1:6
                v = th.vecinos[k, c]; (v == 0 || !activa[v]) || continue       # superficie expuesta en este instante
                reinit!(th.fv, co, k)
                for qp in 1:getnquadpoints(th.fv)
                    Tq = 0.0; for i in 1:8; Tq += shape_value(th.fv, qp, i) * T[dofs[i]]; end
                    dA = getdetJdV(th.fv, qp); Ta = Tq + 273.15
                    if th.inferior[k, c]; fl, dfl = hi * (Tq - Tinf), hi
                    else; fl, dfl = hc * (Tq - Tinf) + em * sig * (Ta^4 - Tk^4), hc + 4em * sig * Ta^3; end
                    perd += fl * dA
                    if th.inferior[k, c]; th.desglose[3] += fl * dA
                    else; cv_ = hc * (Tq - Tinf) * dA; th.desglose[1] += cv_; th.desglose[2] += fl * dA - cv_; end
                    for i in 1:8
                        N = shape_value(th.fv, qp, i) * dA; re[i] += N * fl
                        for j in 1:8; ke[i, j] += N * dfl * shape_value(th.fv, qp, j); end
                    end
                end
            end
            ds .= dofs; assemble!(ens, ds, ke, re)
        end
        for i in 1:n
            if V[i] > 0
                h, dh_ = entalpia(m, T[i]); r[i] += V[i] * (h - H0[i]) / dt - q[i]; th.K[i, i] += V[i] * dh_ / dt
            else
                th.K[i, i] = 1.0; r[i] = 0.0
            end
        end
        rn = norm(r, 1) / max(esc, abs(perd))
        rn < tol && return it, sum(q), perd
        lam = rn > rprev ? max(0.25, 0.6lam) : min(1.0, 1.3lam); rprev = rn       # amortigua el salto de cp y el cambio de fase
        dT = zeros(n); pcg!(dT, th.K, -r, 1; tol=1e-7)
        # Se actualiza la entalpía linealizada y se recupera T (Swaminathan y Voller, 1992): un nodo no puede
        # saltarse el cambio de fase aunque el incremento de temperatura sea grande
        for i in 1:n
            V[i] > 0 || continue
            h, dh_ = entalpia(m, T[i]); T[i] = temperatura(m, h + lam * dh_ * clamp(dT[i], -800.0, 800.0))
        end
    end
    T .= T0
    return 0, sum(q), perd
end

"Temperatura que corresponde a una entalpía (inversa de `entalpia`)."
function temperatura(m::Material, h)
    i = clamp(searchsortedlast(m.H, h), 1, length(m.H) - 1)
    return clamp(m.T0 + (i - 1) + (h - m.H[i]) / (m.H[i+1] - m.H[i]), m.T0, m.T0 + length(m.H) - 2)
end

"""
Activa las celdas `nuevas` como material frío. En los nodos compartidos con material ya depositado se
mezclan entalpías, de modo que nacer no crea ni destruye energía: todo el calor entra por la fuente.
"""
function nacer!(th::Termico, T, activa, nuevas)
    n = length(T); Vv = zeros(n); Vn = zeros(n); toca = falses(n)
    for c in nuevas, d in th.vertices[c]; toca[d] = true; end
    es = falses(length(activa)); es[nuevas] .= true
    for c in eachindex(activa)
        (activa[c] || es[c]) && any(toca[d] for d in th.vertices[c]) || continue
        reinit!(th.cv, getcoordinates(th.malla.grid, c)); W = es[c] ? Vn : Vv
        for qp in 1:getnquadpoints(th.cv), i in 1:8; W[th.vertices[c][i]] += shape_value(th.cv, qp, i) * getdetJdV(th.cv, qp); end
    end
    Tf = num(th.par["proceso"]["T_ambiente"]); hf = entalpia(th.mat, Tf)[1]
    for d in findall(toca); T[d] = temperatura(th.mat, (Vv[d] * entalpia(th.mat, T[d])[1] + Vn[d] * hf) / (Vv[d] + Vn[d])); end
    activa[nuevas] .= true
end

"Energía almacenada respecto a la temperatura ambiente [J] y volumen nodal activo."
function energia(th::Termico, T, activa)
    E = 0.0; Href = entalpia(th.mat, num(th.par["proceso"]["T_ambiente"]))[1]
    for c in findall(activa)
        reinit!(th.cv, getcoordinates(th.malla.grid, c)); dofs = th.vertices[c]
        for qp in 1:getnquadpoints(th.cv), i in 1:8
            E += shape_value(th.cv, qp, i) * getdetJdV(th.cv, qp) * (entalpia(th.mat, T[dofs[i]])[1] - Href)
        end
    end
    return E
end
