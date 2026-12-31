function leer(mat="ER70S-6")
    par = TOML.parsefile(joinpath(RAIZ, "parametros", "analisis.toml")); M = TOML.parsefile(joinpath(RAIZ, "parametros", "materiales.toml"))
    haskey(M, mat) || error("Material desconocido: $mat. Opciones: $(join(sort(collect(keys(M))), ", "))"); return par, Material(mat, M[mat])
end
a_nodos(th, T) = (Tn = zeros(getnnodes(th.malla.grid)); for c in 1:getncells(th.malla.grid), (i, n) in enumerate(th.malla.grid.cells[c].nodes); Tn[n] = T[th.vertices[c][i]]; end; Tn)

"Desplazamiento inicial de los nodos nuevos: el del nodo ya depositado mas cercano."
function heredar!(me, u, usado, nuevas)
    g = me.malla.grid; X = [n.x for n in g.nodes]
    for c in nuevas
        nod = g.cells[c].nodes; for i in 1:4; a, b = nod[i], nod[i+4]; usado[b] || (u[me.nodo_dof[:, b]] = u[me.nodo_dof[:, a]]); end
    end
    for c in nuevas, n in g.cells[c].nodes; usado[n] = true; end
end
"Rango del desplazamiento vertical de la base respecto al plano de minimos cuadrados."
function alabeo(me, u)
    g = me.malla.grid; z = minimum(n.x[3] for n in g.nodes); ns = findall(n -> abs(n.x[3] - z) < 1e-6, g.nodes); w = [u[me.nodo_dof[3, n]] for n in ns]
    A = [k == 1 ? 1.0 : g.nodes[n].x[k-1] for n in ns, k in 1:3]; r = w - A * (A \ w); return maximum(r) - minimum(r)
end
"""
Tension y deformacion del deposito. `estados`: temperatura nodal y celdas nuevas al cerrar cada capa.
Las celdas nuevas quedan sin esfuerzo a la temperatura de recocido y se contraen desde ahi en cuatro escalones.
Si un escalon no converge, se parte a la mitad junto con el cambio de temperatura.
"""
function depositar!(me, u, estados, activa, fijos, usado)
    g = me.malla.grid; nq = getnquadpoints(me.cv); m = me.mat; eT(T) = eps_termica(m, T); T0 = copy(estados[1][1]); activa = copy(activa); cortes = 0
    for (Tn, pend) in estados
        for c in pend, n in g.cells[c].nodes; usado[n] || (T0[n] = Tn[n]); end      # nodos nuevos: no tienen historia
        activa[pend] .= true; heredar!(me, u, usado, pend); u0 = copy(u); hecho = 0.0; fT = 0.0      # fT: fraccion aplicada del cambio de temperatura
        metas = isempty(pend) ? [(1.0, 1.0)] : [(1.0, 1.0), (0.55, 1.0), (0.25, 1.0), (0.05, 1.0)]    # pila: (escalon, fraccion de temperatura)
        while !isempty(metas)
            esc, f = metas[end]; Ti = T0 .+ f .* (Tn .- T0)
            for c in pend
                d_ = celldofs(me.dh, c); reinit!(me.cv, getcoordinates(g, c)); Tm = sum(Ti[n] for n in g.cells[c].nodes) / 8
                for q in 1:nq; e = zero(Sim3); for k in 1:24; e += shape_symmetric_gradient(me.cv, q, k) * u0[d_[k]]; end; me.ref[q, c] = e - (eT(Tm) + esc * (eT(m.Trec) - eT(Tm))) * _I2; end
            end
            if equilibrio!(me, u, Ti, activa, fijos)[1] > 0; aceptar!(me, activa); hecho, fT = pop!(metas)
            else
                cortes += 1; esc - hecho + f - fT < 1e-3 && error("El equilibrio mecanico no converge"); push!(metas, ((hecho + esc) / 2, (fT + f) / 2))
            end
        end
        T0 .= Tn
    end
    cortes > 0 && println("  mecanica: ", cortes, " incrementos partidos"); return u
end
media(v) = isempty(v) ? 0.0 : sum(v) / length(v)
celda(th, T, c) = sum(T[d] for d in th.vertices[c]) / 8

