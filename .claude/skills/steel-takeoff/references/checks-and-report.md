# Checks and report

Before you report:

- Count beam labels, additional-bar callouts, footing and column marks on the picture. They must equal what the command found. In the JSON (`--json`) every line has `at`, its box `[x0, y0, x1, y1]` in points on the upright page, `also` for the same mark elsewhere, and `times`. A beam has several lines with the same `at`; a column or footing mark has one line per kind of bar (and storey), each with `times`. Two labels on one span are counted once; the command does not say which, so name them.
- To look at a sheet, render it view by view at about 200 dpi (`pdftoppm -r 200 -png -x .. -y .. -W .. -H .. sheet.pdf out`; a whole large sheet is too coarse to read); to see what was found, draw the `at` boxes on it (points × 200 / 72).
- Look at every line under "Not read", when there are any, and at every line whose `reason` says its width was read from the text only.
- Compare the sections with the plans ([Sections and details](sections.md)).
- Look for notes with a condition ("if the soil replacement is more than 2 m, ..."). The command does not apply them. Report them as a question.
- Slab areas cannot be checked by eye to the centimetre. The JSON gives only the net area. Say that it is measured by code and was not checked.
- Compare kg/m³ per element with the client's BOQ or a similar job. A large difference is a question, not a correction.
- Run the command twice. The results must be identical.

Report, in this order:

1. The total **with its label**, e.g. "12,300 kg (partial: 4 kinds of bars still open)", and the sentence "Follows the engineer's method. Not yet confirmed by the engineer."
2. The table by floor and element, with the number of read, estimated and open lines.
3. What is open and why. The number in front counts members: 37 column links can be 11 lines.
   **Then, under its own heading, what you found on the drawings that the command does not list.** Do not change the command's label; say "The total is also partial because of these".
4. What rests on rules the engineer has not confirmed, in kg.
5. What is not included: laps, hooks, starter bars, column bars below the top of the tie beams, chairs, waste.
6. When comparing with another takeoff: each difference in kg with its reason. Do not assume either side is right.

Attach the workbook. Its formulas are live, so a corrected length changes the total.
