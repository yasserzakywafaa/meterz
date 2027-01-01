---
name: steel-takeoff
description: Take off reinforcement steel (kg by floor, element and diameter) from structural PDF drawings with the Meterz method. Use when someone asks for steel or rebar quantities, bar weights, additional bars, beam, column or footing steel, or to check someone else's steel figure against the drawings. PDF only, not DWG or Revit.
---

# Steel takeoff from PDF drawings

Code reads and calculates. You link, check and explain. **Never work out a weight, an area or a total yourself**, not even as a quick check: the same drawing must always give the same number.

## Order of work

1. Collect the sheets: plans **and** schedules. Marks on the plans (B2, S1, C3, F1) get their bars from the schedule sheets, so all PDFs go into one run.
2. Run the command (from `server/`):
   ```bash
   yarn steel:takeoff plans.pdf schedules.pdf --out steel.xlsx --json steel.json
   ```
3. Look at every sheet yourself (render the page) and check what was found, in this order. Read the chapter before you check the part:
   - [Reading a sheet](references/reading-a-sheet.md)
   - [Slab mesh](references/mesh.md)
   - [Additional bars](references/additional-bars.md)
   - [Beams and tie beams](references/beams.md)
   - [Columns and footings](references/columns-and-footings.md)
   - [Sections and details](references/sections.md)
4. Report as described in [Checks and report](references/checks-and-report.md).

The formulas, notation and defaults are in [rules.md](references/rules.md). It is generated from the code. To change a rule, change `server/src/services/steelTakeoff/rulebook.ts` and run `yarn steel:rules`. Admins can also change defaults for the app on its Steel rules page; the command does not use those changes, so if the app gives another total, look there first.

## Three rules that are never broken

- **Partial stays partial.** While anything is Open or Assumed, every total you mention carries the word "partial" and the list of what is missing.
- **Never "accurate".** Until every rule used is confirmed *and* the result was checked against a reference total for the same drawings, say what the command says, e.g. "Follows the Meterz method. Some of its rules are awaiting confirmation."
- **Open is better than a guess.** A bar without a printed length, a section whose stirrup shape is unknown, a mark without a schedule row: leave it Open and say why. Where the rulebook has a rule for such a gap that is not confirmed yet, the command gives an **Assumed** weight in a sum of its own. Report it beside the total, never in it, with the rule it rests on.
