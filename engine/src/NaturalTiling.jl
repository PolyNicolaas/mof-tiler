# Natural tilings of 3-periodic nets.
#
# Implements the rules of Blatov, Delgado-Friedrichs, O'Keeffe & Proserpio,
# "Three-periodic nets and tilings: natural tilings for nets",
# Acta Cryst. A63, 418-425 (2007), doi:10.1107/S0108767307038287.
#
# Outline
#   1. strong rings of the net (PeriodicGraphs.strong_rings)          -> candidate faces
#   2. reject rings that cross or catenate other rings (rule d)
#   3. glue the two sides of every face into cells using the cyclic order of
#      faces around each edge in an equilibrium (barycentric) embedding
#   4. drop faces that do not separate two cells, check every tile is a
#      finite sphere, and enforce rule (b) (no tile with a single largest face)
#   5. repeat 3-4 until stable
# Rule (c) (split tiles along available strong rings) holds by construction,
# because every non-conflicting strong ring starts out as a face.
# Rule (a) (full symmetry) holds because every rule is applied to all
# translation classes of rings uniformly in a symmetric embedding.

using PeriodicGraphs, Graphs, LinearAlgebra, StaticArrays
using PeriodicGraphEquilibriumPlacement: equilibrium

const V3 = SVector{3,Float64}
const I3 = SVector{3,Int}

"A ring: closed list of periodic vertices (vertex index, cell offset)."
struct Ring
    verts::Vector{Tuple{Int,I3}}
    # surface spanning the ring: triangles as indices into verts. Empty = fan from the
    # centroid. Filled by `triangulate_rings!` with a minimum-area triangulation.
    tris::Vector{NTuple{3,Int}}
end
Ring(verts) = Ring(verts, NTuple{3,Int}[])
Base.length(r::Ring) = length(r.verts)

struct TileFace
    ring::Int        # index into rings
    side::Int        # +1 / -1
    shift::I3        # translation of the ring instance
end

struct Tile
    faces::Vector{TileFace}
end

struct TilingResult
    graph::PeriodicGraph3D
    pos::Vector{V3}               # fractional positions, equilibrium placement
    rings::Vector{Ring}           # face rings (translation classes)
    tiles::Vector{Tile}           # tiles (translation classes)
    log::Vector{String}
    ok::Bool
end

# ---------------------------------------------------------------- geometry

vpos(pos, v, o) = pos[v] + V3(o)

ringpoints(pos, r::Ring, shift=I3(0, 0, 0)) = [vpos(pos, v, o + shift) for (v, o) in r.verts]

function centroid(pts)
    s = zero(V3)
    for p in pts; s += p; end
    s / length(pts)
end

"Triangles of a ring's surface as point triples (fan from the centroid if none stored)."
function surface_triangles(r::Ring, pts)
    if isempty(r.tris)
        c = centroid(pts); n = length(pts)
        return [(c, pts[k], pts[mod1(k + 1, n)]) for k in 1:n]
    end
    [(pts[a], pts[b], pts[c]) for (a, b, c) in r.tris]
end

"Segments of a ring's surface that another surface must not cross: edges and inner diagonals/spokes."
function surface_segments(r::Ring, pts)
    n = length(pts)
    segs = [(pts[k], pts[mod1(k + 1, n)]) for k in 1:n]
    if isempty(r.tris)
        c = centroid(pts)
        append!(segs, [(c, p) for p in pts])
    else
        seen = Set{Tuple{Int,Int}}()
        for (a, b, c) in r.tris, (x, y) in ((a, b), (b, c), (c, a))
            (abs(x - y) == 1 || abs(x - y) == n - 1) && continue        # ring edge
            k = minmax(x, y); k in seen && continue
            push!(seen, k); push!(segs, (pts[x], pts[y]))
        end
    end
    segs
end

