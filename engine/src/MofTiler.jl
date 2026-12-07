module MofTiler

using CrystalNets, PeriodicGraphs, Graphs, LinearAlgebra, StaticArrays

include("NaturalTiling.jl")
include("Embedding.jl")
include("SymmetricEmbedding.jl")
include("Export.jl")
include("CrystalInput.jl")
using JSON3
include("CLI.jl")

export crystal_net, tile_crystal, natural_tiling, signature, face_symbol, scene_dict, scene_json, tiling_cgd,
       net_by_name, tile_net

"Look up a net by its RCSR / IZA name in the CrystalNets.jl archive."
function net_by_name(name::AbstractString)
    for (genome, names) in CrystalNets.CRYSTALNETS_ARCHIVE
        name in split(names, ", ") && return PeriodicGraph3D(genome)
    end
    error("net '$name' not found in the CrystalNets.jl archive")
end

"""
    tile_net(g; symmetric=true, depth=7) -> (result, cell, group)

Embed the net (symmetric webGavrog embedding if available, else relaxed
barycentric) and compute its natural tiling.
"""
function tile_net(g::PeriodicGraph3D; symmetric::Bool=true, depth::Int=7)
    group = ""
    if symmetric
        try
            pos, L, group = systre_embedding(g)
            return natural_tiling(g; depth, pos, cell=L), L, group
        catch err
            @warn "symmetric embedding unavailable, falling back to relaxed barycentric" err
        end
    end
    P = equilibrium(g)
    pos, L = relax_embedding(g, [V3(Float64.(P[:, i])) for i in 1:nv(g)])
    natural_tiling(g; depth, pos, cell=L), L, group
end

"""
    tile_crystal(path; clustering="SingleNodes", depth=7) -> (result, net::CrystalNetData, nets::Dict)

Natural tiling of the MOF in `path`. The tiling's topology is found on the
symmetric embedding of the crystal's own net (so it does not depend on how
distorted the real structure is), then the tiles are placed at the building
units' real positions, so tiles and atoms share one frame. If the symmetric
embedding gives no tiling, the crystal geometry itself is tried.
"""
function tile_crystal(path::AbstractString; clustering::AbstractString="SingleNodes", depth::Int=7)
    net = crystal_net(path; clustering)
    if !net.same_as_reported
        # our graph is not the net CrystalNets reports: tile the reported net, in its ideal frame
        m = match(r"(?::\s*|^)([a-z][a-z0-9\-]*)(?:,|\s|$)", net.name)
        g = m === nothing ? nothing : try net_by_name(m[1]) catch; nothing end
        if g !== nothing
            res, L, _ = tile_net(g; depth)
            push!(res.log, "the crystal's building units collapse to a different graph than the reported net ($(net.name)); tiles shown in the ideal frame, without atoms")
            nets = Dict("crystal" => net_dict(net.graph, net.pos, net.cell; types=net.types, name="from the structure"),
                        "ideal" => net_dict(g, res.pos, L; name=m[1]), "same_graph" => false)
            return res, CrystalNetData(g, true, res.pos, L, Symbol[], net.clustering, net.name), nets
        end
    end
    ideal, Lideal, group = tile_net(net.graph; depth)
    nets = Dict("crystal" => net_dict(net.graph, net.pos, net.cell; types=net.types, name="from the structure"),
                "ideal" => net_dict(net.graph, ideal.pos, Lideal; types=net.types, name=net.name), "same_graph" => true)
    if ideal.ok
        log = [ideal.log; "topology from the symmetric embedding$(isempty(group) ? "" : " ($group)"); tiles placed at the crystal's positions"]
        return TilingResult(ideal.graph, net.pos, ideal.rings, ideal.tiles, log, true), net, nets
    end
    res = natural_tiling(net.graph; depth, pos=net.pos, cell=net.cell)
    push!(res.log, "the symmetric embedding gave no tiling; used the crystal geometry (check this tiling)")
    res, net, nets
end


end
