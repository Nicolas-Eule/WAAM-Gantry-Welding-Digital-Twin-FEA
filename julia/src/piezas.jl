# Las ocho piezas de ejemplo. Gmsh malla la huella y el sustrato en cuadrilateros; Julia extruye en Z, una fila de hexaedros por capa.
# La malla es unica y conforme: los elementos se activan cuando el arco pasa por ellos.

struct Malla{G<:Grid}
    grid::G
    seg::Vector{Int}            # capa de cada celda; 0 = sustrato
end
struct Pieza
    nombre::String; titulo::String
    bloques::Vector{NTuple{2,Vector{NTuple{2,Float64}}}}    # borde izquierdo y derecho de cada bloque estructurado
    ancho::Float64; cerrada::Bool; capas::Int
    giro::Float64               # grados por mm de altura
    islas::Bool                 # la huella se da por rectangulos sueltos, no como una franja
end

"Bloques de una franja de ancho w a los lados de la linea media f(s), s en [0,1]."
function franja(f, w, nb; cerrada, n=12, normal=nothing)
    h = 1e-5; nor(s) = normal !== nothing ? normal(s) : (a = f(s - h); b = f(s + h); d = hypot(b[1] - a[1], b[2] - a[2]); (-(b[2] - a[2]) / d, (b[1] - a[1]) / d))
    lado(s, k) = (p = f(s); q = nor(s); (p[1] + k * w / 2 * q[1], p[2] + k * w / 2 * q[2]))
    return [([lado((b - 1 + i / n) / nb, 1) for i in 0:n], [lado((b - 1 + i / n) / nb, -1) for i in 0:n]) for b in 1:nb]
end
circ(R) = s -> (R * cos(2pi * s), R * sin(2pi * s))
"Contorno hexagonal de radio R con esquinas a inglete."
function hexagono(R, w, a0=0.0)
    v(r, k) = (r * cosd(a0 + 60k), r * sind(a0 + 60k)); e = w / 2 / cosd(30); l(r, k) = [(1 - t) .* v(r, k) .+ t .* v(r, k + 1) for t in (0.0, 0.5, 1.0)]
    return [(l(R - e, k), l(R + e, k)) for k in 0:5]
end
rect(x0, x1, y0, y1) = ([(x0, y1), (x1, y1)], [(x0, y0), (x1, y0)])

const PIEZAS = ["muro_recto", "cilindro_d80", "torre_hexagonal", "muro_sinusoidal", "cilindro_doble_pared", "jarron_hexagonal_girado", "brida_con_agujero", "soporte_L"]
function pieza(n, w)
    n == "muro_recto" && return Pieza(n, "Muro recto 150 mm", [rect(-w / 2, w / 2, -75.0, 75.0)], w, false, 12, 0.0, false)
    n == "cilindro_d80" && return Pieza(n, "Cilindro D80", franja(circ(40.0), w, 8; cerrada=true), w, true, 15, 0.0, false)
    n == "torre_hexagonal" && return Pieza(n, "Torre hexagonal", hexagono(35.0, w), w, true, 20, 0.0, false)
    n == "muro_sinusoidal" && return Pieza(n, "Muro ondulado 160 mm", franja(s -> (-80 + 160s, 10 * sin(4pi * s)), w, 8; cerrada=false), w, false, 15, 0.0, false)
    n == "cilindro_doble_pared" && return Pieza(n, "Cilindro de doble pared", franja(circ(37.75), 4.5 + w, 8; cerrada=true), 4.5 + w, true, 12, 0.0, false)
    n == "jarron_hexagonal_girado" && return Pieza(n, "Jarron hexagonal girado", hexagono(40 - w / 2 / cosd(30), w), w, true, 30, 1.0, false)
    n == "brida_con_agujero" && return Pieza(n, "Brida con agujero", franja(circ(38.5), 33.0, 8; cerrada=true), 33.0, true, 8, 0.0, false)
    n == "soporte_L" && return Pieza(n, "Soporte en L", [rect(-50.0, -30.0, -30.0, -10.0), rect(-30.0, 50.0, -30.0, -10.0), rect(-50.0, -30.0, -10.0, 30.0)], 20.0, false, 20, 0.0, true)
    error("Pieza desconocida: $n")