"Does segment a-b cross the triangles `tris` (strictly inside)?"
function segment_pierces(a::V3, b::V3, tris; tol=1e-9)
    for (t0, t1, t2) in tris
        hit_triangle(a, b, t0, t1, t2, tol) && return true
    end
    false
end

"""
Minimum-area triangulation of a closed polygon (O(n^3) dynamic programme), with points
`P` in Cartesian coordinates. For a non-planar (saddle) ring this approximates the
minimal surface it spans far better than a fan from the centroid.
"""
function min_area_triangulation(P)
    n = length(P)
    n == 3 && return [(1, 2, 3)]
    area(i, j, k) = norm(cross(P[j] - P[i], P[k] - P[i])) / 2
    C = fill(Inf, n, n); K = zeros(Int, n, n)
    for i in 1:n-1; C[i, i+1] = 0.0; end
    for len in 2:n-1, i in 1:n-len
        j = i + len
        for k in i+1:j-1
            c = C[i, k] + C[k, j] + area(i, k, j)
            # tie-break on k so the result does not depend on rounding
            if c < C[i, j] - 1e-12
                C[i, j] = c; K[i, j] = k
            end
        end
    end
    tris = NTuple{3,Int}[]
    stack = [(1, n)]
    while !isempty(stack)
        i, j = pop!(stack)
        j - i < 2 && continue
        k = K[i, j]
        push!(tris, (i, k, j)); push!(stack, (i, k)); push!(stack, (k, j))
    end
    tris
end

"Give every ring a minimum-area surface (positions fractional, `L` the cell)."
function triangulate_rings!(rings, pos, L)
    for r in rings
        P = [L * p for p in ringpoints(pos, r)]
        empty!(r.tris); append!(r.tris, min_area_triangulation(P))
    end
    rings
end

function hit_triangle(a, b, t0, t1, t2, tol)
    # Moller-Trumbore on the segment
    d = b - a
    e1 = t1 - t0; e2 = t2 - t0
    h = cross(d, e2)
    det = dot(e1, h)
    abs(det) < 1e-12 && return false
    f = 1 / det
    s = a - t0
    u = f * dot(s, h)
    (u <= tol || u >= 1 - tol) && return false
    qv = cross(s, e1)
    v = f * dot(d, qv)
    (v <= tol || u + v >= 1 - tol) && return false
    t = f * dot(e2, qv)
    tol < t < 1 - tol
end

# ---------------------------------------------------------------- rings

function strong_ring_list(g::PeriodicGraph3D, depth::Int; strong::Bool=true)
    rs, _ = strong ? strong_rings(g, depth) : PeriodicGraphs.rings(g, depth)
    out = Ring[]
    for r in rs
        pv = [reverse_hash_position(h, g) for h in r]
        o1 = pv[1].ofs
        push!(out, Ring([(p.v, I3(p.ofs .- o1)) for p in pv]))
    end
    out
end

ringedges(r::Ring) = [(r.verts[k], r.verts[mod1(k + 1, length(r))]) for k in 1:length(r)]

"Canonical key for an undirected periodic edge, plus the shift and direction mapping it."
function edgekey(a::Tuple{Int,I3}, b::Tuple{Int,I3})
    (va, oa), (vb, ob) = a, b
    # candidate 1: a at origin
    k1 = (va, vb, ob - oa); s1 = oa
    k2 = (vb, va, oa - ob); s2 = ob
    if (k1[1], k1[2], Tuple(k1[3])) <= (k2[1], k2[2], Tuple(k2[3]))
        return k1, s1, +1      # ring traverses edge in canonical direction
    else
        return k2, s2, -1
    end
end

"Vertex sets of ring instances, for intersection tests."
ringvset(r::Ring, shift) = Set((v, o + shift) for (v, o) in r.verts)

