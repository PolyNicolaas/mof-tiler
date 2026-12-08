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

const CLUSTERINGS = Dict("EachVertex" => Clustering.EachVertex, "SingleNodes" => Clustering.SingleNodes, "AllNodes" => Clustering.AllNodes,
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
    bonding == Bonding.Input && (c = with_listed_images(c, path))
    comps = separate_components(c)
    if isempty(comps[3])
        # say what the bonded framework is instead: layers and chains have no 3D tiling
        !isempty(comps[2]) && error("the framework is made of layers (2-periodic, like a 2D COF): a natural tiling needs a framework bonded in all three directions")
        !isempty(comps[1]) && error("the framework is made of chains (1-periodic): a natural tiling needs a framework bonded in all three directions")
        error("no framework bonded in three directions was found: only separate molecules (check the clean-up and the bonds)")
    end
    length(comps[3]) > 1 && @warn "$(length(comps[3])) interpenetrating frameworks; using the first"
    comp, _ = first(comps[3])
    cr = first(collapse_clusters(Crystal(comp; name=opts.name)))
    g0 = PeriodicGraph3D(cr.pge.g)
    cr, g0, count(v -> degree(g0, v) == 1, vertices(g0))
end

"""
    with_listed_images(c, path) -> Crystal

CrystalNets keeps a listed bond as (atom, atom, length) and joins it to the nearest copy of
the second atom, so an atom bonded to two copies of the same atom (a small cell, or a net
written as node centres) loses a bond. A CIF written by the app also says which copy each
bond reaches (`_geom_bond_site_symmetry_2`, 1_555 = this cell): then the bond graph is built
from exactly those bonds. Any other file is left to CrystalNets.
"""
function with_listed_images(c, path)
    txt = read(path, String)
    (occursin("# bonds: mof-tiler", txt) && occursin("_geom_bond_site_symmetry_2", txt)) || return c
    lines = split(txt, '\n')
    # the atom loop as the app writes it (label type x y z occupancy) and the bond loop
    pos = Dict{String,V3}()
    k = findfirst(l -> strip(l) == "_atom_site_occupancy", lines)
    k === nothing && return c
    k += 1
    while k <= length(lines) && !isempty(strip(lines[k])) && !startswith(strip(lines[k]), "#") && !startswith(strip(lines[k]), "loop_") && !startswith(strip(lines[k]), "_")
        f = split(lines[k]); length(f) >= 5 && (pos[f[1]] = V3(parse.(Float64, f[3:5])...)); k += 1
    end
    b = findfirst(l -> strip(l) == "_geom_bond_site_symmetry_2", lines)
    b === nothing && return c
    bonds = Tuple{String,String,I3}[]
    for l in lines[b+1:end]
        f = split(l); length(f) == 4 || break
        m = match(r"^1_(\d)(\d)(\d)$", f[4]); m === nothing && break
        push!(bonds, (f[1], f[2], I3((parse(Int, m[q]) - 5 for q in 1:3)...)))
    end
    isempty(bonds) && return c
    # the app's atoms among CrystalNets' (it may have dropped some), by position
    P = [V3(Float64.(p)) for p in c.pge.pos]
    near(a, b) = all(abs(x - round(x)) < 2e-3 for x in a - b)
    idx = Dict{String,Tuple{Int,I3}}()
    for (lab, w) in pos
        i = findfirst(p -> near(p, w), P)
        i === nothing || (idx[lab] = (i, I3(round.(Int, w - P[i])...)))   # w = P[i] + offset
    end
    E = PeriodicEdge3D[]
    for (a, bb, s) in bonds
        (haskey(idx, a) && haskey(idx, bb)) || continue
        (i, oi), (j, oj) = idx[a], idx[bb]
        o = s + oj - oi
        (i == j && o == I3(0, 0, 0)) || push!(E, PeriodicEdge3D(i, j, o))
    end
    g = PeriodicGraph3D(length(P), E)
    @info "bonds as listed, with the copy each reaches: $(ne(g)) bonds (CrystalNets read $(ne(c.pge.g)))"
    Crystal(CrystalNets.PeriodicGraphEmbedding3D(g, c.pge.pos, c.pge.cell), c.types, c.clusters, c.options)
end

"""
A file that is already a net (each atom a node or linker centre, as ToposPro or the app write
them): every listed bond is longer than any chemical bond. Grouping atoms into building units
would then merge the vertices, so each vertex is its own unit.
"""
function is_net_file(path)
    lines = split(read(path, String), '\n')
    k = findfirst(l -> strip(l) == "_geom_bond_distance", lines)
    k === nothing && return false
    ds = Float64[]
    for l in lines[k+1:end]
        f = split(l)
        (isempty(f) || startswith(f[1], "_") || f[1] == "loop_" || startswith(f[1], "#")) && (isempty(ds) ? continue : break)
        length(f) >= 3 || break
        d = tryparse(Float64, f[3]); d === nothing && break
        push!(ds, d)
    end
    !isempty(ds) && minimum(ds) > 3.0
end

has_bond_loop(path) = occursin(r"(?m)^\s*_geom_bond_atom_site_label_1", read(path, String))

"""
    crystal_net(path; clustering="SingleNodes") -> CrystalNetData

The underlying net of the MOF in `path`, with vertices at the real centroids of
its building units.
"""
function crystal_net(path::AbstractString; clustering::AbstractString="SingleNodes", bonding=default_bonding(path))
    CrystalNets.toggle_warning(false); CrystalNets.toggle_export(false)
    if is_net_file(path)
        @info "every listed bond is longer than 3 Å: reading the file as a net (each atom one vertex)"
        clustering = "EachVertex"; bonding = Bonding.Input
    end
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
    # CrystalNets can transform the collapsed graph further (rods, for example); check ours is the same net
    mine = try string(topological_genome(CrystalNets.CrystalNet(g, Options()))) catch; "?" end
    # a net file: CrystalNets' own reading (building units, nearest copies) is not this net; name
    # the one built. Chemical files keep CrystalNets' name, and its check against ours.
    reported = clustering == "EachVertex" ? mine : try
        determine_topology(path; structure=StructureType.MOF, clusterings=[CLUSTERINGS[clustering]], bonding)
    catch
        nothing
    end
    name = reported === nothing ? "unknown" : string(reported)
    same = reported !== nothing && occursin(mine, name)
    CrystalNetData(g, same, pos, L, cr.types[keep], clustering, name)
end
