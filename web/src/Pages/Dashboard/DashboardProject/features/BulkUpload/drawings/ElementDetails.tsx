import { Box, ButtonBase, Link, Typography } from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { Drawing } from "src/shared/types/drawing";
import type { SteelLine, SteelTakeoff } from "src/shared/types/steel";
import { elementColors, fontMono } from "src/application/shared/themes";
import { isolate } from "src/shared/utils/isolate";
import type { ShownKg } from "../PdfReviewStep/steel/steelSteps";
import { reasonText } from "../PdfReviewStep/steel/steelText";
import BarLine from "./BarLine";
import { markGroups, type ElementOnDrawing, type MarkGroup, type Member } from "./drawingFacts";

/** What is open in the list: a mark, and one member of it. */
export interface Picked {
  group: string;
  member?: string;
}

/** One of the three kinds of figures: counted, assumed or missing. They are never added together. */
const Figure = ({ label, value, hint, color }: { label: string; value: ReactNode; hint?: ReactNode; color: string }) => (
  <Box sx={{ display: "grid", gridTemplateColumns: "10px minmax(0, 1fr) auto", columnGap: 1, alignItems: "baseline", py: 0.5 }}>
    <Box sx={{ width: 10, height: 10, bgcolor: color }} />
    <Typography variant="body2">{label}</Typography>
    <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
      {value}
    </Typography>
    {hint && (
      <Typography variant="caption" color="textSecondary" sx={{ gridColumn: "2 / 4" }}>
        {hint}
      </Typography>
    )}
  </Box>
);

const Weight = ({ lines, kg }: { lines: SteelLine[]; kg: ShownKg }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const counted = lines.some((l) => l.status !== "open" && l.status !== "assumed");
  const assumed = lines.some((l) => l.status === "assumed");
  const open = lines.filter((l) => l.status === "open").length;
  return (
    <Typography variant="body2" component="span" sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", textAlign: "end", fontWeight: 600 }}>
      {counted && t("bulkUpload.steel.kg", { v: fmt(kg.of(lines)) })}
      {assumed && (
        <Typography component="span" variant="caption" color="textSecondary" sx={{ display: "block" }}>
          {t("bulkUpload.steel.assumedKg", { kg: fmt(kg.assumed(lines)) })}
        </Typography>
      )}
      {open > 0 && (
        <Typography component="span" variant="caption" color="textSecondary" sx={{ display: "block" }}>
          {t("bulkUpload.drawings.missingCount", { count: open })}
        </Typography>
      )}
    </Typography>
  );
};

/** A row that opens: a mark, or one member of it. */
const Row = ({ title, count, lines, kg, open, inner, onToggle, children }: { title: string; count?: number; lines: SteelLine[]; kg: ShownKg; open: boolean; inner?: boolean; onToggle: () => void; children: ReactNode }) => {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // only as far as needed: the drawing stays in view beside or above the list
    if (open) row.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [open]);
  return (
    <Box ref={row} sx={{ borderTop: "1px solid", borderColor: "divider", scrollMarginTop: { xs: "calc(44vh + 130px)", md: 8 } }} data-drawing-row={title}>
      <ButtonBase onClick={onToggle} aria-expanded={open} sx={{ width: "100%", display: "flex", gap: 1, alignItems: "center", py: inner ? 0.75 : 1, textAlign: "start", bgcolor: open && !inner ? "action.hover" : undefined, "&:hover": { bgcolor: "action.hover" } }}>
        <ExpandMoreIcon fontSize="small" sx={{ color: "text.secondary", transform: open ? "none" : "rotate(-90deg)", "[dir=rtl] &": { transform: open ? "none" : "rotate(90deg)" }, transition: "transform 150ms" }} />
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <bdi>{title}</bdi>
          {!!count && (
            <Typography component="span" variant="body2" color="textSecondary">
              {" "}
              × {count}
            </Typography>
          )}
        </Typography>
        <Weight lines={lines} kg={kg} />
      </ButtonBase>
      {open && <Box sx={{ paddingInlineStart: inner ? 3.5 : 2, pb: 1 }}>{children}</Box>}
    </Box>
  );
};

interface ElementDetailsProps {
  on: ElementOnDrawing;
  steel?: SteelTakeoff | null;
  kg: ShownKg | null;
  picked: Picked | null;
  onPick: (picked: Picked | null) => void;
  /** the drawing where this element was counted, when it is not this one */
  elsewhere?: { name: string; open: () => void };
  drawing: Drawing;
}

