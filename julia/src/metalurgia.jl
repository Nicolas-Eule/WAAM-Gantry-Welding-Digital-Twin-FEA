# Oxido entre capas, microestructura y propiedades locales. Ecuaciones y fuentes en el README, seccion 5.

"""
Oxido que queda en cada interfaz. a: fraccion de la superficie cubierta antes de soldar encima.
La grata retira eta; del resto, el bano lleva flota a la superficie siguiente y (1 - flota) queda atrapado.
"""
function oxido(A0, eta, flota, capas)
    a = A0; d = zeros(capas)                         # d[k]: interfaz entre la capa k-1 y la k; la primera va sobre sustrato limpio
    for k in 2:capas; r = (1 - eta) * a; d[k] = (1 - flota) * r; a = min(1.0, A0 + flota * r); end
    return d
end
"Interfaz de espesor relativo f con union parcial (1 - d), en serie con el metal sano."
serie(d, f=0.1) = 1 / ((1 - f) + f / max(1 - d, 1e-3))

"Grano ferritico [um] segun el tiempo de enfriamiento t8/5 [s]. Ley de potencia que pasa por 7 um a 10 s; exponente 0,5."
grano(t85) = D_REF * sqrt(t85 / 10)
const D_REF = 7.0
const K_HP = 17.4                                    # MPa mm^(1/2), Hall-Petch para aceros C-Mn (Pickering)
"Fluencia [MPa] por Hall-Petch respecto al valor del material en el grano de referencia."
hall_petch(sy20, d) = sy20 + K_HP * ((d / 1000)^(-0.5) - (D_REF / 1000)^(-0.5))
dureza(sy) = (sy + 90.7) / 2.876                     # Pavlina y Van Tyne (2008), aceros
rotura(HV) = -99.8 + 3.734HV
"Limite de fatiga [MPa] con un defecto interno de lado raiz(area) en um (Murakami), sin pasar del limite del material sano 1,6 HV."
fatiga(HV, lado) = min(1.6HV, 1.56 * (HV + 120) / lado^(1 / 6))

struct Metal
    HV::Vector{Float64}; sy::Vector{Float64}; su::Vector{Float64}; micro::Vector{Float64}     # por celda; micro: grano o brazo dendritico [um]
end
function metalurgia(m::Material, t85, Rs)
    n = length(t85); HV = zeros(n); sy = fill(m.sy20, n); su = fill(m.su20, n); mic = zeros(n)
    for c in 1:n
        if m.d["familia"] == "acero"
            mic[c] = grano(clamp(t85[c], 1.0, 200.0)); sy[c] = hall_petch(m.sy20, mic[c]); HV[c] = dureza(sy[c]); su[c] = rotura(HV[c])
        else
            HV[c] = m.su20 / 3.3; A, k = m.d["dendrita"]; mic[c] = A * max(Rs[c], 0.1)^(-k)
        end
    end
    return Metal(HV, sy, su, mic)
end