"Are the shared vertices of two rings a single contiguous path (or empty / one vertex)?"
function shares_contiguously(r::Ring, sh::Set)
    n = length(r)
    inS = [(v, o) in sh for (v, o) in r.verts]
    m = count(inS)
    (m <= 1 || m == n) && return m != n
    # count runs of shared vertices around the ring
    runs = 0
    for k in 1:n
        inS[k] && !inS[mod1(k - 1, n)] && (runs += 1)
    end
    runs == 1
end

function rings_conflict(pos, ri::Ring, rj::Ring, shift::I3)
    si = ringvset(ri, I3(0, 0, 0))
    sj = ringvset(rj, shift)
    # identical rings are not a conflict
    si == sj && return false
    # geometric crossing / catenation: an edge or inner segment of one ring's surface
    # pierces the other's surface
    pi_ = ringpoints(pos, ri)
    pj = ringpoints(pos, rj, shift)
    fan = surfaces_cross(FAN(ri), pi_, FAN(rj), pj) || surfaces_cross(FAN(rj), pj, FAN(ri), pi_)
    (!fan || isempty(ri.tris)) && return fan
    # a surface is only one representative of a ring: rings cross only if the centroid
    # fans and the minimum-area surfaces both cross (saddle rings: the fans can cross
    # where the real surfaces do not; helical rings: the reverse)
    surfaces_cross(ri, pi_, rj, pj) || surfaces_cross(rj, pj, ri, pi_)
end
FAN(r::Ring) = Ring(r.verts)

# does a segment of ring b's surface pierce ring a's surface?
function surfaces_cross(ra::Ring, pa, rb::Ring, pb)
    ta = surface_triangles(ra, pa)
    for (x, y) in surface_segments(rb, pb)
        segment_pierces(x, y, ta) && return true
    end
    false
end

function bbox(pts)
    lo = reduce((x, y) -> min.(x, y), pts); hi = reduce((x, y) -> max.(x, y), pts)
    lo, hi
end

"Pairs of ring classes (translation classes) whose discs cross or catenate."
function geometric_conflicts(pos, rings::Vector{Ring})
    n = length(rings)
    boxes = [bbox(ringpoints(pos, r)) for r in rings]
    conflicts = [Set{Int}() for _ in 1:n]
    for i in 1:n, j in i:n
        (lo_i, hi_i), (lo_j, hi_j) = boxes[i], boxes[j]
        rng = [floor(Int, lo_i[d] - hi_j[d]) - 1 : ceil(Int, hi_i[d] - lo_j[d]) + 1 for d in 1:3]
        for x in rng[1], y in rng[2], z in rng[3]
            sh = I3(x, y, z)
            (i == j && sh == I3(0, 0, 0)) && continue
            lo_s, hi_s = lo_j + V3(sh), hi_j + V3(sh)
            any(hi_s .< lo_i .- 1e-9) && continue
            any(lo_s .> hi_i .+ 1e-9) && continue
            if rings_conflict(pos, rings[i], rings[j], sh)
                push!(conflicts[i], j); push!(conflicts[j], i)
                break
            end
        end
    end
    conflicts
end

"""
Group rings into classes with a symmetry-invariant fingerprint: the cyclic
sequence of (vertex coordination sequence, number of candidate rings on the
edge), canonical under rotation and reversal. Rings in one symmetry orbit
always share a class; distinct orbits may occasionally be lumped together.
"""
# Distances are compared after rounding. Symmetric embeddings give 'nice' values
# (0.125, ...) that sit exactly on a rounding boundary, where floating-point dust sends
# symmetry-equivalent rings to different sides; the offset moves boundaries off them.
snapd(d) = round(d + 3.7e-5; digits=3)

