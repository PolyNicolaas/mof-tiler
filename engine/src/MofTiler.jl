module MofTiler

using CrystalNets, PeriodicGraphs, Graphs, LinearAlgebra, StaticArrays

include("NaturalTiling.jl")
include("Embedding.jl")
include("SymmetricEmbedding.jl")
include("Export.jl")

export natural_tiling, signature, face_symbol, scene_dict, scene_json, tiling_cgd,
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

end
