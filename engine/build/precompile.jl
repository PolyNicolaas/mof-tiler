# Runs while the engine is compiled, so the code a tiling needs is compiled ahead of time.
using MofTiler
root = normpath(joinpath(@__DIR__, "..", ".."))
tmp = mktempdir()
ENV["MOFTILER_CACHE"] = tmp
for cif in ("toy-pcu.cif", "MOF-5.cif")
    src = joinpath(root, "app", "examples", cif)
    isfile(src) && MofTiler.cli(["cif", src, "--out", joinpath(tmp, cif * ".json"), "--no-cache"])
end
MofTiler.cli(["net", "pcu", "--out", joinpath(tmp, "pcu.json"), "--no-cache", "--relaxed"])