function ring_classes(g::PeriodicGraph3D, rings::Vector{Ring}, pos, L)
    vc = [Tuple(coordination_sequence(g, v, 8)) for v in 1:nv(g)]
    vlabel = Dict(c => k for (k, c) in enumerate(sort(unique(vc))))
    ecount = Dict{Any,Int}()
    for r in rings, (a, b) in ringedges(r)
        k, _, _ = edgekey(a, b); ecount[k] = get(ecount, k, 0) + 1
    end
    fps = Vector{Vector{Tuple{Int,Int}}}()
    for r in rings
        n = length(r)
        vs = [vlabel[vc[v]] for (v, _) in r.verts]
        es = [ecount[edgekey(a, b)[1]] for (a, b) in ringedges(r)]   # edge k joins k -> k+1
        seqs = Vector{Vector{Tuple{Int,Int}}}()
        for st in 0:n-1
            push!(seqs, [(vs[mod1(st + t, n)], es[mod1(st + t, n)]) for t in 1:n])
            # reversed traversal: vertex order reversed, edge k-1 -> k
            push!(seqs, [(vs[mod1(st - t + 2, n)], es[mod1(st - t + 1, n)]) for t in 1:n])
        end
        push!(fps, minimum(seqs))
    end
    # geometric invariants in the (symmetric) embedding, Cartesian via cell L
    cart(p) = L * p
    allpts = [(v, o) for v in 1:nv(g) for o in Iterators.product(-2:2, -2:2, -2:2)]
    geo = map(rings) do r
        pts = [cart(p) for p in ringpoints(pos, r)]
        c = centroid(pts)
        dd = sort([snapd(norm(pts[a] - pts[b])) for a in eachindex(pts) for b in a+1:length(pts)])
        rmax = maximum(norm(p - c) for p in pts) * 1.5
        env = Float64[]
        cf = sum(ringpoints(pos, r)) / length(r)
        for (v, o) in allpts
            q = cart(pos[v] + V3(o) + V3(round.(cf)))
            d = norm(q - c)
            d < rmax && push!(env, snapd(d))
        end
        (dd, sort(env))
    end
    fps = [(fps[i], geo[i]) for i in eachindex(rings)]
    labels = Dict(f => k for (k, f) in enumerate(unique(fps)))
    [labels[f] for f in fps]
end

"All maximal independent sets of a small graph (adjacency as Vector{Set{Int}})."
function maximal_independent_sets(adj::Vector{Set{Int}}, nodes::Vector{Int}; limit::Int=typemax(Int))
    out = Vector{Vector{Int}}()
    function rec(R, P, X)
        length(out) > limit && return
        if isempty(P) && isempty(X)
            push!(out, sort(collect(R))); return
        end
        for v in sort(collect(P))
            length(out) > limit && return
            nv_ = adj[v]
            rec(union(R, [v]), setdiff(P, nv_, [v]), setdiff(X, nv_, [v]))
            P = setdiff(P, [v]); X = union(X, [v])
        end
    end
    rec(Set{Int}(), Set(nodes), Set{Int}())
    out
end

# ---------------------------------------------------------------- cells

# union-find over (ring, side) with Z^3 offsets: elem A at shift sA ~ elem B at shift sB
mutable struct UF
    parent::Vector{Int}
    off::Vector{I3}       # position of elem relative to parent
    infinite::Set{Int}
end
UF(n) = UF(collect(1:n), fill(I3(0, 0, 0), n), Set{Int}())

function find!(u::UF, x)
    p = u.parent[x]
    p == x && return x, I3(0, 0, 0)
    r, o = find!(u, p)
    u.parent[x] = r
    u.off[x] = u.off[x] + o
    r, u.off[x]
end

# declare: instance (a, sa) and (b, sb) lie in the same cell
function union!(u::UF, a, sa::I3, b, sb::I3)
    ra, oa = find!(u, a); rb, ob = find!(u, b)
    # elem a at shift sa means root ra at shift sa + oa  (offset of a relative to root is -oa)
    # we store off[x] = shift of root as seen from x's frame
    pa = sa + oa; pb = sb + ob
    if ra == rb
        pa != pb && push!(u.infinite, ra)
        return
    end
    u.parent[rb] = ra
    u.off[rb] = pa - pb
    (rb in u.infinite) && push!(u.infinite, ra)
end

