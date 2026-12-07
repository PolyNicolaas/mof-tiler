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
# The standalone app runs the same command line compiled (engine/src/CLI.jl).
const ENGINE_SRC = joinpath(@__DIR__, "..", "src")
include(joinpath(ENGINE_SRC, "cachekey.jl"))

function main(args)
    # answer from the cache without loading the tiling code (seconds instead of a minute)
    if length(args) >= 2 && args[1] in ("cif", "net") && !("--no-cache" in args) && !("--refresh" in args) && !("--cgd" in args)
        i = findfirst(==("--out"), args)
        out = i !== nothing ? args[i+1] : args[1] == "cif" ? splitext(args[2])[1] * ".tiles.json" : "$(args[2]).json"
        key = cachekey(args, code_bytes(ENGINE_SRC)); hit = joinpath(cachedir(), key * ".json")
        if isfile(hit)
            cp(hit, out; force=true)
            isfile(hit * ".txt") && print(read(hit * ".txt", String))
            println(stderr, "wrote ", out, " (cached result, ", key[1:12], ")")
            return 0
        end
    end
    @eval using MofTiler
    Base.invokelatest(MofTiler.cli, args)
end

exit(main(ARGS))
