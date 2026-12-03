# Export a tiling for viewers.
#
#   scene_json(res, cell)  -> JSON scene for the mof-tiler viewer (Cartesian)
#   tiling_cgd(res, cell)  -> Systre/3dt/webGavrog face-list TILING block (fractional)

using JSON3

"Tile classes up to translation, grouped into types by face symbol and size."
function tile_types(res::TilingResult)
    keys_ = map(res.tiles) do t
        V = Set{Tuple{Int,I3}}()
        for f in t.faces, (v, o) in res.rings[f.ring].verts; push!(V, (v, o + f.shift)); end
        (face_symbol(res.rings, t), length(V), length(t.faces))
    end
    uniq = sort(unique(keys_), by=k -> (-k[2], k[1]))     # biggest tiles first
    idx = Dict(k => i for (i, k) in enumerate(uniq))
    [idx[k] for k in keys_], uniq
end

function scene_dict(res::TilingResult, cell::AbstractMatrix; name::AbstractString="")
    L = Matrix{Float64}(cell)
    types, uniq = tile_types(res)
    cart(p) = L * p
    tiles = map(enumerate(res.tiles)) do (k, t)
        faces = map(t.faces) do f
            pts = ringpoints(res.pos, res.rings[f.ring], f.shift)
            # orient each face outward: side +1/-1 tells which side the tile is on
            pts = f.side == 1 ? reverse(pts) : pts
            [collect(cart(p)) for p in pts]
        end
        allp = reduce(vcat, faces)
        c = sum(allp) / length(allp)
        Dict("type" => types[k] - 1, "center" => c, "faces" => faces)   # 0-based for the viewer
    end
    counts = [count(==(i), types) for i in eachindex(uniq)]
    Dict(
        "format" => "mof-tiler-scene/1",
        "name" => name,
        "cell" => [L[:, 1], L[:, 2], L[:, 3]],
        "signature" => signature(res),
        "types" => [Dict("symbol" => u[1], "vertices" => u[2], "faces" => u[3], "count" => counts[i])
                    for (i, u) in enumerate(uniq)],
        "tiles" => tiles,
        "log" => res.log,
    )
end

scene_json(res, cell; kw...) = JSON3.write(scene_dict(res, cell; kw...))

function tiling_cgd(res::TilingResult, cell::AbstractMatrix; name::AbstractString="tiling")
    L = Matrix{Float64}(cell)
    a, b, c = norm(L[:, 1]), norm(L[:, 2]), norm(L[:, 3])
    ang(u, v) = acosd(clamp(dot(u, v) / (norm(u) * norm(v)), -1, 1))
    io = IOBuffer()
    println(io, "TILING")
    println(io, "  NAME ", name)
    println(io, "  GROUP P1")
    println(io, "  CELL ", join(round.([a, b, c, ang(L[:, 2], L[:, 3]), ang(L[:, 1], L[:, 3]), ang(L[:, 1], L[:, 2])]; digits=5), " "))
    for t in res.tiles
        println(io, "  TILE ", length(t.faces))
        for f in t.faces
            pts = ringpoints(res.pos, res.rings[f.ring], f.shift)
            println(io, "  FACE ", length(pts))
            for p in pts; println(io, "    ", join(round.(p; digits=5), " ")); end
        end
    end
    println(io, "END")
    String(take!(io))
end

"""
    net_dict(g, pos, cell; types) -> Dict

A net for the viewer: vertex positions (Cartesian, one cell), degrees, types and
edges as (i, j, cell shift). Vertex numbers are those of `g`, so two drawings of
the same graph can be matched vertex by vertex.
"""
function net_dict(g::PeriodicGraph3D, pos::Vector{V3}, cell::AbstractMatrix; types=Symbol[], name="")
    L = Matrix{Float64}(cell)
    Dict(
        "name" => name,
        "cell" => [L[:, 1], L[:, 2], L[:, 3]],
        "frac" => [collect(p) for p in pos],
        "degree" => [degree(g, v) for v in 1:nv(g)],
        "types" => isempty(types) ? fill("", nv(g)) : string.(types),
        "edges" => [[e.src - 1, e.dst.v - 1, collect(e.dst.ofs)] for e in edges(g)],   # 0-based for the viewer
    )
end
