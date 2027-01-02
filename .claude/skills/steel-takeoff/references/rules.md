# Steel rules

<!-- Generated from server/src/services/steelTakeoff/rulebook.ts by `yarn steel:rules`. Do not edit here. -->

A note on the drawing always comes before a rule or default here.

## Notation

| On the drawing | Meaning |
|---|---|
| `T12-200, T12@200` | bars of 12 mm diameter, one every 200 mm |
| `3T12` | exactly 3 bars of 12 mm diameter |
| `R8-150` | mild steel bar of 8 mm diameter, one every 150 mm (usually stirrups) |
| `L = 2400` | the length of one bar, 2400 mm |
| `T&B` | the same bars in the top and in the bottom |
| `TOP / BOT` | top layer / bottom layer |
| `A1, A2` | first and second row of bottom bars in a beam |
| `C1` | special top bars of an external span |
| `C2, C3, C4` | special top bars |
| `C5` | common top bars over a support shared by two beams or slabs |
| `C6` | stirrup hangers |
| `F1, G1` | stirrups near the supports, stirrups in the middle |
| `B2 (250X600)` | beam type 2, 250 mm wide and 600 mm deep |

Weight per metre = d² / 162.2 (d in mm), to three figures as in bar tables: Ø8 0.395, Ø10 0.617, Ø12 0.888, Ø16 1.58, Ø18 2.00.

## Rules

