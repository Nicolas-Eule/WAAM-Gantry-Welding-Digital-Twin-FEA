# Gradiente conjugado con precondicionador diagonal por bloques (1×1 térmico, 3×3 mecánico).
# Las matrices son simétricas definidas positivas en los dos problemas. No requiere librerías externas.

function invertir_bloques(A::SparseMatrixCSC, nb)
    n = size(A, 1) ÷ nb; B = zeros(nb, nb, n); rv, nz = rowvals(A), nonzeros(A)
    for j in 1:size(A, 2)
        b = (j - 1) ÷ nb; c = j - b * nb
        for p in nzrange(A, j)
            i = rv[p]; (i - 1) ÷ nb == b && (B[i-b*nb, c, b+1] = nz[p])
        end
    end
    for k in 1:n; B[:, :, k] = inv(B[:, :, k]); end
    return B
end

function precond!(z, B, r)
    nb = size(B, 1)
    @inbounds for k in 1:size(B, 3), i in 1:nb
        s = 0.0; for j in 1:nb; s += B[i, j, k] * r[(k-1)*nb+j]; end
        z[(k-1)*nb+i] = s
    end
    return z
end

"Producto con A simétrica en CSC (recorre columnas como filas: sin escrituras dispersas)."
function mulsim!(y, A, x)
    rv, nz = rowvals(A), nonzeros(A)
    Threads.@threads for j in 1:size(A, 2)
        s = 0.0
        @inbounds for p in nzrange(A, j); s += nz[p] * x[rv[p]]; end
        y[j] = s
    end
    return y
end

function pcg!(x, A, b, nb; tol=1e-8, maxit=5000)
    B = invertir_bloques(A, nb); r = b - mulsim!(similar(b), A, x); z = similar(r); precond!(z, B, r)
    p = copy(z); Ap = similar(p); rz = dot(r, z); n0 = max(norm(b), 1e-30)
    for it in 1:maxit
        norm(r) <= tol * n0 && return it
        mulsim!(Ap, A, p); a = rz / dot(p, Ap)
        @. x += a * p; @. r -= a * Ap
        precond!(z, B, r); rn = dot(r, z); beta = rn / rz; rz = rn; @. p = z + beta * p
    end
    error("El gradiente conjugado no convergió")
end
