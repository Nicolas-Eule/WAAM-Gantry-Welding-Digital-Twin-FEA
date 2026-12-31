# Resultados: <base>.toml (cifras), <base>_historia.csv, <base>_campos.msh (se abre en Gmsh) y <base>_cuadros.bin (animacion).
function guardar(base, malla, campos, cuadros, nace, T_, hist, me, u)
    g = malla.grid; nc = getncells(g)
    open(base * "_historia.csv", "w") do io; println(io, "t_s,capa,Tmax_C,Tcapa_C,arco"); for h in hist; @printf(io, "%.2f,%d,%.1f,%.1f,%d\n", h.t, h.capa, h.Tmax, h.Tcapa, h.arco); end; end
    open(base * "_campos.msh", "w") do io
        println(io, "\$MeshFormat\n2.2 0 8\n\$EndMeshFormat\n\$Nodes\n", getnnodes(g)); for (i, n) in enumerate(g.nodes); @printf(io, "%d %.6g %.6g %.6g\n", i, n.x...); end
        println(io, "\$EndNodes\n\$Elements\n", nc); for (c, e) in enumerate(g.cells); println(io, "$c 5 2 $(malla.seg[c] + 1) $(malla.seg[c] + 1) ", join(e.nodes, " ")); end; println(io, "\$EndElements")
        for k in sort(collect(keys(campos))); println(io, "\$ElementData\n1\n\"$k\"\n1\n0.0\n3\n0\n1\n$nc"); for c in 1:nc; v = campos[k][c]; @printf(io, "%d %.5g\n", c, isnan(v) ? 0.0 : v); end; println(io, "\$EndElementData"); end
        if me !== nothing; println(io, "\$NodeData\n1\n\"desplazamiento\"\n1\n0.0\n3\n0\n3\n$(getnnodes(g))"); for n in 1:getnnodes(g); @printf(io, "%d %.5g %.5g %.5g\n", n, u[me.nodo_dof[1, n]], u[me.nodo_dof[2, n]], u[me.nodo_dof[3, n]]); end; println(io, "\$EndNodeData"); end
    end
    # cuadros: numero de nodos, celdas y cuadros; orden de nacimiento por celda; y por cuadro el tiempo, las celdas activas y T en los nodos
    ord = zeros(Int32, nc); nac = [malla.seg[c] == 0 ? 0 : nace[c] for c in 1:nc]; for (k, c) in enumerate(sortperm(nac; alg=MergeSort)); ord[c] = k; end
    open(base * "_cuadros.bin", "w") do io; write(io, Int32[getnnodes(g), nc, length(cuadros)], ord); for (t, T, n) in cuadros; write(io, Float32(t), Int32(n), T); end; end
end