| ID | Item | Formula | Notes | Confirmed |
|---|---|---|---|---|
| MESH | Slab mesh | net area × directions × (1000 / spacing) × kg/m, for each layer | Top and bottom are separate layers. A mesh note runs both ways (2 directions). A slab mark (S1) gets its bars from the slab schedule. | yes |
| AREA | Net slab area | slab outline − voids, separately for each thickness | Measured by software from the outline and the drawing scale. Zones of different thickness or mesh are never added together first. | yes |
| ADD-SET | Additional bars, spread over a width | (width / spacing) × L × kg/m | L is printed beside the bar; the width is printed on the arrow that crosses it. Each direction is its own record: two crossed bars are two records. Without a printed L or width the set is Open. | yes |
| ADD-COUNT | Additional bars, counted | count × faces × drawn bar length × kg/m | For notes like 3T12 T&B beside a drawn bar line (T&B = 2 faces). The length is measured, so the line is Estimated. | **awaiting confirmation** |
| ADD-DRAWN | Additional bars without a printed length | (width / spacing) × drawn length × kg/m | The bar drawn beside its note is measured with the scale of the drawing. Without a drawn bar or an arrow the set stays Open. | **awaiting confirmation** |
| ADD-PART | Slab part with its own bars | area × (1000 / spacing) × kg/m, for each layer | The bars are taken in one direction, as they are drawn. The general mesh is not counted in this part. | **awaiting confirmation** |
| SLAB-TOP | Top bars of slab marks | (edges of the panel / spacing) × 2 × reach × kg/m | The bars cross every edge of the panel and reach the same distance to both sides. An outer edge is taken like an inner one. | **awaiting confirmation** |
| STAIR | Stair bars | share of the stair area × slope × (1000 / spacing) × kg/m | The stair area on the plan is shared equally between its bar notes, and the slope of the flights is added. | **awaiting confirmation** |
| STARTER | Stair starter bars | count × length × kg/m | The length is a number of bar diameters. Without drawn crosses the starters stay Open. | **awaiting confirmation** |
| BEAM-BOTTOM | Beam bottom bars (A1 + A2) | count × beam length × kg/m |  | yes |
| BEAM-TOP | Beam special top bars (C1 to C4) | count × (beam length + 2 × extension) × kg/m | The bars run past both ends of the beam. C1 is for external spans only. | yes |
| BEAM-HANGER | Stirrup hangers (C6) | count × beam length × kg/m | When the schedule gives none, the default hangers are used. | yes |
| BEAM-LINK | Beam stirrups (F1, G1) | 2 × (width + depth) × (zone length / spacing) × kg/m | F1 is the closer spacing near the supports, G1 the middle. Wide beams have 4 branches: the same stirrup twice. | yes |
| BEAM-SIDE | Beam side bars | 2 × rows × beam length × kg/m | From the drawing's own note; without one, the default side bars are used. Rows = depth below the slab / spacing of the rows, rounded up, less one. | yes |
| BEAM-COMMON | Common top bars over a support (C5) | count × (support + 2 × reach) × kg/m | Counted once for each support that two beams share, with the bars the schedule gives for that pair of beams. | **awaiting confirmation** |
| BEAM-SUPPORT | Top bars near the supports | count × share of the span × beam length × kg/m, for each end they belong to | For schedules that give the continuous top bars and the extra ones apart. Bars over an inner support belong to each end where the beam carries on, bars at an outer end to the others. | **awaiting confirmation** |
| STEP-LINK | Stirrups of stepped beams | 2 × (width + other width + depth) × (zone length / spacing) × kg/m | One closed stirrup around each part of the section. Where the step is does not change the weight. | **awaiting confirmation** |
| STEP-SIDE | Side bars of stepped beams | 2 × rows × beam length × kg/m | From the drawing's note for broken beams; without one, the default side bars are used. | **awaiting confirmation** |
| SIDE-SLAB | Side bars between two slab thicknesses | 2 × rows × beam length × kg/m | When the plan has several thicknesses and they would give different side bars, the thinnest slab is used. | **awaiting confirmation** |
| TIE-BEAM | Tie beams | (top + bottom count) × length × kg/m, and stirrups as for beams | From the tie beam schedule. A tie beam without a number is the type a written note names, or the only type of its size. | **awaiting confirmation** |
| SHORT-PIECE | Short piece of a beam | bars and stirrups as for its beam, over the piece that is left | For a mark on a short piece beside another beam in the same line: the length is what the other beam leaves. | **awaiting confirmation** |
| COLUMN-BAR | Column bars | count × storey height × kg/m | The height is the difference between the printed levels. Laps and starter bars are not included. | **awaiting confirmation** |
| COLUMN-LINK | Column links | 2 × (width + depth) × (storey height / spacing) × kg/m | The outer link. An inner link of a shape code has its own rule. | **awaiting confirmation** |
| COLUMN-INNER | Inner column links | 2 × (width + inner depth) × (storey height / spacing) × kg/m | Half of the bars stand on each long side, evenly spread. The inner link goes around all but the corner bars; with one inner bar on a side it is a tie across the column. | **awaiting confirmation** |
| STOREY-EVEN | Height of a storey without a printed level | (level above − level below) / number of storeys between them | Only between two floors with a printed level, and only when the storeys come out between 2.60 and 5.50 m high. | **awaiting confirmation** |
| WALL | Wall bars | both faces: (length / spacing) × storey height up, (height / spacing) × length along; the bars at each end × 2 × height | The spaced bars stand in both faces of the wall, and the counted bars at both ends. | **awaiting confirmation** |
| WALL-TIE | Ties through a wall | (length / spacing) × (height / spacing) × 2 × thickness × kg/m | The printed spacing is used along the wall and up it. One tie is twice as long as the wall is thick. | **awaiting confirmation** |
| FOOTING | Footing mesh | each way: (side / spacing) × other side × kg/m, bottom and top | Sizes of the reinforced concrete, not the plain concrete under it. A footing without a mark is the only type of the schedule with its drawn size. | **awaiting confirmation** |
| COPIES | Identical floors and buildings | weight of one × number of identical ones | Only when the drawing or the user says they are identical; the number is shown. | yes |
| TOTAL | Total | sum of all lines; also per diameter and per m³ of concrete | Full precision until the final sum. Open lines are never in the total, and the total is then called partial. | yes |

## Status of a line and of a total

- **Read**: Every number is printed on the drawing.
- **Estimated**: The line uses a default, or a length or area measured on the drawing.
- **Open**: Something is missing. The line is listed with its reason and is never in the total.
- **Assumed**: The drawing leaves one thing out and a written rule supplies it. Until that rule is confirmed, the weight stands in a sum of its own, never in the total.
- **Partial**: While anything is open or assumed, every total says partial. No screen and no setting can hide it.
- **Unconfirmed**: A rule that is awaiting confirmation is used, and the result says which rules and how many kilograms.
- **Accurate**: A result may be called accurate only when nothing is open, every rule it used is confirmed, and it was checked against a reference total.
- **Steel in sections**: Steel drawn only in sections is one open line for each sheet. A person can confirm that the sections were compared and nothing is missing. That closes this line only, is kept with who and when, and can be undone.
- **Corrections**: A value corrected in the review counts for that takeoff only. It is recorded with the old and the new value, who and when. It never changes a rule or a default.

