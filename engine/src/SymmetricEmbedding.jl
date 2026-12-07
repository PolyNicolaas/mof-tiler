# Symmetric (Systre-style) embeddings via webGavrog's embedder (Apache-2.0,
# O. Delgado-Friedrichs), run with Node.js. Returns fractional positions in
# the graph's own basis and a cell matrix whose metric has the net's full
# symmetry, plus the space group name.

using JSON3, LinearAlgebra

# where webGavrog is, and the Node.js to run it with (the standalone app passes its own: Electron
# run as Node). Read when called, not when compiled: the compiled app sets them at run time.
webgavrog_dir() = get(ENV, "MOFTILER_WEBGAVROG", normpath(joinpath(@__DIR__, "..", "..", "vendor", "webGavrog")))
node_cmd() = get(ENV, "MOFTILER_NODE", "node")

function systre_embedding(g::PeriodicGraph3D; kind::String="spring")
    edges_ = [[e.src, e.dst.v, collect(e.dst.ofs)] for e in edges(g)]
    inp = tempname() * ".json"; out = tempname() * ".json"
    write(inp, JSON3.write(Dict("dim" => 3, "edges" => edges_)))
    W = webgavrog_dir()
    node = node_cmd()
    built = joinpath(W, "build", "scripts", "embedJson.js")       # precompiled (scripts/setup.sh): fast
    if isfile(built)
        run(pipeline(Cmd(`$node $built $inp $kind $out`; dir=W), stderr=devnull))
    else
        babel = joinpath(W, "node_modules", ".bin", "babel-node")
        script = joinpath(W, "src", "scripts", "embedJson.js")
        run(pipeline(Cmd(`$babel $script $inp $kind $out`; dir=W), stderr=devnull))
    end
    r = JSON3.read(read(out, String))
    gram = [Float64(r.gram[i][j]) for i in 1:3, j in 1:3]
    gram = (gram + gram') / 2
    L = Matrix(cholesky(Symmetric(gram)).U)          # L' * L == gram; columns = cell vectors
    pos = [V3(Float64.(r.positions[Symbol(string(v))])) for v in 1:nv(g)]
    pos, L, String(r.group)
end