end

function gmsh_exe()
    g = get(ENV, "GMSH", something(Sys.which("gmsh"), "")); isempty(g) && error("No se encontro Gmsh. Descarguelo de https://gmsh.info y defina ENV[\"GMSH\"] con la ruta del ejecutable."); return g
end
par_(x) = 2max(1, round(Int, x / 2))

"Escribe el .geo de la planta: bloques estructurados de la huella y resto del sustrato con cuadrilateros libres."
function escribir_geo(p::Pieza, M, archivo)
    pts = NTuple{2,Float64}[]; lin = Dict{Tuple{Int,Int},Int}(); sup = Int[]; h = M["tamano"]; io = IOBuffer(); nl = Ref(0); lado = Dict{Int,Int}(); uso = Dict{Int,Int}()
    function pt(q); for (i, r) in enumerate(pts); hypot(r[1] - q[1], r[2] - q[2]) < 1e-6 && return i; end; push!(pts, q); @printf(io, "Point(%d) = {%.9g, %.9g, 0};\n", length(pts), q...); return length(pts); end
    function curva(P, n)
        a, b = pt(P[1]), pt(P[end]); haskey(lin, (a, b)) && return lin[(a, b)]; haskey(lin, (b, a)) && return -lin[(b, a)]
        nl[] += 1; k = nl[]; lin[(a, b)] = k; med = [pt(q) for q in P[2:end-1]]
        println(io, isempty(med) ? "Line($k) = {$a, $b};" : "Spline($k) = {$(join([a; med; b], ", "))};", "\nTransfinite Curve {$k} = $(n + 1);"); return k
    end
    L(P) = sum(hypot(P[i+1][1] - P[i][1], P[i+1][2] - P[i][2]) for i in 1:length(P)-1)
    for (i, (A, B)) in enumerate(p.bloques)
        n = par_(L([(a .+ b) ./ 2 for (a, b) in zip(A, B)]) / h); m = par_(max(2, L([A[1], B[1]]) / h))
        c = (curva(B, n), curva([B[end], A[end]], m), -curva(A, n), curva([A[1], B[1]], m))
        for k in c; uso[abs(k)] = get(uso, abs(k), 0) + 1; lado[abs(k)] = sign(k); end
        println(io, "Curve Loop($i) = {$(join(c, ", "))};\nPlane Surface($i) = {$i};\nTransfinite Surface {$i};\nRecombine Surface {$i};"); push!(sup, i)
    end
    # contornos libres de la huella: huecos del sustrato (y disco interior si la pieza es cerrada)
    libres = Set(k for (k, u) in uso if u == 1); ext = Dict(v => k for (k, v) in lin); lazos = Vector{Int}[]
    while !isempty(libres)
        k = first(libres); a, b = ext[k]; z = [k]; delete!(libres, k)
        while b != a
            q = first(q for q in libres if b in ext[q]); u, v = ext[q]; push!(z, u == b ? q : -q); b = u == b ? v : u; delete!(libres, q)
        end
        push!(lazos, z)
    end
    tam(z) = maximum(hypot(pts[ext[abs(k)][1]]...) for k in z); sort!(lazos; by=tam, rev=true); N = length(p.bloques)
    x = [q[1] for q in pts]; y = [q[2] for q in pts]; m = M["margen"]; x0, x1, y0, y1 = minimum(x) - m, maximum(x) + m, minimum(y) - m, maximum(y) + m; g = 2.2h
    R = [curva([(x0, y0), (x1, y0)], par_((x1 - x0) / g)), curva([(x1, y0), (x1, y1)], par_((y1 - y0) / g)), curva([(x1, y1), (x0, y1)], par_((x1 - x0) / g)), curva([(x0, y1), (x0, y0)], par_((y1 - y0) / g))]
    println(io, "Curve Loop($(N+1)) = {$(join(R, ", "))};"); for (i, z) in enumerate(lazos); println(io, "Curve Loop($(N+1+i)) = {$(join(z, ", "))};"); end
    println(io, "Plane Surface($(N+1)) = {$(N+1), $(N+2)};\nRecombine Surface {$(N+1)};"); S = [N + 1]
    if p.cerrada; println(io, "Plane Surface($(N+2)) = {$(N+3)};\nRecombine Surface {$(N+2)};"); push!(S, N + 2); end
    println(io, "Physical Surface(\"pieza\", 2) = {$(join(sup, ", "))};\nPhysical Surface(\"sustrato\", 1) = {$(join(S, ", "))};")
    println(io, "Mesh.MeshSizeExtendFromBoundary = 1; Mesh.Algorithm = 8; Mesh.RecombinationAlgorithm = 1; Mesh.SubdivisionAlgorithm = 1; Mesh.MshFileVersion = 2.2;")
    # la subdivision parte cada cuadrilatero en cuatro: se pide la mitad de divisiones y todo queda en cuadrilateros
    s = replace(String(take!(io)), r"Transfinite Curve \{(\d+)\} = (\d+);" => t -> (q = match(r"\{(\d+)\} = (\d+)", t); "Transfinite Curve {$(q[1])} = $((parse(Int, q[2]) - 1) ÷ 2 + 1);"))
    write(archivo, "// $(p.titulo). Planta de la pieza y del sustrato, generada por WAAMPiezas.\n" * s); return archivo