"""
Simula una pieza. `limpia`: usa la trayectoria con la rutina de limpieza y el metal cepillado.
Devuelve la historia termica, la microestructura, la tension residual, el alabeo y la carga admisible.
"""
function simular(nombre; limpia::Bool, mat="ER70S-6", eficacia=nothing, salida=joinpath(RAIZ, "resultados"), cuadros_cada=8, mecanica=true, verbose=true, tamano=nothing, dt_arco=nothing, sufijo="", registro=nothing)
    par, m = leer(mat); reloj = time(); tamano === nothing || (par["malla"]["tamano"] = tamano); dt_arco === nothing || (par["numerico"]["dt_arco"] = dt_arco); M, Pr, L = par["malla"], par["proceso"], par["limpieza"]; hc = M["alto_capa"]; mkpath(salida)
    et = "$(nombre)_$(mat)_$(limpia ? "con" : "sin")$sufijo"; base = joinpath(salida, et); p = pieza(nombre, M["ancho_cordon"]); malla = mallar(p, par, joinpath(salida, nombre * "_$(mat)$(limpia)$sufijo")); g = malla.grid; nc = getncells(g)
    T_, medio = remuestrear(leer_trayectoria(joinpath(RAIZ, "trayectorias", "$(nombre)_$(limpia ? "con" : "sin")_limpieza.csv"), hc), par["numerico"]["dt_arco"]); nace = calendario(malla, T_, medio)
    eta = limpia ? something(eficacia, L["eficacia"]) : 0.0; d = oxido(m.d["A0"], eta, L["flota"], p.capas); dc = [s == 0 ? 0.0 : d[s] for s in malla.seg]
    par["frontera"]["emisividad"] = limpia ? m.d["emis_limpia"] : m.d["emis_oxido"]
    th = Termico(malla, par; mat=m); th.fk .= serie.(dc); T = fill(Float64(Pr["T_ambiente"]), ndofs(th.dh)); activa = malla.seg .== 0
    me = mecanica ? Mecanico(malla, m) : nothing; u = mecanica ? zeros(ndofs(me.dh)) : Float64[]; usado = falses(getnnodes(g)); for c in findall(activa), n in g.cells[c].nodes; usado[n] = true; end
    mecanica && (me.fE .= serie.(dc); me.fs .= 1 .- dc)
    X = [n.x for n in g.nodes]; z0 = minimum(x[3] for x in X); xm = maximum(x[1] for x in X); ym = maximum(x[2] for x in X)
    esq = [n for n in eachindex(X) if X[n][3] < z0 + 1e-6 && abs(X[n][1]) > xm - 16 && abs(X[n][2]) > ym - 16]; fijos = mecanica ? vec([me.nodo_dof[k, n] for k in 1:3, n in esq]) : Int[]     # bridas en las esquinas
    pz = findall(>(0), malla.seg); t = 0.0; Ein = 0.0; Eout = 0.0
    Tc = [celda(th, T, c) for c in 1:nc]; Tpico = zeros(nc); t8 = fill(NaN, nc); t85 = fill(NaN, nc); Rs = fill(NaN, nc); Tsol = m.d["T_solidus"]
    hist = NamedTuple[]; cuadros = Tuple{Float64,Vector{Float32},Int}[]; nac = Int[]; interpase = fill(NaN, p.capas); esperas = zeros(p.capas); paso_n = 0; capa = 0; pend = Int[]
    function avanzar(dt, fu)
        it, qi, qo = paso!(th, T, activa, dt, fu)
        if it == 0; dt < 1e-3 && error("El paso termico no converge en t = $t s"); avanzar(dt / 2, fu); return avanzar(dt / 2, fu); end
        for c in pz
            activa[c] || continue; a = Tc[c]; b = celda(th, T, c); Tpico[c] = max(Tpico[c], b)
            b < a && a >= Tsol > b && (Rs[c] = (a - b) / dt)
            b < a && a >= 800 > b && (t8[c] = t + dt * (a - 800) / (a - b)); b < a && a >= 500 > b && !isnan(t8[c]) && (t85[c] = t + dt * (a - 500) / (a - b) - t8[c]; t8[c] = NaN); Tc[c] = b
        end
        registro === nothing || (push!(registro[:pasos], (; dt, fu, nuevas=copy(nac))); empty!(nac))
        t += dt; Ein += qi * dt; Eout += qo * dt; paso_n += 1; act = maximum(T[dd] for c in findall(activa) for dd in th.vertices[c])
        push!(hist, (; t, capa, Tmax=act, Tcapa=capa == 0 ? T[1] : media([Tc[c] for c in pz if malla.seg[c] == capa && activa[c]]), arco=fu !== nothing))
        paso_n % cuadros_cada == 0 && push!(cuadros, (t, Float32.(a_nodos(th, T)), count(activa))); return nothing
    end
    function enfriar(dur, meta)                       # dur fija, o hasta que la ultima capa baje a la meta
        t0 = t; dt = 0.8; Tcap() = maximum(Tc[c] for c in pz if malla.seg[c] == capa && activa[c]; init=0.0)
        while true
            r = dur - (t - t0); (r <= 1e-9 || (meta > 0 && Tcap() <= meta)) && break; avanzar(min(dt, r), nothing); dt = min(1.4dt, max(4.0, 0.12dur))
        end
        return t - t0
    end
    # La mecanica no altera la temperatura: se guardan los campos al cerrar cada capa y se resuelve despues
    estados = Tuple{Vector{Float64},Vector{Int}}[]
    verbose && @printf("%s: %d celdas, %d nodos, %d capas\n", et, nc, getnnodes(g), p.capas); ia = 0; vistos = falses(nc)
    cerrar_capa() = isempty(pend) || (push!(estados, (a_nodos(th, T), copy(pend))); empty!(pend); registro === nothing || push!(registro[:cierres], length(registro[:pasos])))
    for (i, s) in enumerate(T_)
        if s.tipo == :arco
            ia += 1
            if s.capa != capa; cerrar_capa(); capa > 0 && (interpase[s.capa] = mean(Tc[c] for c in pz if malla.seg[c] == capa)); capa = s.capa; end
            nu = findall(==(i), nace); isempty(nu) || (nacer!(th, T, activa, nu); append!(pend, nu); registro === nothing || append!(nac, nu); for c in nu; Tc[c] = celda(th, T, c); end)
            q = medio[ia]; Lg = max(hypot((s.b .- s.a)...), 1e-6); dir = (s.b .- s.a) ./ Lg; avanzar(s.dt, Fuente(q[1], q[2], s.capa * hc, dir[1], dir[2], m.Q))
        elseif s.tipo == :crater; s.dt > 0 && avanzar(s.dt, nothing)
        elseif s.tipo == :espera; esperas[max(capa, 1)] += s.hasta > 0 ? enfriar(Pr["espera_max"], Pr["T_limpieza"]) : enfriar(s.dt, 0.0)
        elseif s.dt > 0; enfriar(s.dt, 0.0); s.tipo == :grata && (esperas[capa] += s.dt); end
    end
    cerrar_capa(); all(activa) || error("Quedaron celdas sin depositar"); tfab = t; enfriar(Pr["enfriamiento_final"], Pr["T_ambiente"] + 3)
    H0 = energia(th, T, activa); res = Dict{String,Any}("pieza" => p.titulo, "material" => mat, "limpieza" => limpia, "celdas" => nc, "nodos" => getnnodes(g), "capas" => p.capas, "t_fabricacion_min" => tfab / 60,
        "espera_total_min" => sum(esperas) / 60, "error_energia" => abs(Ein - Eout - H0) / Ein, "interpase_max" => maximum(filter(!isnan, interpase)), "interpase_media" => mean(filter(!isnan, interpase)), "T_pico" => maximum(Tpico))
    # celdas que nunca cruzan 800 C enfriandose (no ocurre con estos parametros en el acero) toman la mediana de la pieza
    lleno(v) = (md = median(filter(!isnan, v[pz])); [isnan(x) ? md : x for x in v]); t85m = any(!isnan, t85[pz]) ? lleno(t85) : fill(NaN, nc); Rm = any(!isnan, Rs[pz]) ? lleno(Rs) : fill(10.0, nc)
    mt = metalurgia(m, t85m, Rm); syef = mt.sy .* (1 .- dc); suef = mt.su .* (1 .- dc); lado = limpia ? 10.0 : m.d["isla_um"]
    res["dureza_media"] = mean(mt.HV[pz]); res["dureza_min"] = minimum(mt.HV[pz]); res["dureza_max"] = maximum(mt.HV[pz]); m.d["familia"] == "acero" && (res["t85_media"] = mean(t85m[pz])); res["micro_um"] = mean(mt.micro[pz])
    res["oxido_interfaz"] = maximum(d); res["fluencia_media"] = mean(mt.sy[pz]); res["fluencia_efectiva"] = mean(syef[pz]); res["rotura_efectiva"] = mean(suef[pz]); res["fatiga"] = fatiga(mean(mt.HV[pz]), m.d["A0"] == 0 ? 10.0 : lado)
    res["F_lim_kN"] = carga_limite(malla, syef, p.capas)[1] / 1000; res["F_rot_kN"] = carga_limite(malla, suef, p.capas)[1] / 1000
    campos = Dict{String,Vector{Float64}}("Tpico" => Tpico, "HV" => mt.HV, "micro" => mt.micro, "sy" => syef, "oxido" => dc); m.d["familia"] == "acero" && (campos["t85"] = t85m)
    if mecanica
        push!(estados, (a_nodos(th, T), Int[])); depositar!(me, u, estados, malla.seg .== 0, fijos, usado); vm = [vonmises(sum(me.sig[:, c]) / size(me.sig, 1)) for c in 1:nc]; ub = copy(u); empty!(fijos)                                          # frio y sujeto; despues se sueltan las bridas
        x3 = [argmin([norm(x - Vec{3}((sx * xm, sy * ym, z0))) for x in X]) for (sx, sy) in ((-1, -1), (1, -1), (-1, 1))]; append!(fijos, me.nodo_dof[:, x3[1]], me.nodo_dof[2:3, x3[2]], me.nodo_dof[3:3, x3[3]])
        equilibrio!(me, u, a_nodos(th, T), activa, fijos)[1] > 0 || error("No se alcanzo el equilibrio al soltar las bridas"); aceptar!(me, activa); vm = [vonmises(sum(me.sig[:, c]) / size(me.sig, 1)) for c in 1:nc]
        w0 = alabeo(me, u); quitar_rigido!(me, u, findall(x -> x[3] < z0 + 1e-6, X)); ures = [norm(u[me.nodo_dof[:, n]]) for n in 1:getnnodes(g)]
        res["alabeo_mm"] = w0; res["desplazamiento_max_mm"] = maximum(ures[n] for c in pz for n in g.cells[c].nodes); res["residual_media"] = mean(vm[pz]); res["residual_p95"] = quantile(vm[pz], 0.95); campos["residual"] = vm
        E = [m.E20 * serie(dc[c]) for c in 1:nc]; sv = servicio(me, E, par)
        for (nm, v) in sv; q = vonmises.(v.S); res["F_adm_$(nm)_kN"] = carga_admisible(q, syef, pz, v.F) / 1000; res["rigidez_$(nm)_kN_mm"] = v.rigidez / 1000; campos["vm_$nm"] = q; end
    end
    # misma historia termica, pero con el oxido sin retirar: separa el efecto del cepillado del efecto de la espera
    if limpia && mecanica
        d0 = oxido(m.d["A0"], 0.0, L["flota"], p.capas); s0 = [s == 0 ? mt.sy[c] : mt.sy[c] * (1 - d0[s]) for (c, s) in enumerate(malla.seg)]
        res["F_lim_solo_espera_kN"] = carga_limite(malla, s0, p.capas)[1] / 1000; res["fluencia_solo_espera"] = mean(s0[pz])
    end
    registro === nothing || merge!(registro, Dict(:malla => malla, :mat => m, :par => par, :fE => serie.(dc), :fs => 1 .- dc, :estados => estados, :bridas => esq, :iso => x3, :u => copy(u), :sig => [sum(me.sig[:, c]) / size(me.sig, 1) for c in 1:nc], :res => res, :th => th, :lateral => sv["lateral"]))
    res["segundos_calculo"] = time() - reloj; open(io -> TOML.print(io, res; sorted=true), base * ".toml", "w"); orden = sortperm([nace[c] for c in 1:nc])
    guardar(base, malla, campos, cuadros, nace, T_, hist, mecanica ? me : nothing, u)
    verbose && @printf("  %.0f min, interpase max %.0f C, HV %.0f, fluencia ef. %.0f MPa, alabeo %.2f mm, residual %.0f MPa, F traccion %.1f kN, error energia %.1e, %.0f s\n", tfab / 60, res["interpase_max"], res["dureza_media"], res["fluencia_efectiva"], get(res, "alabeo_mm", NaN), get(res, "residual_media", NaN), get(res, "F_adm_traccion_kN", NaN), res["error_energia"], res["segundos_calculo"])
    return res
end