/** What was counted of one element on one drawing: the sums first, then every mark with its bars. */
const ElementDetails = ({ on, steel, kg, picked, onPick, elsewhere, drawing }: ElementDetailsProps) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const groups = useMemo(() => markGroups(on.lines), [on]);
  const open = on.lines.filter((l) => l.status === "open");
  const assumed = kg?.assumed(on.lines) ?? 0;
  const why = [...new Set(open.map((l) => reasonText(l.reason, t)))];
  const concreteM3 = on.concrete.reduce((a, r) => a + r.volumeM3, 0) + on.rows.reduce((a, r) => a + r.concrete_m3, 0);
  const members = on.concrete.reduce((a, r) => a + (r.needs ? 0 : r.count), 0);
  const needs = (["height", "size"] as const).map((n) => [n, on.concrete.filter((r) => r.needs === n).reduce((a, r) => a + r.count, 0)] as const).filter(([, n]) => n > 0);
  const rowSteel = on.rows.reduce((a, r) => a + r.steel_kg, 0);
  const color = elementColors[on.element];
  const name = (g: MarkGroup) => (g.kind === "mark" ? g.mark || t(`bulkUpload.steel.element.${on.element}`) : t(`bulkUpload.drawings.${g.kind}`));
  const toggleGroup = (g: MarkGroup) => onPick(picked?.group === g.key ? null : { group: g.key });
  const toggleMember = (g: MarkGroup, m: Member) => onPick(picked?.member === m.key ? { group: g.key } : { group: g.key, member: m.key });

  return (
    <Box data-element-details={on.element}>
      <Typography variant="h6" component="h4" sx={{ fontWeight: 600, mb: 0.5, display: "flex", alignItems: "center", gap: 1 }}>
        <Box component="span" sx={{ width: 14, height: 14, bgcolor: color, flexShrink: 0 }} />
        {t(`bulkUpload.steel.element.${on.element}`)}
      </Typography>

      {!on.counted && (
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
          {on.shapes.every((s) => s.table)
            ? t("bulkUpload.drawings.table")
            : elsewhere
              ? t("bulkUpload.drawings.elsewhere", { drawing: isolate(elsewhere.name) })
              : t("bulkUpload.drawings.seen")}{" "}
          {elsewhere && (
            <Link component="button" type="button" variant="body2" onClick={elsewhere.open} sx={{ fontWeight: 600, verticalAlign: "baseline", textAlign: "start" }}>
              {t("bulkUpload.drawings.openThat")}
            </Link>
          )}
        </Typography>
      )}

      {on.counted && (
        <Box sx={{ mb: 1.5 }}>
          {(on.lines.length > 0 || rowSteel > 0) && <Figure color={color} label={t("bulkUpload.drawings.counted")} value={t("bulkUpload.steel.kg", { v: fmt(rowSteel || (kg?.of(on.lines) ?? 0)) })} />}
          {assumed > 0 && <Figure color="info.main" label={t("bulkUpload.drawings.assumed")} value={t("bulkUpload.steel.kg", { v: fmt(assumed) })} hint={t("bulkUpload.drawings.assumedHint")} />}
          {open.length > 0 && <Figure color="warning.main" label={t("bulkUpload.drawings.missing")} value={t("bulkUpload.drawings.missingCount", { count: open.length })} hint={why.slice(0, 3).join("; ")} />}
          {concreteM3 > 0 && (
            <Figure color="text.disabled" label={members > 1 ? t("bulkUpload.drawings.concreteOf", { count: members }) : t("bulkUpload.review.concrete")} value={`${fmt(concreteM3)} m³`} />
          )}
          {needs.map(([n, count]) => (
            <Figure key={n} color="warning.main" label={t("bulkUpload.drawings.missingConcrete")} value={`× ${count}`} hint={t(n === "height" ? "bulkUpload.drawings.noHeight" : "bulkUpload.drawings.noSize")} />
          ))}
          {on.shapes.length > 0 && on.shapes.every((s) => s.place) && (
            <Typography variant="caption" color="textSecondary">
              {t(drawing.images.length ? "bulkUpload.drawings.places" : "bulkUpload.drawings.boxes")}
            </Typography>
          )}
        </Box>
      )}

      {steel && kg && groups.map((g) => {
        const lines = g.members.flatMap((m) => m.lines);
        const isOpen = picked?.group === g.key;
        const alone = g.members.length === 1;
        return (
          <Row key={g.key} title={alone && g.kind !== "mark" ? `${name(g)} ${g.members[0].title}` : name(g)} count={g.count > 1 ? g.count : undefined} lines={lines} kg={kg} open={isOpen} onToggle={() => toggleGroup(g)}>
            {alone
              ? lines.map((l) => <BarLine key={l.id} line={l} steel={steel} kg={kg} single={false} />)
              : g.members.map((m) => (
                  <Row key={m.key} inner title={m.title} lines={m.lines} kg={kg} open={picked?.member === m.key} onToggle={() => toggleMember(g, m)}>
                    {m.lines.map((l) => (
                      <BarLine key={l.id} line={l} steel={steel} kg={kg} single={m.lines.length === 1} />
                    ))}
                  </Row>
                ))}
          </Row>
        );
      })}

      {on.rows.map((r, i) => (
        <Box key={i} sx={{ borderTop: "1px solid", borderColor: "divider", py: 1 }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 2 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              <bdi>{r.title}</bdi>
            </Typography>
            <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums", marginInlineStart: "auto", textAlign: "end" }}>
              {[r.concrete_m3 > 0 && `${fmt(r.concrete_m3)} m³`, r.steel_kg > 0 && t("bulkUpload.steel.kg", { v: fmt(r.steel_kg) })].filter(Boolean).map((v) => isolate(v as string)).join(", ")}
            </Typography>
          </Box>
          <Typography component="div" variant="caption" color="textSecondary" sx={{ fontFamily: fontMono, overflowWrap: "anywhere" }}>
            <bdi dir="ltr">{r.basis}</bdi>
          </Typography>
        </Box>
      ))}

      {on.concrete.some((r) => !r.needs) && (
        <Box sx={{ borderTop: "1px solid", borderColor: "divider", pt: 1.5, mt: groups.length ? 1.5 : 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
            {t("bulkUpload.review.concrete")}
          </Typography>
          {on.concrete.filter((r) => !r.needs).map((r) => (
            <Box key={r.key} sx={{ display: "flex", justifyContent: "space-between", gap: 2, py: 0.375 }}>
              <Typography variant="body2">
                <bdi>{r.mark || t(`bulkUpload.steel.element.${on.element}`)}</bdi>
                {r.count > 1 && <Typography component="span" variant="body2" color="textSecondary"> × {r.count}</Typography>}
              </Typography>
              <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{fmt(r.volumeM3)} m³</Typography>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
};

export default ElementDetails;
