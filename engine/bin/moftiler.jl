# mof-tiler command line
#
#   julia --project=engine engine/bin/moftiler.jl net NAME [--out scene.json] [--cgd tiling.cgd] [--depth 7]
#
# NAME is an RCSR or IZA net name known to CrystalNets.jl (e.g. nun, mtn, FAU).
using MofTiler, JSON3, Graphs

function main(args)
    if length(args) >= 2 && args[1] == "cif"
        path = args[2]
        opt(k, d) = (i = findfirst(==(k), args); i === nothing ? d : args[i+1])
        res, net, nets = MofTiler.tile_crystal(path; clustering=opt("--clustering", "SingleNodes"), depth=parse(Int, opt("--depth", "7")))
        foreach(l -> println(stderr, "  ", l), res.log)
        res.ok || (println(stderr, "no natural tiling found"); exit(2))
        println("net: ", net.name, "  (", nv(net.graph), " vertices per cell, ", net.clustering, ")")
        println(MofTiler.signature(res))
        d = MofTiler.scene_dict(res, net.cell; name=splitext(basename(path))[1])
        d["frame"] = occursin("ideal frame", join(res.log)) ? "ideal" : "crystal"
        d["net"] = net.name; d["clustering"] = net.clustering; d["nets"] = nets
        out = opt("--out", splitext(path)[1] * ".tiles.json"); open(io -> JSON3.write(io, d), out, "w")
        println(stderr, "wrote ", out)
        return
    end
    length(args) >= 2 && args[1] == "net" || (println(stderr, "usage: moftiler.jl net NAME [--out F.json] [--cgd F.cgd] [--depth N] [--relaxed]"); exit(1))
    name = args[2]
    opt2(k, d) = (i = findfirst(==(k), args); i === nothing ? d : args[i+1])
    g = MofTiler.net_by_name(name)
    res, L, group = MofTiler.tile_net(g; symmetric=!("--relaxed" in args), depth=parse(Int, opt2("--depth", "7")))
    foreach(l -> println(stderr, "  ", l), res.log)
    res.ok || (println(stderr, "no natural tiling found"); exit(2))
    println(MofTiler.signature(res))
    d = MofTiler.scene_dict(res, L; name); d["group"] = group
    out = opt2("--out", "$name.json"); open(io -> JSON3.write(io, d), out, "w")
    cgd = opt2("--cgd", ""); isempty(cgd) || write(cgd, MofTiler.tiling_cgd(res, L; name))
end
main(ARGS)
