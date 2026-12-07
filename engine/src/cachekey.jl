# The cache key of an engine run: the command, the input, the options and the engine's own code.
# Used by bin/moftiler.jl (to answer from the cache without loading the tiling code) and by the
# compiled app (CLI.jl), so both find the same cached results.
using SHA

cachedir() = get(ENV, "MOFTILER_CACHE", joinpath(homedir(), ".cache", "mof-tiler"))

# the engine's code: every .jl file in src/, in name order
function code_bytes(srcdir)
    io = IOBuffer()
    for f in sort(readdir(srcdir))
        endswith(f, ".jl") && write(io, "\n", f, "\n", read(joinpath(srcdir, f)))
    end
    take!(io)
end

function cachekey(args, code::Vector{UInt8})
    io = IOBuffer()
    write(io, "mof-tiler-cache/1\n", args[1], "\n")
    args[1] == "cif" ? write(io, read(args[2])) : write(io, args[2])
    for k in ("--clustering", "--depth", "--relaxed")
        i = findfirst(==(k), args)
        i === nothing || write(io, "\n", k, k == "--relaxed" ? "" : " " * args[i+1])
    end
    write(io, code)
    write(io, "\n", get(ENV, "MOFTILER_DROP", ""), get(ENV, "MOFTILER_NOPILLOW", ""))
    bytes2hex(sha256(take!(io)))
end
