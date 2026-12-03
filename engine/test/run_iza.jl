# usage: julia run_iza.jl expected.json codes.txt out.tsv
# run with: julia --project=engine engine/test/run_iza.jl expected.json codes.txt out.tsv
using MofTiler, CrystalNets, PeriodicGraphs, Graphs, JSON3
using MofTiler: natural_tiling, signature
CrystalNets.toggle_warning(false); CrystalNets.toggle_export(false)
exp = JSON3.read(read(ARGS[1], String))
rev = Dict{String,String}()
for (k, v) in CrystalNets.CRYSTALNETS_ARCHIVE, n in split(v, ", "); rev[n] = k; end
norm_sig(pairs) = begin
    c = Dict{Vector{Pair{Int,Int}},Int}()
    for (n, d) in pairs; c[d] = get(c, d, 0) + n; end
    g = reduce(gcd, values(c)); Dict(k => v ÷ g for (k, v) in c)
end
ours_pairs(res) = begin
    out = Tuple{Int,Vector{Pair{Int,Int}}}[]
    for t in res.tiles
        d = Dict{Int,Int}()
        for f in t.faces; s = length(res.rings[f.ring]); d[s] = get(d, s, 0) + 1; end
        push!(out, (1, sort(collect(d))))
    end
    out
end
open(ARGS[3], "w") do io
    for code in readlines(ARGS[2])
        haskey(exp, Symbol(code)) || continue
        e = exp[Symbol(code)]
        haskey(e, :signature) || continue
        epairs = [(Int(x[1]), sort([parse(Int, String(k)) => Int(v) for (k, v) in pairs(x[2])])) for x in e[:signature]]
        g = PeriodicGraph3D(rev[code])
        t0 = time()
        res = try MofTiler.tile_net(g; depth=7)[1] catch err
            println(io, join([code, "ERROR", sprint(showerror, err)[1:min(end,80)], "", "", e[:features]], '\t')); flush(io); continue
        end
        dt = round(time() - t0, digits=1)
        match = res.ok && !isempty(res.tiles) && norm_sig(ours_pairs(res)) == norm_sig(epairs)
        amb = any(occursin("WARNING", l) for l in res.log)
        println(io, join([code, match ? "MATCH" : (res.ok ? "DIFF" : "FAIL"), signature(res),
                          join(["$(n)x" * string(Dict(d)) for (n, d) in epairs], " "), "$(dt)s$(amb ? " ambiguous" : "")", e[:features]], '\t'))
        flush(io)
    end
end
