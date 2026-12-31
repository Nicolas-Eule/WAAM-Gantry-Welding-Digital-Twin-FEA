# Material a partir de parametros/materiales.toml. El calor latente entra en la entalpia, no como pico de cp.
struct Material
    clave::String
    H::Vector{Float64}          # entalpia volumetrica [J/mm3], tabulada cada 1 C desde T0
    T0::Float64
    k::Vector{Float64}          # conductividad [W/mmK], misma tabla
    E20::Float64; nu::Float64; sy20::Float64; su20::Float64
    Hrel::Float64; Trec::Float64
    Tt::Vector{Float64}; kE::Vector{Float64}; kS::Vector{Float64}
    alfa::NTuple{2,Float64}     # coeficiente medio de dilatacion a 20 C y a Trec [1/K]
    Q::Float64                  # potencia absorbida [W]
    d::Dict{String,Any}
end

function Material(clave::String, m::Dict)
    rho = m["densidad"] * 1e-9; L = m["calor_latente"] * 1e3; Ts, Tl = m["T_solidus"], m["T_liquidus"]
    T0, Tmax = -1500.0, 6000.0; H = zeros(Int(Tmax - T0) + 1); f(v) = Float64.(v); X, C, Kt = f(m["T_prop"]), f(m["cp_tab"]), f(m["k_tab"])
    for i in 2:length(H)
        a = T0 + i - 2; fl = clamp((a + 1 - Ts) / (Tl - Ts), 0, 1) - clamp((a - Ts) / (Tl - Ts), 0, 1)
        H[i] = H[i-1] + rho * (interp(a + 0.5, X, C) + L * fl)
    end
    k = [1e-3 * interp(T, X, Kt) * (1 + clamp((T - Ts) / (Tl - Ts), 0, 1)) for T in T0:Tmax]          # el liquido conduce el doble: conveccion en el bano
    return Material(clave, H, T0, k, m["E20"], m["nu"], m["sy20"], m["su20"], 0.01, m["T_recocido"], f(m["T_tab"]), f(m["kE"]), f(m["kS"]),
                    (m["alfa"][1] * 1e-6, m["alfa"][2] * 1e-6), m["V"] * m["I"] * m["eficiencia"], m)
end

"Entalpia y su derivada (capacidad aparente consistente con la tabla)."
@inline function entalpia(m::Material, T)
    s = clamp(T - m.T0, 0.0, length(m.H) - 1.001); i = floor(Int, s) + 1; dH = m.H[i+1] - m.H[i]
    return m.H[i] + dH * (T - m.T0 - (i - 1)), dH
end
@inline function conductividad(m::Material, T)
    s = clamp(T - m.T0, 0.0, length(m.k) - 1.001); i = floor(Int, s) + 1
    return m.k[i] + (m.k[i+1] - m.k[i]) * (s - (i - 1))
end
@inline modulo_E(m::Material, T) = m.E20 * interp(T, m.Tt, m.kE)
@inline fluencia(m::Material, T) = m.sy20 * interp(T, m.Tt, m.kS)
@inline function eps_termica(m::Material, T)
    t = clamp(T, 20.0, m.Trec); return (m.alfa[1] + (m.alfa[2] - m.alfa[1]) * (t - 20) / (m.Trec - 20)) * (t - 20)
end
