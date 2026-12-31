# Trayectorias exportadas por la aplicacion (exportar_trayectorias.js). Z = tope de la capa + 2 mm de alambre libre.
struct Tramo
    tipo::Symbol                # arco, grata, viaje, espera, crater
    a::NTuple{2,Float64}; b::NTuple{2,Float64}
    dt::Float64; hasta::Float64; capa::Int
end
function leer_trayectoria(archivo, hc)
    T = Tramo[]; p = (0.0, 0.0)
    for l in Iterators.drop(eachline(archivo), 1)
        s = split(l, ","); v = parse.(Float64, s[2:6]); t = Symbol(s[1]); c = parse(Int, s[7])
        if t in (:espera, :crater); push!(T, Tramo(t, p, p, v[4], v[5], c))
        else; q = (v[1], v[2]); t == :inicio || push!(T, Tramo(t, p, q, v[4], 0.0, c)); p = q; end
    end
    return T
end
"Vuelve a muestrear los cordones en pasos de duracion dt; los demas tramos quedan igual."
function remuestrear(T, dt)
    S = Tramo[]; medio = NTuple{2,Float64}[]; i = 1
    while i <= length(T)
        if T[i].tipo != :arco; push!(S, T[i]); i += 1; continue; end
        j = i; while j < length(T) && T[j+1].tipo == :arco && T[j+1].capa == T[i].capa && hypot((T[j+1].a .- T[j].b)...) < 1e-3; j += 1; end
        tc = [0.0; cumsum([t.dt for t in T[i:j]])]; P = [T[i].a; [t.b for t in T[i:j]]]; n = max(1, round(Int, tc[end] / dt))
        pos(t) = (interp(t, tc, [q[1] for q in P]), interp(t, tc, [q[2] for q in P]))
        # posicion del paso: punto medio del recorrido, no de la cuerda
        for k in 1:n; a, m, b = pos.(tc[end] .* ((k - 1) / n, (k - 0.5) / n, k / n)); push!(S, Tramo(:arco, a, b, tc[end] / n, 0.0, T[i].capa)); push!(medio, m); end
        i = j + 1
    end
    return S, medio
end

"Paso de arco en que se deposita cada celda: el mas cercano del cordon de su capa. Falla si la malla y la trayectoria no coinciden."
function calendario(m::Malla, T, medio; lejos=10.0)
    g = m.grid; ia = findall(t -> t.tipo == :arco, T); nace = zeros(Int, length(m.seg)); porcapa = Dict{Int,Vector{Int}}()
    for (k, i) in enumerate(ia); push!(get!(porcapa, T[i].capa, Int[]), k); end
    for c in eachindex(m.seg)
        m.seg[c] == 0 && continue; x = sum(g.nodes[n].x for n in g.cells[c].nodes) / 8; ks = porcapa[m.seg[c]]
        d, j = findmin([hypot(medio[k][1] - x[1], medio[k][2] - x[2]) for k in ks]); nace[c] = ia[ks[j]]
        d > lejos && error("La malla no coincide con la trayectoria: una celda de la capa $(m.seg[c]) queda a $(round(d, digits=1)) mm del cordon")
    end
    return nace
end
