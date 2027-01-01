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

Weight per metre = d² / 162.2 (d in mm), to three figures as in the engineer's tables: Ø8 0.395, Ø10 0.617, Ø12 0.888, Ø16 1.58, Ø18 2.00.

## Rules

| ID | Item | Formula | Notes | Confirmed by the engineer |
|---|---|---|---|---|
| MESH | Slab mesh | net area × directions × (1000 / spacing) × kg/m, for each layer | Top and bottom are separate layers. A mesh note runs both ways (2 directions). A slab mark (S1) gets its bars from the slab schedule. | yes |
| AREA | Net slab area | slab outline − voids, separately for each thickness | Measured by software from the outline and the drawing scale. Zones of different thickness or mesh are never added together first. | yes |
| ADD-SET | Additional bars, spread over a width | (width / spacing) × L × kg/m | L is printed beside the bar; the width is printed on the arrow that crosses it. Each direction is its own record: two crossed bars are two records. Without a printed L or width the set is Open. | yes |
| ADD-COUNT | Additional bars, counted | count × faces × drawn bar length × kg/m | For notes like 3T12 T&B beside a drawn bar line (T&B = 2 faces). The length is measured, so the line is Estimated. | **not yet** |
| BEAM-BOTTOM | Beam bottom bars (A1 + A2) | count × beam length × kg/m |  | yes |
| BEAM-TOP | Beam special top bars (C1 to C4) | count × (beam length + 2 × extension) × kg/m | The extension is 1 m past each end. C1 is for external spans only. | yes |
| BEAM-HANGER | Stirrup hangers (C6) | count × beam length × kg/m | 2T10 when the schedule does not give any. | yes |
| BEAM-LINK | Beam stirrups (F1, G1) | 2 × (width + depth) × (zone length / spacing) × kg/m | F1 is the closer spacing near the supports, G1 the middle. Beams 400 mm wide or more have 4 branches: the same stirrup twice. | yes |
| BEAM-SIDE | Beam side bars | 2 × rows × beam length × kg/m | From the drawing's own note, e.g. 2T10 every 300 mm when the beam is more than 600 mm deep below the slab. Rows = depth below slab / 300, rounded up, less one. | yes |
| TIE-BEAM | Tie beams | (top + bottom count) × length × kg/m, and stirrups as for beams | From the tie beam schedule. | **not yet** |
| COLUMN-BAR | Column bars | count × storey height × kg/m | The height is the difference between the printed levels. Laps and starter bars are not included. | **not yet** |
| COLUMN-LINK | Column links | 2 × (width + depth) × (storey height / spacing) × kg/m | The outer link. An inner link of a shape code is Open until its size is known. | **not yet** |
| FOOTING | Footing mesh | each way: (side / spacing) × other side × kg/m, bottom and top | Sizes of the reinforced concrete, not the plain concrete under it. | **not yet** |
| COPIES | Identical floors and buildings | weight of one × number of identical ones | Only when the drawing or the user says they are identical; the number is shown. | yes |
| TOTAL | Total | sum of all lines; also per diameter and per m³ of concrete | Full precision until the final sum. Open lines are never in the total, and the total is then called partial. | yes |

## Status of a line

- **Read**: every number is printed on the drawing.
- **Estimated**: uses a default or a length or area measured on the drawing.
- **Open**: something is missing. It is never in the total, and the total is then called partial.

## Defaults until the engineer answers

| Question | Used now |
|---|---|
| Is the number of bars exactly width / spacing, or rounded up plus one? | exactly width / spacing |
| Are stirrups counted exactly, or as whole stirrups per metre (150 mm = 6)? | exactly length / spacing |
| Is the beam length taken between column centres or clear between faces? | between centres |
| Do special top bars always run 1 m past each end? | yes, 1 m |
| Is the stirrup size the full section, or less cover plus hooks? | the full section |
| How long are the F1 and G1 stirrup zones? | half of the beam each |
| What percentage is added for laps and waste? | 0%, listed as not included |
| How long are the C5 common bars and the top bars of slab marks (S1, S2)? | left Open |
| Are the column, footing and tie beam rules right? | used, marked as not confirmed |

Hangers when none are given: 2T10. Top bar extension: 1 m at each end.

Never included until there is a rule: laps, hooks and bends, starter bars, column bars below the top of the tie beams, chairs and spacers, waste.
