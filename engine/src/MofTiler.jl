module MofTiler

using CrystalNets, PeriodicGraphs, Graphs, LinearAlgebra, StaticArrays

include("NaturalTiling.jl")
include("Embedding.jl")
include("SymmetricEmbedding.jl")
include("Export.jl")
include("CrystalInput.jl")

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
    tile_crystal(path; clustering="SingleNodes", depth=7) -> (result, net::CrystalNetData)

Natural tiling of the MOF in `path`, with tile vertices at the building units'
real positions, so tiles and atoms share one frame.
"""
function tile_crystal(path::AbstractString; clustering::AbstractString="SingleNodes", depth::Int=7)
    net = crystal_net(path; clustering)
    res = natural_tiling(net.graph; depth, pos=net.pos, cell=net.cell)
    if !res.ok
        # real geometry can be too distorted for the face-ordering step: fall back to the
        # symmetric embedding, which has the same topology (tiles are then in the ideal frame)
        alt, L, _ = tile_net(net.graph; depth)
        push!(alt.log, "tiles placed in the ideal (symmetric) frame: the crystal geometry did not give a valid tiling")
        return alt, CrystalNetData(net.graph, alt.pos, L, net.types, net.clustering, net.name)
    end
    res, net
end

end