sideidx(ring, side) = 2ring - (side == 1 ? 1 : 0)

function build_cells(pos, rings::Vector{Ring}, faceids::Vector{Int})
    # edge -> incident ring instances
    inc = Dict{Any,Vector{Tuple{Int,I3,Int}}}()      # key => (ring, shift, dir)
    for i in faceids, (a, b) in ringedges(rings[i])
        k, s, d = edgekey(a, b)
        push!(get!(inc, k, Tuple{Int,I3,Int}[]), (i, -s, d))   # ring shifted by -s contains canonical edge
    end
    u = UF(2 * length(rings))
    ties = Set{Tuple{Int,Int}}()
    for (k, lst) in inc
        (va, vb, ob) = k
        A = pos[va]; B = pos[vb] + V3(ob)
        axis = normalize(B - A); mid = (A + B) / 2
        p = normalize(abs(axis[1]) < 0.9 ? cross(axis, V3(1, 0, 0)) : cross(axis, V3(0, 1, 0)))
        q = cross(axis, p)
        angs = Float64[]
        for (i, sh, d) in lst
            c = centroid(ringpoints(pos, rings[i], sh)) - mid
            c = c - dot(c, axis) * axis
            push!(angs, atan(dot(c, q), dot(c, p)))
        end
        ord = sortperm(angs)
        m = length(ord)
        for t in 1:m
            a1 = angs[ord[t]]; a2 = angs[ord[mod1(t + 1, m)]]
            d = mod(a2 - a1, 2pi); d = min(d, 2pi - d)
            if m > 1 && d < 1e-6
                i1 = lst[ord[t]][1]; i2 = lst[ord[mod1(t + 1, m)]][1]
                i1 != i2 && push!(ties, minmax(i1, i2))
            end
        end
        for t in 1:m
            (i, shi, di) = lst[ord[t]]
            (j, shj, dj) = lst[ord[mod1(t + 1, m)]]
            # side of i facing increasing angle: s with s*di = +1  -> s = di
            # side of j facing decreasing angle: s with s*dj = -1 -> s = -dj
            union!(u, sideidx(i, di), shi, sideidx(j, -dj), shj)
        end
    end
    u, ties
end

function collect_tiles(u::UF, rings, faceids)
    groups = Dict{Int,Vector{TileFace}}()
    for i in faceids, s in (1, -1)
        x = sideidx(i, s)
        r, o = find!(u, x)
        push!(get!(groups, r, TileFace[]), TileFace(i, s, -o))
    end
    groups
end

function euler_ok(rings, faces::Vector{TileFace})
    V = Set{Tuple{Int,I3}}(); E = Set{Any}()
    for f in faces
        r = rings[f.ring]
        for (v, o) in r.verts; push!(V, (v, o + f.shift)); end
        for (a, b) in ringedges(r)
            k, s, _ = edgekey((a[1], a[2] + f.shift), (b[1], b[2] + f.shift))
            push!(E, (k, s))
        end
    end
    length(V) - length(E) + length(faces) == 2
end

"""
Rings forming 'pillow' tiles: two largest faces of one tile that share more than
half their edges. Such a tile is a sliver between two nearly
coincident rings, and one of the faces is spurious (RCSR merges the two tiles).
"""
function improper_faces(rings, tiles)
    bad = Set{Int}()
    for t in tiles
        V = [Set((v, o + f.shift) for (v, o) in rings[f.ring].verts) for f in t.faces]
        E = [Set(begin k, s, _ = edgekey((a[1], a[2] + f.shift), (b[1], b[2] + f.shift)); (k, s) end
                 for (a, b) in ringedges(rings[f.ring])) for f in t.faces]
        mx = maximum(length(rings[f.ring]) for f in t.faces)
        for i in eachindex(t.faces), j in i+1:length(t.faces)
            ne = length(E[i] ∩ E[j]); nvx = length(V[i] ∩ V[j])
            m = length(rings[t.faces[i].ring])
            (m == length(rings[t.faces[j].ring]) == mx) || continue
            if ne > 1 && 2ne > m
                push!(bad, t.faces[i].ring, t.faces[j].ring)
            end
        end
    end
    bad
