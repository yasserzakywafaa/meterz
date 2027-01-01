# Slab mesh

`T10-200 TOP / T12-200 BOT` is two layers, each running both ways.

1. Is there one mesh for the whole floor, or several with their own hatch? With more than one kind, the areas must be linked to zones first. Until then they are Open.
2. The net area is the outline, less openings, less stairs, less panels with their own mark (S1, S2). Openings drawn with a cross are voids. The command gives only the result, so look on the plan for openings and panels it could have missed and report them.
3. A slab mark takes its bars from the slab schedule. Its bottom bars run both ways. Its top bars (C1) have no given length: Assumed over the edges of the panel (rule SLAB-TOP) until that rule is confirmed.
4. Quick sense check: T12-200 bottom with T10-200 top is 15.05 kg per m² of slab.
