# mof-tiler command line
#
#   julia --project=engine engine/bin/moftiler.jl net NAME [--out scene.json] [--cgd tiling.cgd] [--depth 7]
#
# NAME is an RCSR or IZA net name known to CrystalNets.jl (e.g. nun, mtn, FAU).
using MofTiler, JSON3

function main(args)
    length(args) >= 2 && args[1] == "net" || (println(stderr, "usage: moftiler.jl net NAME [--out F.json] [--cgd F.cgd] [--depth N] [--relaxed]"); exit(1))
    name = args[2]
    opt(k, d) = (i = findfirst(==(k), args); i === nothing ? d : args[i+1])
    g = MofTiler.net_by_name(name)
    res, L, group = MofTiler.tile_net(g; symmetric=!("--relaxed" in args), depth=parse(Int, opt("--depth", "7")))
    foreach(l -> println(stderr, "  ", l), res.log)
    res.ok || (println(stderr, "no natural tiling found"); exit(2))
    println(MofTiler.signature(res))
    d = MofTiler.scene_dict(res, L; name); d["group"] = group
    out = opt("--out", "$name.json"); open(io -> JSON3.write(io, d), out, "w")
    cgd = opt("--cgd", ""); isempty(cgd) || write(cgd, MofTiler.tiling_cgd(res, L; name))
end
main(ARGS)