end

# ---------------------------------------------------------------- driver

"Build tiles from a face set, enforcing separation and rule (b). Returns (tiles|nothing, msgs)."
function tiles_from_faces(pos, rings, faceids0::Vector{Int}; maxiter=50, pillows=true)
    faceids = copy(faceids0)
    msgs = String[]
    for iter in 1:maxiter
        u, ties = build_cells(pos, rings, faceids)
        if !isempty(ties)
            drop = Set{Int}()
            for (i, j) in ties
                li, lj = length(rings[i]), length(rings[j])
                li >= lj && push!(drop, i); lj >= li && push!(drop, j)
            end
            push!(msgs, "rule (d): $(length(drop)) ring class(es) overlap other rings")
            setdiff!(faceids, drop); continue
        end
        if !isempty(u.infinite)
            push!(msgs, "unbounded cell: faces missing")
            return nothing, msgs, faceids, Set{Int}()
        end
        groups = collect_tiles(u, rings, faceids)
        drop = Set{Int}()
        for (_, fs) in groups
            seen = Set{Tuple{Int,I3}}()
            for f in fs
                key = (f.ring, f.shift)
                key in seen && push!(drop, f.ring)
                push!(seen, key)
            end
        end
        if !isempty(drop)
            push!(msgs, "dropped $(length(drop)) non-separating ring class(es)")
            setdiff!(faceids, drop); continue
        end
        tiles = [Tile(fs) for (_, fs) in groups]
        if any(t -> !euler_ok(rings, t.faces), tiles)
            push!(msgs, "some tiles are not topological spheres")
            return nothing, msgs, faceids, Set{Int}()
        end
        viol = Set{Int}()
        for t in tiles
            sz = [length(rings[f.ring]) for f in t.faces]
            mx = maximum(sz)
            (count(==(mx), sz) == 1 && length(sz) > 1) && push!(viol, t.faces[argmax(sz)].ring)
        end
        if !isempty(viol)
            push!(msgs, "rule (b): removed $(length(viol)) locally weak face class(es)")
            setdiff!(faceids, viol); continue
        end
        bad = pillows ? improper_faces(rings, tiles) : Set{Int}()
        if !isempty(bad)
            push!(msgs, "pillow tiles (two faces share half a ring)")
            return nothing, msgs, faceids, bad
        end
        return tiles, msgs, faceids, Set{Int}()
    end
    push!(msgs, "did not converge")
    nothing, msgs, faceids, Set{Int}()
end

"Score for comparing candidate tilings: prefer more faces of smaller size (rule d)."
function face_score(rings, faceids)
    sizes = sort(unique(length.(rings)))
    [count(i -> length(rings[i]) == s, faceids) for s in sizes]
end

