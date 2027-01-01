# Beams and tie beams

1. Every beam label (`B2 (250X600)`) needs one span on the plan and one row in the beam schedule.
2. The span runs from column to column, or to the beam it ends on. Two labels on one span count once.
3. Bars: A1 and A2 bottom, C6 hangers, C1 to C4 special top bars (they run past each end; how far is in [rules.md](rules.md)), F1 and G1 stirrups.
   - C1 only on external spans: not on a span that continues at both ends.
   - C5 is shared by two beams and its length is not given: Open.
4. Side bars come from the drawing's note and depend on the depth below the slab. When the answer changes with the slab beside the beam, it is Open.
5. Stepped sections (`120/250X1000`) hold the same straight bars, but their stirrup shape is not known: stirrups and side bars are Open. A note may call them "broken beams" and give them their own closed stirrups and side bars. If the sections show other bars than the note, report it as an open question.
6. Tie beams have their own schedule on the foundation sheet. Same formulas, awaiting confirmation.
