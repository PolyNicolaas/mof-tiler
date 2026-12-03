# Validate the CIF -> net -> natural tiling pipeline on real MOF structures.
#
# usage: julia --project=engine engine/test/validate_mofs.jl out.tsv file1.cif file2.cif ...
#
# For each CIF, three independent checks:
#   net    : the net found by CrystalNets.jl vs the net reported in the literature (EXPECTED_NET)
#   ideal  : the tiling built on the crystal's own geometry vs the tiling of the same net in its
#            ideal symmetric embedding (catches geometry problems)
#   iza    : for zeolite-type nets (most ZIFs), the tiling vs the IZA-SC natural-tiling sheet
using MofTiler, JSON3, Graphs

# Literature nets (RCSR symbols). Only entries we are confident of; others are reported unchecked.
const EXPECTED_NET = Dict(
    "IRMOF-1" => "pcu", "IRMOF-2" => "pcu", "IRMOF-3" => "pcu", "IRMOF-4" => "pcu", "IRMOF-5" => "pcu",
    "IRMOF-6" => "pcu", "IRMOF-7" => "pcu", "IRMOF-8" => "pcu", "IRMOF-10" => "pcu", "IRMOF-12" => "pcu",
    "IRMOF-14" => "pcu", "IRMOF-16" => "pcu", "IRMOF-1-Ar" => "pcu",
    "Cu-BTC" => "tbo", "HKUST-1" => "tbo", "UIO-66" => "fcu", "UiO-66" => "fcu", "MOF-801" => "fcu",
    "Zr-TPDC" => "fcu", "ZnBDCdabco" => "pcu",
    "ZIF-8" => "sod", "ZIF-7" => "sod", "ZIF-9" => "sod", "ZIF-90" => "sod", "ZIF-67" => "sod",
    "ZIF-11" => "rho", "ZIF-12" => "rho", "ZIF-71" => "rho", "ZIF-93" => "rho", "ZIF-96" => "rho", "ZIF-97" => "rho",
    "ZIF-20" => "lta", "ZIF-10" => "mer", "ZIF-6" => "gis", "ZIF-3" => "dft",
    "ZIF-68" => "gme", "ZIF-69" => "gme", "ZIF-69-crystal" => "gme", "ZIF-4" => "cag", "ZIF-1" => "crb", "ZIF-2" => "crb",
    "MIL-88A-dry" => "acs", "MIL-88A-open" => "acs", "MIL-88B-dry" => "acs", "MIL-88B-open" => "acs",
    "MIL-88C-dry" => "acs", "MIL-88C-open" => "acs", "MIL-88D-dry" => "acs", "MIL-88D-open" => "acs",
    "NU-100SP" => "rht", "NU-108-Cu" => "rht", "NU-108-Zn" => "rht", "PCN-61" => "rht", "PCN-68" => "rht",
    "UMCM-1" => "muo", "MOF-177" => "qom", "MOF-200" => "qom",
    "MIL-100" => "moo", "MIL-101" => "mtn-e", "MOF-14" => "pto", "PCN-700" => "bcu",
)

const IZA = let f = joinpath(@__DIR__, "iza_expected.json")
    isfile(f) ? JSON3.read(read(f, String)) : Dict()
end

symdict(s) = begin   # "[4^6.6^8]+2[4^6]" -> Dict(sorted face list => reduced count)
    c = Dict{Vector{Pair{Int,Int}},Int}()
    for m in eachmatch(r"(\d*)\[([^\]]+)\]", s)
        n = isempty(m[1]) ? 1 : parse(Int, m[1])
        d = sort([parse(Int, a) => parse(Int, b) for (a, b) in (split(x, '^') for x in split(m[2], '.'))])
        c[d] = get(c, d, 0) + n
    end
    isempty(c) && return c
    g = reduce(gcd, values(c)); Dict(k => v ÷ g for (k, v) in c)
end
iza_sig(code) = begin
    haskey(IZA, Symbol(code)) || return nothing
    e = IZA[Symbol(code)]; haskey(e, :signature) || return nothing
    c = Dict{Vector{Pair{Int,Int}},Int}()
    for x in e[:signature]
        d = sort([parse(Int, String(k)) => Int(v) for (k, v) in pairs(x[2])]); c[d] = get(c, d, 0) + Int(x[1])
    end
    g = reduce(gcd, values(c)); Dict(k => v ÷ g for (k, v) in c)
end
firstname(s) = (m = match(r":\s*([A-Za-z0-9\-]+)", s); m === nothing ? strip(s) : m[1])

open(ARGS[1], "a") do io
    for path in ARGS[2:end]
        name = splitext(basename(path))[1]
        t0 = time()
        row = try
            res, net, _ = MofTiler.tile_crystal(path; depth=7)
            found = firstname(net.name)
            # the IZA code, only when CrystalNets names the net as a zeolite too ("sod, SOD")
            mz = match(r"\b(-?[A-Z]{3})\b", net.name); zeo = mz === nothing ? "" : mz[1]
            exp = get(EXPECTED_NET, name, "")
            netcheck = isempty(exp) ? "unchecked" : (found == exp ? "OK" : "DIFF(expected $exp)")
            sig = res.ok ? MofTiler.signature(res) : "(none)"
            frame = any(occursin("ideal frame, without atoms", l) for l in res.log) ? "ideal-frame(graph differs)" :
                    any(occursin("used the crystal geometry", l) for l in res.log) ? "crystal-frame(topology from crystal)" : "crystal-frame"
            ideal = try
                r2, _, _ = MofTiler.tile_net(MofTiler.net_by_name(found); depth=7)
                symdict(MofTiler.signature(r2)) == symdict(sig) ? "OK" : "DIFF(" * MofTiler.signature(r2) * ")"
            catch
                "n/a"
            end
            iz = iza_sig(zeo)
            izacheck = iz === nothing ? "n/a" : (iz == symdict(sig) ? "OK" : "DIFF")
            [name, found, netcheck, sig, ideal, izacheck, frame, string(nv(net.graph))]
        catch err
            [name, "ERROR", sprint(showerror, err)[1:min(end, 100)], "", "", "", "", ""]
        end
        push!(row, "$(round(time() - t0, digits=1))s")
        println(io, join(replace.(row, '\t' => ' ', '\n' => ' '), '\t')); flush(io)
        println(stderr, join(row[1:4], "  "))
    end
end