"""
    natural_tiling(g; depth=8, pos=nothing, relax=true, strong=true, maxsets=4096)

Compute the natural tiling of the 3-periodic net `g`. Returns a `TilingResult`.
`depth` bounds the ring search (rings up to 2*depth+3 edges). `pos` may give
fractional vertex positions (e.g. from the crystal structure); otherwise a
relaxed barycentric embedding is used.
"""
function natural_tiling(g::PeriodicGraph3D; depth::Int=8, pos::Union{Nothing,Vector{V3}}=nothing,
                        relax::Bool=true, strong::Bool=true, maxsets::Int=4096,
                        cell::Union{Nothing,Matrix{Float64}}=nothing,
                        timelimit::Real=parse(Float64, get(ENV, "MOFTILER_TIMELIMIT", "Inf")))
    log = String[]
    L = cell === nothing ? Matrix{Float64}(I, 3, 3) : cell
    if pos === nothing
        P = equilibrium(g)
        pos = [V3(Float64.(P[:, i])) for i in 1:nv(g)]
        if relax
            pos, L = relax_embedding(g, pos)
            push!(log, "using relaxed barycentric embedding")
        end
    end
    rings = strong_ring_list(g, depth; strong)
    haskey(ENV, "MOFTILER_FAN") || triangulate_rings!(rings, pos, L)
    push!(log, "found $(length(rings)) $(strong ? "strong " : "")ring classes (sizes $(sort(unique(length.(rings)))))")
    isempty(rings) && return TilingResult(g, pos, rings, Tile[], log, false)

    conf = geometric_conflicts(pos, rings)
    _, ties = build_cells(pos, rings, collect(eachindex(rings)))
    for (i, j) in ties; push!(conf[i], j); push!(conf[j], i); end
    cls = ring_classes(g, rings, pos, L)
    ncls = maximum(cls)
    members = [findall(==(c), cls) for c in 1:ncls]
    cadj = [Set{Int}() for _ in 1:ncls]
    selfbad = falses(ncls)
    for i in eachindex(rings), j in conf[i]
        a, b = cls[i], cls[j]
        a == b ? (selfbad[a] = true) : (push!(cadj[a], b); push!(cadj[b], a))
    end
    nself = count(selfbad)
    nself > 0 && push!(log, "rule (d): $nself ring class(es) cross symmetry-equivalent rings and are rejected")
    usable = [c for c in 1:ncls if !selfbad[c]]
    free = [c for c in usable if isempty(cadj[c] ∩ usable)]
    contested = [c for c in usable if !(c in free)]
    for c in usable; intersect!(cadj[c], usable); end
    sets = isempty(contested) ? [Int[]] : maximal_independent_sets(cadj, contested; limit=maxsets)
    length(sets) > maxsets && (sets = sets[1:maxsets]; push!(log, "too many alternatives; only $maxsets tried"))
    !isempty(contested) && push!(log, "$(length(contested)) crossing ring classes -> $(length(sets)) alternative face sets to try")

    valid = []; repaired = []   # repaired: valid only after removing pillow faces
    t0 = time(); timed_out = false
    for pillows in (haskey(ENV, "MOFTILER_NOPILLOW") ? (false,) : (true, false)), S in sets
        pillows || (isempty(valid) && isempty(repaired)) || break
        if time() - t0 > timelimit
            timed_out = true; break
        end
        faceids = reduce(vcat, [members[c] for c in vcat(free, S)]; init=Int[])
        # improper tiles: branch on which offending face class to remove
        queue = [faceids]; seen = Set{Vector{Int}}(); nev = 0
        while !isempty(queue) && nev < 32
            F = popfirst!(queue); sort(F) in seen && continue
            push!(seen, sort(F)); nev += 1
            tiles, msgs, used, bad = tiles_from_faces(pos, rings, F; pillows)
            haskey(ENV, "MOFTILER_DEBUG") && println(stderr, "  set ", length(F), " faces -> ",
                tiles === nothing ? "fail" : "$(length(tiles)) tiles", " | ", join(msgs, "; "),
                isempty(bad) ? "" : " | improper classes $(sort(unique(cls[i] for i in bad)))",
                tiles === nothing ? "" : " | " * join([face_symbol(rings, t) for t in tiles], " "))
            if tiles !== nothing && !isempty(tiles)
                push!(nev == 1 ? valid : repaired, (face_score(rings, used), tiles, msgs, used))
            elseif !isempty(bad)
                for c in sort(unique(cls[i] for i in bad))
                    push!(queue, setdiff(used, members[c]))
                end
            end
        end
    end
    # Optional last resort (MOFTILER_DROP=1; off by default because it turns "no tiling"
    # into partial, wrong tilings for many nets): no face set gives a tiling. Some ring classes (often strongly non-planar
    # ones whose surfaces overlap in ways the crossing test misses) make cells unbounded
    # or non-spherical; remove whole classes, larger rings first, fewest removals first.
    if isempty(valid) && isempty(repaired) && !timed_out && haskey(ENV, "MOFTILER_DROP")
        dropped = 0
        for S in sets
            base = vcat(free, S)
            order = sort(base, by=c -> (-length(rings[members[c][1]]), c))
            level = [Int[]]
            for depth in 1:min(4, length(base) - 1)
                next = Vector{Vector{Int}}()
                for D in level, c in order
                    (isempty(D) || findfirst(==(c), order) > findfirst(==(D[end]), order)) || continue
                    push!(next, vcat(D, c))
                end
                found = false
                for D in next
                    time() - t0 > timelimit && (timed_out = true; break)
                    F = reduce(vcat, [members[c] for c in setdiff(base, D)]; init=Int[])
                    tiles, msgs, used, _ = tiles_from_faces(pos, rings, F; pillows=false)
                    if tiles !== nothing && !isempty(tiles)
                        push!(msgs, "removed ring class(es) $(D) to obtain a tiling")
                        push!(repaired, (face_score(rings, used), tiles, msgs, used)); found = true
                    end
                end
                (found || timed_out) && break
                level = next
            end
            timed_out && break
        end
        isempty(repaired) || push!(log, "no face set gave a tiling; some ring classes had to be removed (check this tiling)")
    end
    timed_out && push!(log, "time limit ($(timelimit) s) reached: only some of the alternatives were tried")
    isempty(valid) && (valid = repaired)
    best = nothing
    if !isempty(valid)
        top = maximum(v[1] for v in valid)
        tied = [v for v in valid if v[1] == top]
        distinct = unique(Set(v[4]) for v in tied)
        if length(distinct) == 1
            best = (tied[1]..., false)
        else
            # rule (d): competing rings of equal size are both rejected ->
            # keep only the faces common to every equally good alternative
            common = sort(collect(intersect(distinct...)))
            tiles, msgs, used, _ = tiles_from_faces(pos, rings, common)
            if tiles !== nothing && !isempty(tiles)
                push!(msgs, "rule (d): $(length(distinct)) equally good alternatives; kept only their common faces")
                best = (face_score(rings, used), tiles, msgs, used, false)
            else
                best = (tied[1]..., true)
            end
        end
    end
    if best !== nothing && isempty(best[2])
        best = nothing
    end
    if best === nothing
        push!(log, "no valid tiling found from these rings (net may need larger rings, or has no natural tiling)")
        return TilingResult(g, pos, rings, Tile[], log, false)
    end
    _, tiles, msgs, used, ambiguous = best
    append!(log, msgs)
    ambiguous && push!(log, "WARNING: more than one tiling scores equally; showing the first (compare with ToposPro)")
    push!(log, "natural tiling: $(length(tiles)) tiles and $(length(used)) faces per cell")
    TilingResult(g, pos, rings, tiles, log, true)
end

# ---------------------------------------------------------------- reporting

"Face symbol of a tile, e.g. [4^6.6^8]."
function face_symbol(rings, t::Tile)
    c = Dict{Int,Int}()
    for f in t.faces; c[length(rings[f.ring])] = get(c, length(rings[f.ring]), 0) + 1; end
    "[" * join(["$k^$(c[k])" for k in sort(collect(keys(c)))], ".") * "]"
end

"Signature like 2[5^12]+[5^12.6^4] (counts per primitive cell, reduced)."
function signature(res::TilingResult)
    c = Dict{String,Int}()
    for t in res.tiles; s = face_symbol(res.rings, t); c[s] = get(c, s, 0) + 1; end
    isempty(c) && return "(none)"
    g = reduce(gcd, values(c))
    parts = [(c[s] ÷ g == 1 ? "" : string(c[s] ÷ g)) * s for s in sort(collect(keys(c)), by=s -> (c[s], s))]
    join(parts, "+")
end