## What the AI may do

- **Code reads and calculates**: Software reads the bars, tables, scale, areas and lengths, and numbers them. The same drawing always gives the same numbers.
- **The AI only points**: It links two numbered things: a bar to its printed length or width, a mark to its schedule row, a slab zone to its mesh, a beam to the slab beside it, or a bar to a stair.
- **Never a weight**: The AI never returns a weight, an area or a total, and it cannot give a number of its own. Code calculates them.
- **Every link is checked**: A link to something that is not on the sheet is refused and listed. What stays unlinked stays open for a person.
- **Notes are shown, not applied**: When a written note may change a rule, the AI points at it and a person decides.

## Defaults

Used when the drawing does not say. A default with a question is used until the question is answered.

| Default | Used now | Rules | Open question |
|---|---|---|---|
| Weight of a bar per metre | d² / 162.2, to three figures as in bar tables | TOTAL |  |
| Number of bars | exactly width / spacing | ADD-SET, ADD-DRAWN, WALL, FOOTING | Is the number of bars exactly width / spacing, or rounded up plus one? |
| Number of stirrups | exactly length / spacing | BEAM-LINK, STEP-LINK, TIE-BEAM, SHORT-PIECE, COLUMN-LINK, COLUMN-INNER | Are stirrups counted exactly, or as whole stirrups per metre (150 mm = 6)? |
| Beam length | between the centres of the supports | BEAM-BOTTOM, BEAM-TOP, BEAM-HANGER, BEAM-LINK, BEAM-SIDE, BEAM-SUPPORT, STEP-LINK, STEP-SIDE, SIDE-SLAB, TIE-BEAM | Is the beam length taken between column centres or clear between faces? |
| Top bars past each end of the beam | 1 m | BEAM-TOP | How far do special top bars run past each end? |
| Stirrup size | the full section | BEAM-LINK, STEP-LINK, TIE-BEAM, SHORT-PIECE, COLUMN-LINK, COLUMN-INNER | Is the stirrup size the full section, or less cover plus hooks? |
| Cover, when it is taken off the stirrup | 25 mm | BEAM-LINK, STEP-LINK, TIE-BEAM, SHORT-PIECE, COLUMN-LINK, COLUMN-INNER |  |
| Hooks of one stirrup, when they are added | 200 mm | BEAM-LINK, STEP-LINK, TIE-BEAM, SHORT-PIECE, COLUMN-LINK, COLUMN-INNER |  |
| Part of the beam with the closer F1 stirrups | 50 % | BEAM-LINK, STEP-LINK, TIE-BEAM | How long are the F1 and G1 stirrup zones? |
| Beam width from which stirrups have 4 branches | 400 mm | BEAM-LINK, TIE-BEAM |  |
| Hangers when the schedule gives none | Bars 2, Diameter 10 mm | BEAM-HANGER |  |
| Side bars when the drawing has no note | Bars in a row 2, Diameter 10 mm, A row every 300 mm, Deeper below the slab than 600 mm | BEAM-SIDE, STEP-SIDE, SIDE-SLAB |  |
| Top bars past each side of a support | 1 m | SLAB-TOP, BEAM-COMMON | How far do common top bars and the top bars of slab marks reach past the support? |
| Top bars near a support, part of the beam length | At an inner support, to each side 30 %, At an outer end 25 %, Of a cantilever, with the part behind its support 250 % | BEAM-SUPPORT | How long are the extra top bars near the supports? |
| Slope of a stair, added to its area on the plan | 15 % | STAIR |  |
| Length of a stair starter, in bar diameters | 100 Ø | STARTER | How long is a stair starter bar? |
| Laps and waste | 0 % | TOTAL | What percentage is added for laps and waste? |

Other open questions:

- Are the rules that fill a gap right? Now: calculated, and shown as Assumed beside the total.
- Are the rules marked as unconfirmed right? Now: used, and every result says so.

Never included until there is a rule: laps, hooks and bends, starter bars, column bars below the top of the tie beams, chairs and spacers, waste.
