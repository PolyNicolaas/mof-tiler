# Compile the engine into a standalone program (no Julia needed to run it), for the desktop app.
#
#   julia --project=engine/build engine/build/build_app.jl OUTDIR
#
# OUTDIR/bin/moftiler is then the same command line as engine/bin/moftiler.jl. Takes 15-40 min
# and several GB of memory. PackageCompiler builds for the machine it runs on: build on a Mac for
# the Mac app (the GitHub workflow does this).
using Pkg
Pkg.instantiate()
using PackageCompiler
root = normpath(joinpath(@__DIR__, ".."))
out = length(ARGS) >= 1 ? ARGS[1] : joinpath(root, "..", "desktop", "engine")
# one CPU target (Apple Silicon: every M chip runs apple-m1 code) keeps the build within the
# memory of a 7 GB build machine; several targets need much more
cpu = Sys.ARCH === :aarch64 && Sys.isapple() ? "apple-m1" : "generic"
create_app(root, out;
    executables = ["moftiler" => "julia_main"],
    precompile_execution_file = joinpath(@__DIR__, "precompile.jl"),
    cpu_target = cpu, filter_stdlibs = true,
    include_lazy_artifacts = true, force = true)
println("engine compiled: ", joinpath(out, "bin", "moftiler"))
