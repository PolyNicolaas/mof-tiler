# Relaxed embeddings of periodic nets.
#
# The barycentric (equilibrium) placement is a good start but can be degenerate:
# rings that share an edge may lie on top of each other. We relax it in the
# spirit of Systre's relaxed embeddings: edges are pulled to unit length and
# non-bonded vertices closer than one edge length are pushed apart, while the
# cell shape is optimised too. The result is returned in fractional coordinates
# together with the cell matrix (columns = cell vectors, Cartesian).

using Optim

function pair_lists(g::PeriodicGraph3D, maxdist::Int=3)
    bonds = Tuple{Int,Int,I3}[]
    for e in edges(g)
        push!(bonds, (e.src, e.dst.v, I3(e.dst.ofs)))
    end
    # non-bonded pairs at graph distance 2..maxdist (BFS in the periodic graph)
    far = Set{Tuple{Int,Int,I3}}()
    for i in 1:nv(g)
        start = PeriodicVertex3D(i)
        seen = Dict(start => 0)
        frontier = [start]
        for d in 1:maxdist
            nxt = PeriodicVertex3D[]
            for x in frontier, y in neighbors(g, x)
                haskey(seen, y) && continue
                seen[y] = d; push!(nxt, y)
                if d >= 2
                    key = (i, y.v, I3(y.ofs))
                    (i < y.v || (i == y.v && Tuple(y.ofs) > (0, 0, 0))) && push!(far, key)
                end
            end
            frontier = nxt
        end
    end
    bonds, collect(far)
end

function unpack(x, n)
    f = reshape(x[1:3n], 3, n)
    L = [x[3n+1] x[3n+2] x[3n+4];
         0       x[3n+3] x[3n+5];
         0       0       x[3n+6]]
    f, L
end

function relax_embedding(g::PeriodicGraph3D, pos0::Vector{V3}; iters::Int=2000)
    n = nv(g)
    bonds, far = pair_lists(g)
    # start: scale so the mean bond length is 1
    f0 = reduce(hcat, pos0)
    blen = [norm(f0[:, j] + Vector(o) - f0[:, i]) for (i, j, o) in bonds]
    s = 1 / max(sum(blen) / length(blen), 1e-6)
    x0 = vcat(vec(f0), [s, 0.0, s, 0.0, 0.0, s])
    f0m = f0
    # energy and exact gradient (bonds to unit length, soft repulsion of
    # non-bonded pairs closer than 1, translation gauge, anti-collapse term)
    function fg!(F, G, x)
        f, L = unpack(x, n)
        E = 0.0
        gf = zeros(3, n); gL = zeros(3, 3)
        @inbounds for (i, j, o) in bonds
            u = f[:, j] .+ o .- f[:, i]; d = L * u; r2 = dot(d, d)
            E += (r2 - 1)^2
            gd = 4 * (r2 - 1) .* d
            gu = L' * gd
            gf[:, j] .+= gu; gf[:, i] .-= gu
            gL .+= gd * u'
        end
        @inbounds for (i, j, o) in far
            u = f[:, j] .+ o .- f[:, i]; d = L * u; r2 = dot(d, d)
            r2 >= 1 && continue
            E += 0.5 * (1 - r2)^2
            gd = -2 * (1 - r2) .* d
            gu = L' * gd
            gf[:, j] .+= gu; gf[:, i] .-= gu
            gL .+= gd * u'
        end
        dv = f[:, 1] .- f0m[:, 1]
        E += sum(abs2, dv); gf[:, 1] .+= 2 .* dv
        V = L[1, 1] * L[2, 2] * L[3, 3]; aV = abs(V)
        E += 1e-3 / (aV + 1e-6)
        dEdV = -1e-3 / (aV + 1e-6)^2 * sign(V)
        gL[1, 1] += dEdV * L[2, 2] * L[3, 3]; gL[2, 2] += dEdV * L[1, 1] * L[3, 3]; gL[3, 3] += dEdV * L[1, 1] * L[2, 2]
        if G !== nothing
            G[1:3n] .= vec(gf)
            G[3n+1] = gL[1, 1]; G[3n+2] = gL[1, 2]; G[3n+3] = gL[2, 2]
            G[3n+4] = gL[1, 3]; G[3n+5] = gL[2, 3]; G[3n+6] = gL[3, 3]
        end
        F === nothing ? nothing : E
    end
    res = optimize(x -> fg!(true, nothing, x), (G, x) -> fg!(nothing, G, x), x0, LBFGS(),
                   Optim.Options(iterations=iters, g_tol=1e-8))
    f, L = unpack(Optim.minimizer(res), n)
    [V3(f[:, i]) for i in 1:n], Matrix{Float64}(L)
end
