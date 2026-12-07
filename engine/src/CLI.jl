# The command line, as a function: bin/moftiler.jl runs it with Julia, and the standalone app
# runs it compiled (PackageCompiler: julia_main is the program's entry point).
include("cachekey.jl")

# the engine's code as it was when this module was compiled (the compiled app has no src/)
const CODE = code_bytes(@__DIR__)

function cli(args; code=CODE)
    length(args) >= 2 && args[1] in ("cif", "net") ||
        (println(stderr, "usage: moftiler cif FILE.cif [--out F.json] | net NAME [--out F.json] [--cgd F.cgd]"); return 1)
    opt(k, d) = (i = findfirst(==(k), args); i === nothing ? d : args[i+1])
    out = args[1] == "cif" ? opt("--out", splitext(args[2])[1] * ".tiles.json") : opt("--out", "$(args[2]).json")
    usecache = !("--no-cache" in args) && isempty(opt("--cgd", ""))
    key = usecache ? cachekey(args, code) : ""
    hit = usecache ? joinpath(cachedir(), key * ".json") : ""
    if usecache && !("--refresh" in args) && isfile(hit)
        cp(hit, out; force=true)
        isfile(hit * ".txt") && print(read(hit * ".txt", String))
        println(stderr, "wrote ", out, " (cached result, ", key[1:12], ")")
        return 0
    end
    summary = compute_cli(args, out, opt)
    summary === nothing && return 2
    if usecache
        mkpath(cachedir())
        cp(out, hit; force=true)
        write(hit * ".txt", summary)
    end
    0
end

# returns the printed summary (for the cache), or nothing when no tiling was found
function compute_cli(args, out, opt)
    buf = IOBuffer()
    if args[1] == "cif"
        path = args[2]
        res, net, nets = tile_crystal(path; clustering=opt("--clustering", "SingleNodes"), depth=parse(Int, opt("--depth", "7")))
        foreach(l -> println(stderr, "  ", l), res.log)
        res.ok || (println(stderr, "no natural tiling found"); return nothing)
        println(buf, "net: ", net.name, "  (", Graphs.nv(net.graph), " vertices per cell, ", net.clustering, ")")
        println(buf, signature(res))
        d = scene_dict(res, net.cell; name=splitext(basename(path))[1])
        d["frame"] = occursin("ideal frame", join(res.log)) ? "ideal" : "crystal"
        d["net"] = net.name; d["clustering"] = net.clustering; d["nets"] = nets
        open(io -> JSON3.write(io, d), out, "w")
    else
        name = args[2]
        g = net_by_name(name)
        res, L, group = tile_net(g; symmetric=!("--relaxed" in args), depth=parse(Int, opt("--depth", "7")))
        foreach(l -> println(stderr, "  ", l), res.log)
        res.ok || (println(stderr, "no natural tiling found"); return nothing)
        println(buf, signature(res))
        d = scene_dict(res, L; name); d["group"] = group
        open(io -> JSON3.write(io, d), out, "w")
        cgd = opt("--cgd", ""); isempty(cgd) || write(cgd, tiling_cgd(res, L; name))
    end
    s = String(take!(buf)); print(s)
    println(stderr, "wrote ", out)
    s
end

# the compiled program's entry point
function julia_main()::Cint
    try
        return cli(ARGS)
    catch err
        Base.invokelatest(Base.display_error, stderr, err, catch_backtrace())
        return 1
    end
end
