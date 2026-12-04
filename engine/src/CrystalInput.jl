# From a (cleaned) CIF to the underlying net, in the crystal's own frame.
#
# CrystalNets.jl reads the file, guesses bonds, groups atoms into building units
# (metal clusters and organic linkers) and collapses each unit to one vertex at
# its centroid (`collapse_clusters`). We take that graph and its real positions,
# remove 2-connected vertices (they only split an edge) and dangling ones, and
# keep where each removed vertex was so an edge can still be drawn through it.

import CrystalNets: parse_chemfile, separate_components, collapse_clusters, Options, Crystal, topological_genome, determine_topology
using CrystalNets: StructureType, Clustering, Bonding

struct CrystalNetData
    graph::PeriodicGraph3D      # the net built from the crystal (vertices at real centroids)
    same_as_reported::Bool      # true if `graph` is the net CrystalNets reports (`name`)
    pos::Vector{V3}             # fractional, in the crystal's cell
    cell::Matrix{Float64}       # columns a, b, c (Å)
    types::Vector{Symbol}
    clustering::String
    name::String                # topology name from CrystalNets, if known
end

const CLUSTERINGS = Dict("SingleNodes" => Clustering.SingleNodes, "AllNodes" => Clustering.AllNodes,
                         "Standard" => Clustering.Standard, "PE" => Clustering.PE, "PEM" => Clustering.PEM)

"Collapse vertices of degree 2 (and remove degree 1) until every vertex branches."
function simplify_net(g::PeriodicGraph3D, pos::Vector{V3})
    E = Set{Tuple{Int,Int,I3}}()
    canon(a, b, o) = (a < b || (a == b && Tuple(o) > (0, 0, 0))) ? (a, b, o) : (b, a, -o)
    for e in edges(g); push!(E, canon(e.src, e.dst.v, I3(e.dst.ofs))); end
    alive = trues(nv(g))
    changed = true
    while changed
        changed = false
        for v in 1:nv(g)
            alive[v] || continue
            nb = [(b, o) for (a, b, o) in E if a == v]
            append!(nb, [(a, -o) for (a, b, o) in E if b == v && !(a == v)])
            if length(nb) <= 1
                filter!(e -> e[1] != v && e[2] != v, E); alive[v] = false; changed = true
            elseif length(nb) == 2
                (x, ox), (y, oy) = nb
                (x == v || y == v) && continue                  # a loop through itself: keep
                filter!(e -> e[1] != v && e[2] != v, E)
                push!(E, canon(x, y, oy - ox)); alive[v] = false; changed = true
            end
        end
    end
    keep = findall(alive)
    idx = Dict(v => i for (i, v) in enumerate(keep))
    edges_ = [PeriodicEdge3D(idx[a], idx[b], o) for (a, b, o) in E if haskey(idx, a) && haskey(idx, b) && !(a == b && o == I3(0, 0, 0))]
    PeriodicGraph3D(length(keep), edges_), pos[keep], keep
end

"Bonds written by the mof-tiler app (the ones the user saw) are used as they are; otherwise CrystalNets guesses."
default_bonding(path) = occursin("# bonds: mof-tiler", read(path, String)) ? Bonding.Input : Bonding.Guess

"Collapsed framework for one bonding mode: (crystal, graph, number of dangling vertices)."
function collapsed_framework(path, clustering, bonding)
    opts = Options(; structure=StructureType.MOF, clusterings=[CLUSTERINGS[clustering]], bonding,
                   name=splitext(basename(path))[1])
    c = parse_chemfile(path, opts)
    comps = separate_components(c)
    isempty(comps[3]) && error("no 3-periodic framework found (check the clean-up)")
    length(comps[3]) > 1 && @warn "$(length(comps[3])) interpenetrating frameworks; using the first"
    comp, _ = first(comps[3])
    cr = first(collapse_clusters(Crystal(comp; name=opts.name)))
    g0 = PeriodicGraph3D(cr.pge.g)
    cr, g0, count(v -> degree(g0, v) == 1, vertices(g0))
end

has_bond_loop(path) = occursin(r"(?m)^\s*_geom_bond_atom_site_label_1", read(path, String))

"""
    crystal_net(path; clustering="SingleNodes") -> CrystalNetData

The underlying net of the MOF in `path`, with vertices at the real centroids of
its building units.
"""
function crystal_net(path::AbstractString; clustering::AbstractString="SingleNodes", bonding=default_bonding(path))
    CrystalNets.toggle_warning(false); CrystalNets.toggle_export(false)
    cr, g0, dangling = collapsed_framework(path, clustering, bonding)
    # Guessed bonds can miss long, strained bonds in disordered linkers (NU-1301:
    # C-C 1.8-2.0 A), leaving dangling arms. If the CIF lists its own bonds, try them.
    if dangling > 0 && bonding == Bonding.Guess && has_bond_loop(path)
        alt = try collapsed_framework(path, clustering, Bonding.Input) catch; nothing end
        if alt !== nothing && alt[3] < dangling
            @info "guessed bonds left $dangling dangling vertices; using the bonds listed in the CIF ($(alt[3]))"
            cr, g0, dangling = alt; bonding = Bonding.Input
        end
    end
    pos0 = [V3(Float64.(p)) for p in cr.pge.pos]
    g, pos, keep = simplify_net(g0, pos0)
    L = Matrix{Float64}(Float64.(cr.pge.cell.mat))
    reported = try
        determine_topology(path; structure=StructureType.MOF, clusterings=[CLUSTERINGS[clustering]], bonding)
    catch
        nothing
    end
    name = reported === nothing ? "unknown" : string(reported)
    # CrystalNets can transform the collapsed graph further (rods, for example); check ours is the same net
    mine = try string(topological_genome(CrystalNets.CrystalNet(g, Options()))) catch; "?" end
    same = reported !== nothing && occursin(mine, name)
    CrystalNetData(g, same, pos, L, cr.types[keep], clustering, name)
end
