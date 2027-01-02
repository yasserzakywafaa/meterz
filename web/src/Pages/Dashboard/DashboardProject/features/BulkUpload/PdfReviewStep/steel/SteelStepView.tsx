import { Box, Button, ButtonBase, Chip, Paper, Typography } from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelLine, SteelTakeoff } from "src/shared/types/steel";
import { elementColors, fontMono } from "src/application/shared/themes";
import { useBulkUploadContext } from "../../store/Provider";
import SteelDrawing from "./SteelDrawing";
import SteelLineEdit from "./SteelLineEdit";
import { barsOf, foundIn, plansOf, shownKg, type SteelGroup, type SteelPlan, type SteelStep } from "./steelSteps";
import { floorText, reasonText } from "./steelText";

/** The weights as they are shown: rounded so that every table adds up to the total. */
type ShownKg = ReturnType<typeof shownKg>;

const STATUS_COLOR = { read: "success", estimated: "default", assumed: "info", open: "warning" } as const;
const ELEMENT_COLOR = { slab: elementColors.slab, stair: elementColors.slab, other: elementColors.slab, beam: elementColors.beam, tie_beam: elementColors.beam, column: elementColors.column, wall: elementColors.slab, footing: elementColors.footing };

const LineRow = ({ line, steel, single, kg }: { line: SteelLine; steel: SteelTakeoff; single: boolean; kg: ShownKg }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const [editing, setEditing] = useState(false);
  return (
    <Box sx={{ borderTop: "1px solid", borderColor: "divider", py: 1 }}>
      <Box sx={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: 1.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {t(`bulkUpload.steel.role.${line.role}`)}
        </Typography>
        {!single && (
          <Typography component="bdi" dir="ltr" variant="body2" sx={{ fontFamily: fontMono, fontSize: 13 }}>
            {barsOf(line)}
          </Typography>
        )}
        {line.floor && line.element === "column" && (
          <Typography variant="caption" color="textSecondary">
            {floorText(line.floor, t)}
          </Typography>
        )}
        <Typography variant="body2" sx={{ marginInlineStart: "auto", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          {line.status === "open" ? "–" : t("bulkUpload.steel.kg", { v: fmt(line.status === "assumed" ? kg.assumed([line]) : kg.of([line])) })}
        </Typography>
      </Box>
      {line.working && (
        <Typography component="div" variant="caption" color="textSecondary" sx={{ fontFamily: fontMono }}>
          <bdi dir="ltr">{line.working}</bdi>
        </Typography>
      )}
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mt: 0.5 }}>
        <Chip size="small" variant="outlined" color={STATUS_COLOR[line.status]} label={t(`bulkUpload.steel.status.${line.edited && line.status !== "open" ? "edited" : line.status}`)} />
        <Typography variant="caption" color="textSecondary" sx={{ flex: "1 1 160px" }}>
          {reasonText(line.reason, t)}
        </Typography>
        <Button size="small" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
          {t(editing ? "bulkUpload.steel.close" : line.status === "open" ? "bulkUpload.steel.complete" : "bulkUpload.steel.correct")}
        </Button>
      </Box>
      {editing && <SteelLineEdit key={`${line.kg}|${line.status}`} line={line} steel={steel} onDone={() => setEditing(false)} />}
    </Box>
  );
};

const GroupRow = ({ group, steel, open, kg, onToggle }: { group: SteelGroup; steel: SteelTakeoff; open: boolean; kg: ShownKg; onToggle: () => void }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const row = useRef<HTMLDivElement>(null);
  const color = ELEMENT_COLOR[group.lines[0].element];
  const count = Math.max(...group.lines.map((l) => l.times));
  const members = group.places.length > 1 && (group.lines[0].element === "column" || group.lines[0].element === "footing");
  const counted = group.lines.length - group.open - group.assumed;
  useEffect(() => {
    // only as far as needed: the drawing stays beside the list, so the page is the one thing that scrolls
    if (open) row.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [open]);
  return (
    <Box ref={row} sx={{ scrollMarginTop: { xs: "calc(44vh + 150px)", md: 88 }, scrollMarginBottom: 16, borderBottom: "1px solid", borderColor: "divider", bgcolor: open ? "action.hover" : undefined }} data-steel-row={group.no}>
      <ButtonBase
        onClick={onToggle}
        aria-expanded={open}
        sx={{ display: "flex", width: "100%", alignItems: "center", gap: 1.25, px: 1, py: 0.9, textAlign: "start" }}
      >
        <Box
          sx={{ minWidth: 26, px: 0.5, textAlign: "center", color: "common.white", fontFamily: fontMono, fontSize: 13, lineHeight: "22px", fontWeight: 600 }}
          style={{ background: color }}
        >
          {group.no}
        </Box>
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <Box component="bdi" dir="ltr" sx={{ fontFamily: fontMono, fontSize: 13 }}>
            {group.title}
            {members && ` × ${count}`}
          </Box>
        </Typography>
        {group.open > 0 && <Chip size="small" color="warning" variant="outlined" label={t("bulkUpload.steel.openCount", { count: group.open })} />}
        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", fontWeight: 600, minWidth: 84, textAlign: "end" }}>
          {counted ? t("bulkUpload.steel.kg", { v: fmt(kg.of(group.lines)) }) : !group.assumed && "–"}
          {counted > 0 && group.open > 0 && (
            <Typography component="span" variant="caption" color="textSecondary" sx={{ display: "block" }}>
              {t("bulkUpload.steel.partialShort")}
            </Typography>
          )}
          {group.assumed > 0 && (
            <Typography component="span" variant="caption" color="textSecondary" sx={{ display: "block" }}>
              {t("bulkUpload.steel.assumedKg", { kg: fmt(kg.assumed(group.lines)) })}
            </Typography>
          )}
        </Typography>
      </ButtonBase>
      {open && (
        <Box sx={{ paddingInlineStart: 5.5, paddingInlineEnd: 1 }}>
          {group.lines.map((l) => (
            <LineRow key={l.id} line={l} steel={steel} kg={kg} single={group.lines.length === 1} />
          ))}
        </Box>
      )}
    </Box>
  );
};

/** One step: the plan with numbers on it, and beside it the same numbers as a table. */
const SteelStepView = ({ steel, step, focus = [] }: { steel: SteelTakeoff; step: SteelStep; focus?: string[] }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { store } = useBulkUploadContext();
  const plans = useMemo(() => plansOf(steel, step), [steel, step]);
  const kg = useMemo(() => shownKg(steel), [steel]);
  const planKg = (p: SteelPlan) => fmt(kg.of(p.groups.flatMap((g) => g.lines)));
  const assumedKg = (p: SteelPlan) => fmt(kg.assumed(p.groups.flatMap((g) => g.lines)));
  // opened from a decision: at the first of its lines
  const [start] = useState(() => {
    const has = (g: SteelGroup) => g.lines.some((l) => focus.includes(l.id));
    const plan = plans.find((p) => p.groups.some(has));
    return { plan: plan?.key ?? "", group: plan?.groups.find(has)?.key ?? null };
  });
  const [planKey, setPlanKey] = useState(start.plan);
  const [selected, setSelected] = useState<string | null>(start.group);
  const [onlyOpen, setOnlyOpen] = useState(() => steel.lines.some((l) => l.status === "open" && focus.includes(l.id)));
  const plan = plans.find((p) => p.key === planKey) ?? plans[0];

  if (!plan)
    return (
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="body2" color="textSecondary">
          {t(`bulkUpload.steel.none.${step}`)}
        </Typography>
      </Paper>
    );

  const image = store.state.steelImages.find((i) => i.sheet === plan.sheet && i.page === plan.page && i.view === plan.view);
  const groups = onlyOpen && plan.open ? plan.groups.filter((g) => g.open || g.key === selected) : plan.groups;
  // columns run from floor to floor, so their plans are named by what they hold
  const nameOf = (p: SteelPlan) =>
    step === "columns"
      ? [...new Set(p.groups.map((g) => t(`bulkUpload.steel.element.${g.lines[0].element}`)))].join(", ")
      : floorText(p.floor, t);
  const hasPlans = plans.length > 1;
  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.5, sm: 2.5 } }}>
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600 }}>
        {t(`bulkUpload.steel.found.${step}`, { count: foundIn(plans, step) })}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 2, maxWidth: 680 }}>
        {t(`bulkUpload.steel.help.${step}`)}
      </Typography>
      {hasPlans && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }} role="group" aria-label={t("bulkUpload.steel.plans")}>
          {plans.map((p) => (
            <Chip
              key={p.key}
              label={`${nameOf(p)}: ${foundIn([p], step)} · ${t("bulkUpload.steel.kg", { v: planKg(p) })}${p.open || p.assumed ? ` · ${t("bulkUpload.steel.partialShort")}` : ""}`}
              variant={p === plan ? "filled" : "outlined"}
              color={p === plan ? "primary" : "default"}
              aria-pressed={p === plan}
              onClick={() => {
                setPlanKey(p.key);
                setSelected(null);
                setOnlyOpen(false);
              }}
            />
          ))}
        </Box>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 6fr) minmax(0, 5fr)", lg: "minmax(0, 8fr) minmax(0, 5fr)" }, gap: 2.5, alignItems: "start" }}>
        <SteelDrawing key={plan.key} image={image} groups={plan.groups} selected={selected} onSelect={setSelected} />
        <Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 1, minHeight: 31, mb: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              {t("bulkUpload.steel.stepTotal", { kg: planKg(plan) })}
              {plan.open + plan.assumed > 0 && ` · ${t("bulkUpload.steel.partialShort")}`}
              {plan.assumed > 0 && (
                <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block" }}>
                  {t("bulkUpload.steel.assumedKg", { kg: assumedKg(plan) })}
                </Typography>
              )}
            </Typography>
            {plan.open > 0 && (
              <Chip
                size="small"
                color="warning"
                variant={onlyOpen ? "filled" : "outlined"}
                aria-pressed={onlyOpen}
                label={t("bulkUpload.steel.onlyOpen", { count: plan.open })}
                onClick={() => setOnlyOpen((v) => !v)}
              />
            )}
          </Box>
          <Box sx={{ borderTop: "1px solid", borderColor: "divider" }}>
            {groups.map((g) => (
              <GroupRow key={g.key} group={g} steel={steel} kg={kg} open={g.key === selected} onToggle={() => setSelected((k) => (k === g.key ? null : g.key))} />
            ))}
          </Box>
        </Box>
      </Box>
    </Paper>
  );
};

export default SteelStepView;