end

function mallar(p::Pieza, par, base)
    M = par["malla"]; geo, msh = base * ".geo", base * "_planta.msh"; escribir_geo(p, M, geo)
    run(pipeline(`$(gmsh_exe()) $geo -2 -format msh22 -o $msh -v 2`; stdout=devnull))
    X = NTuple{2,Float64}[]; id = Dict{Int,Int}(); Q = NTuple{4,Int}[]; et = Int[]; L = readlines(msh); i = findfirst(==("\$Nodes"), L); n = parse(Int, L[i+1])
    for l in L[i+2:i+1+n]; s = split(l); push!(X, (parse(Float64, s[2]), parse(Float64, s[3]))); id[parse(Int, s[1])] = length(X); end
    i = findfirst(==("\$Elements"), L); n = parse(Int, L[i+1])
    for l in L[i+2:i+1+n]
        s = parse.(Int, split(l)); s[2] == 2 && error("La planta tiene triangulos"); s[2] == 3 || continue
        q = Tuple(id[k] for k in s[4+s[3]:end]); a = sum(X[q[k]][1] * X[q[mod1(k + 1, 4)]][2] - X[q[mod1(k + 1, 4)]][1] * X[q[k]][2] for k in 1:4); push!(Q, a > 0 ? q : reverse(q)); push!(et, s[4])
    end
    # extrusion: sustrato hacia abajo (mas fino arriba) y una fila por capa hacia arriba, con el giro de la pieza
    ns = M["capas_sustrato"]; e = M["espesor_sustrato"]; pes = [2.0^(ns - k) for k in 1:ns]; zs = -e .+ e .* [0; cumsum(pes) ./ sum(pes)]; hc = M["alto_capa"]
    nod = Dict{Tuple{Int,Int},Int}(); G = Vec{3,Float64}[]; cel = Hexahedron[]; seg = Int[]
    function nodo(k, j)                      # j <= ns: sustrato; j > ns: tope de la capa j - ns
        get!(nod, (k, j)) do
            z = j <= ns ? zs[j+1] : (j - ns) * hc; a = z > 0 ? p.giro * z : 0.0; x, y = X[k]; push!(G, Vec{3}((x * cosd(a) - y * sind(a), x * sind(a) + y * cosd(a), z))); length(G)
        end
    end
    pon(q, j, s) = (push!(cel, Hexahedron((nodo.(q, j - 1)..., nodo.(q, j)...))); push!(seg, s))
    for q in Q, j in 1:ns; pon(q, j, 0); end
    for k in 1:p.capas, (q, t) in zip(Q, et); t == 2 && pon(q, ns + k, k); end
    return Malla(Grid(cel, [Node(x) for x in G]), seg)
end
