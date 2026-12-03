# Natural tilings of reference nets, checked against published signatures
# (Blatov et al. 2007; IZA-SC tiling database; NU-1301 paper, Li et al. 2017).
using MofTiler, Test

const EXPECTED = Dict(
    "pcu" => "[4^6]",
    "dia" => "[6^4]",
    "sod" => "[4^6.6^8]",
    "srs" => "[10^3]",
    "fcu" => "[3^8]+2[3^4]",
    "lta" => "[4^12.6^8.8^6]+[4^6.6^8]+3[4^6]",
    "fau" => "[4^18.6^4.12^4]+[4^6.6^8]+2[4^6.6^2]",
    "mtn" => "[5^12.6^4]+2[5^12]",
    "cds" => "[6^2.8^2]",
    "nun" => "[10^12.12^4]+2[10^12]+2[8^6.12^2]+17[8^6]+18[8^5.10^2]",
)

@testset "natural tilings" begin
    for (name, sig) in sort(collect(EXPECTED))
        res, _, _ = MofTiler.tile_net(MofTiler.net_by_name(name); depth=6)
        @test res.ok
        @test MofTiler.signature(res) == sig
        println(rpad(name, 5), MofTiler.signature(res))
    end
end

# A MOF from its CIF: UiO-66 cleaned by hand in the app (disorder resolved, water removed).
# Run with the cleaned file at MOFTILER_UIO66 (CIFs from the CSD are not redistributed here).
if haskey(ENV, "MOFTILER_UIO66")
    @testset "UiO-66 from its CIF" begin
        res, net, _ = MofTiler.tile_crystal(ENV["MOFTILER_UIO66"])
        @test occursin("fcu", net.name)
        @test MofTiler.signature(res) == "[3^8]+2[3^4]"
    end
end
