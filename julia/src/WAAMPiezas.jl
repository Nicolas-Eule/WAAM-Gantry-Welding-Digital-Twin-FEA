"""
Analisis de las piezas de ejemplo de DT-WAAM: malla con Gmsh, termica, metalurgia, tension residual y resistencia.
Cada pieza se calcula dos veces, sin y con la rutina de limpieza, sobre la trayectoria que genera la aplicacion.
"""
module WAAMPiezas
using Ferrite, LinearAlgebra, Printf, SparseArrays, Statistics, TOML
const RAIZ = normpath(joinpath(@__DIR__, ".."))
num(x) = convert(Float64, x)::Float64
interp(x, X, Y) = x <= X[1] ? Y[1] : x >= X[end] ? Y[end] : (i = searchsortedlast(X, x); Y[i] + (Y[i+1] - Y[i]) * (x - X[i]) / (X[i+1] - X[i]))
include("material.jl"); include("lineal.jl"); include("piezas.jl"); include("termico.jl"); include("mecanico.jl")
include("trayectoria.jl"); include("metalurgia.jl"); include("servicio.jl"); include("simular.jl"); include("salida.jl")
export leer, simular, analizar, PIEZAS
end
