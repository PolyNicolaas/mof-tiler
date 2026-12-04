# Natural tilings for a list of named nets (resumable).
# usage: julia --project=engine engine/test/batch_nets.jl names.txt out.tsv
using MofTiler, Graphs
haskey(ENV, "MOFTILER_TIMELIMIT") || (ENV["MOFTILER_TIMELIMIT"] = "600")   # stop runaway nets only
names = filter(!isempty, strip.(readlines(ARGS[1])))
out = ARGS[2]
done = isfile(out) ? Set(first.(split.(filter(!isempty, readlines(out)), '\t'))) : Set{String}()
open(out, "a") do io
    for n in names
        n in done && continue
        t0 = time()
        row = try
            occursin(' ', n) && error("not a net name in the archive")
            g = MofTiler.net_by_name(n)
            res, _, group = MofTiler.tile_net(g; depth=7)
            # nets with large rings (18-24) need a deeper ring search
            res.ok || ((res, _, group) = MofTiler.tile_net(g; depth=10))
            [n, string(nv(g)), group, res.ok ? MofTiler.signature(res) : "(none)", res.ok ? "ok" : last(res.log)]
        catch err
            [n, "", "", "(error)", sprint(showerror, err)[1:min(end, 80)]]
        end
        push!(row, string(round(time() - t0, digits=1)))
        println(io, join(replace.(row, '\t' => ' ', '\n' => ' '), '\t')); flush(io)
    end
end
