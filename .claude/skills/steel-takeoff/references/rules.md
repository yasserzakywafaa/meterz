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
| BEAM-BOTTOM | Beam bottom bars (A1 + A2) | count × beam length × kg/m |  | yes |
| BEAM-TOP | Beam special top bars (C1 to C4) | count × (beam length + 2 × extension) × kg/m | The bars run past both ends of the beam. C1 is for external spans only. | yes |
| BEAM-HANGER | Stirrup hangers (C6) | count × beam length × kg/m | When the schedule gives none, the default hangers are used. | yes |
| BEAM-LINK | Beam stirrups (F1, G1) | 2 × (width + depth) × (zone length / spacing) × kg/m | F1 is the closer spacing near the supports, G1 the middle. Wide beams have 4 branches: the same stirrup twice. | yes |
| BEAM-SIDE | Beam side bars | 2 × rows × beam length × kg/m | From the drawing's own note; without one, the default side bars are used. Rows = depth below the slab / spacing of the rows, rounded up, less one. | yes |
| TIE-BEAM | Tie beams | (top + bottom count) × length × kg/m, and stirrups as for beams | From the tie beam schedule. | **awaiting confirmation** |
| COLUMN-BAR | Column bars | count × storey height × kg/m | The height is the difference between the printed levels. Laps and starter bars are not included. | **awaiting confirmation** |
| COLUMN-LINK | Column links | 2 × (width + depth) × (storey height / spacing) × kg/m | The outer link. An inner link of a shape code is Open until its size is known. | **awaiting confirmation** |
| FOOTING | Footing mesh | each way: (side / spacing) × other side × kg/m, bottom and top | Sizes of the reinforced concrete, not the plain concrete under it. | **awaiting confirmation** |
| COPIES | Identical floors and buildings | weight of one × number of identical ones | Only when the drawing or the user says they are identical; the number is shown. | yes |
| TOTAL | Total | sum of all lines; also per diameter and per m³ of concrete | Full precision until the final sum. Open lines are never in the total, and the total is then called partial. | yes |

## Status of a line and of a total

- **Read**: Every number is printed on the drawing.
- **Estimated**: The line uses a default, or a length or area measured on the drawing.
- **Open**: Something is missing. The line is listed with its reason and is never in the total.
- **Partial**: While anything is open, every total says partial. No screen and no setting can hide it.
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
| Number of bars | exactly width / spacing | ADD-SET, FOOTING | Is the number of bars exactly width / spacing, or rounded up plus one? |
| Number of stirrups | exactly length / spacing | BEAM-LINK, TIE-BEAM, COLUMN-LINK | Are stirrups counted exactly, or as whole stirrups per metre (150 mm = 6)? |
| Beam length | between the centres of the supports | BEAM-BOTTOM, BEAM-TOP, BEAM-HANGER, BEAM-LINK, BEAM-SIDE, TIE-BEAM | Is the beam length taken between column centres or clear between faces? |
| Top bars past each end of the beam | 1 m | BEAM-TOP | How far do special top bars run past each end? |
| Stirrup size | the full section | BEAM-LINK, TIE-BEAM, COLUMN-LINK | Is the stirrup size the full section, or less cover plus hooks? |
| Cover, when it is taken off the stirrup | 25 mm | BEAM-LINK, TIE-BEAM, COLUMN-LINK |  |
| Hooks of one stirrup, when they are added | 200 mm | BEAM-LINK, TIE-BEAM, COLUMN-LINK |  |
| Part of the beam with the closer F1 stirrups | 50 % | BEAM-LINK | How long are the F1 and G1 stirrup zones? |
| Beam width from which stirrups have 4 branches | 400 mm | BEAM-LINK, TIE-BEAM |  |
| Hangers when the schedule gives none | Bars 2, Diameter 10 mm | BEAM-HANGER |  |
| Side bars when the drawing has no note | Bars in a row 2, Diameter 10 mm, A row every 300 mm, Deeper below the slab than 600 mm | BEAM-SIDE |  |
| Laps and waste | 0 % | TOTAL | What percentage is added for laps and waste? |

Other open questions:

- How long are the C5 common bars and the top bars of slab marks (S1, S2)? Now: left Open.
- Are the rules marked as unconfirmed right? Now: used, and every result says so.

Never included until there is a rule: laps, hooks and bends, starter bars, column bars below the top of the tie beams, chairs and spacers, waste.
