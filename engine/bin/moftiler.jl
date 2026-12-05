# mof-tiler command line
#
#   julia --project=engine engine/bin/moftiler.jl cif FILE.cif [--out F.tiles.json] [--clustering SingleNodes] [--depth 7]
#   julia --project=engine engine/bin/moftiler.jl net NAME [--out scene.json] [--cgd tiling.cgd] [--depth 7] [--relaxed]
#
# NAME is an RCSR or IZA net name known to CrystalNets.jl (e.g. nun, mtn, FAU).
#
# Finished tilings are cached: the same input file (or net name) with the same options and the
# same engine code gives the stored result at once, without loading the tiling code. The cache is
# in $MOFTILER_CACHE, or ~/.cache/mof-tiler; --no-cache skips it, --refresh recomputes and stores.
using SHA

const ENGINE_SRC = joinpath(@__DIR__, "..", "src")

cachedir() = get(ENV, "MOFTILER_CACHE", joinpath(homedir(), ".cache", "mof-tiler"))

# what the result depends on: the command, the input, the options and the engine's own code
function cachekey(args)
    io = IOBuffer()
    write(io, "mof-tiler-cache/1\n", args[1], "\n")
    args[1] == "cif" ? write(io, read(args[2])) : write(io, args[2])
    for k in ("--clustering", "--depth", "--relaxed")
        i = findfirst(==(k), args)
        i === nothing || write(io, "\n", k, k == "--relaxed" ? "" : " " * args[i+1])
    end
    for f in sort(readdir(ENGINE_SRC))
        endswith(f, ".jl") && write(io, "\n", f, "\n", read(joinpath(ENGINE_SRC, f)))
    end
    write(io, "\n", get(ENV, "MOFTILER_DROP", ""), get(ENV, "MOFTILER_NOPILLOW", ""))
    bytes2hex(sha256(take!(io)))
end

function main(args)
    length(args) >= 2 && args[1] in ("cif", "net") ||
        (println(stderr, "usage: moftiler.jl cif FILE.cif [--out F.json] | net NAME [--out F.json] [--cgd F.cgd]"); exit(1))
    opt(k, d) = (i = findfirst(==(k), args); i === nothing ? d : args[i+1])
    out = args[1] == "cif" ? opt("--out", splitext(args[2])[1] * ".tiles.json") : opt("--out", "$(args[2]).json")
    usecache = !("--no-cache" in args) && isempty(opt("--cgd", ""))
    key = usecache ? cachekey(args) : ""
    hit = usecache ? joinpath(cachedir(), key * ".json") : ""
    if usecache && !("--refresh" in args) && isfile(hit)
        cp(hit, out; force=true)
        isfile(hit * ".txt") && print(read(hit * ".txt", String))
        println(stderr, "wrote ", out, " (cached result, ", key[1:12], ")")
        return
    end
    @eval using MofTiler, JSON3, Graphs
    summary = Base.invokelatest(compute, args, out, opt)
    if usecache && summary !== nothing
        mkpath(cachedir())
        cp(out, hit; force=true)
        write(hit * ".txt", summary)
    end
end

# returns the printed summary (for the cache), or nothing when no tiling was found
function compute(args, out, opt)
    buf = IOBuffer()
    if args[1] == "cif"
        path = args[2]
        res, net, nets = MofTiler.tile_crystal(path; clustering=opt("--clustering", "SingleNodes"), depth=parse(Int, opt("--depth", "7")))
        foreach(l -> println(stderr, "  ", l), res.log)
        res.ok || (println(stderr, "no natural tiling found"); exit(2))
        println(buf, "net: ", net.name, "  (", nv(net.graph), " vertices per cell, ", net.clustering, ")")
        println(buf, MofTiler.signature(res))
        d = MofTiler.scene_dict(res, net.cell; name=splitext(basename(path))[1])
        d["frame"] = occursin("ideal frame", join(res.log)) ? "ideal" : "crystal"
        d["net"] = net.name; d["clustering"] = net.clustering; d["nets"] = nets
        open(io -> JSON3.write(io, d), out, "w")
    else
        name = args[2]
        g = MofTiler.net_by_name(name)
        res, L, group = MofTiler.tile_net(g; symmetric=!("--relaxed" in args), depth=parse(Int, opt("--depth", "7")))
        foreach(l -> println(stderr, "  ", l), res.log)
        res.ok || (println(stderr, "no natural tiling found"); exit(2))
        println(buf, MofTiler.signature(res))
        d = MofTiler.scene_dict(res, L; name); d["group"] = group
        open(io -> JSON3.write(io, d), out, "w")
        cgd = opt("--cgd", ""); isempty(cgd) || write(cgd, MofTiler.tiling_cgd(res, L; name))
    end
    s = String(take!(buf)); print(s)
    println(stderr, "wrote ", out)
    s
end

main(ARGS)
