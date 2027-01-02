import { Box, ButtonBase, Tab, Tabs, Typography } from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { Drawing, DrawingElement, DrawingShape } from "src/shared/types/drawing";
import type { SteelLine } from "src/shared/types/steel";
import { elementColors } from "src/application/shared/themes";
import { isolate } from "src/shared/utils/isolate";
import { floorText } from "../PdfReviewStep/steel/steelText";
import { shownKg } from "../PdfReviewStep/steel/steelSteps";
import { useBulkUploadContext } from "../store/Provider";
import DrawingSheet from "./DrawingSheet";
import ElementDetails, { type Picked } from "./ElementDetails";
import { allDrawings, drawingKey, drawingNames, elementsOf, firstDrawing, markGroups, shapeAt, type ElementOnDrawing } from "./drawingFacts";

/** Height of the drawing on a phone, where it stays in view above the list. */
const PHONE_HEIGHT = "44vh";
/** Beside the list: with the title and the tabs, the whole of it fits in the window. */
const DESK_HEIGHT = "clamp(440px, calc(100vh - 290px), 820px)";

/** Opens one line of the takeoff on its drawing; `at` makes the same line open again. */
export interface ShowLine {
  id: string;
  at: number;
}

/** The sums of one drawing, element by element; a row opens its tab. */
const Overview = ({ elements, kgOf, assumedOf, onOpen }: { elements: ElementOnDrawing[]; kgOf: (on: ElementOnDrawing) => number; assumedOf: (on: ElementOnDrawing) => number; onOpen: (e: DrawingElement) => void }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  return (
    <Box data-drawing-overview>
      <Typography variant="h6" component="h4" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.drawings.onThis")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
        {t("bulkUpload.drawings.onThisHint")}
      </Typography>
      {elements.map((on) => {
        const kg = kgOf(on);
        const m3 = on.concrete.reduce((a, r) => a + r.volumeM3, 0) + on.rows.reduce((a, r) => a + r.concrete_m3, 0);
        const assumed = assumedOf(on);
        const open = on.lines.filter((l) => l.status === "open").length;
        const values = [kg > 0 && t("bulkUpload.steel.kg", { v: fmt(kg) }), m3 > 0 && `${fmt(m3)} m³`, assumed > 0 && t("bulkUpload.steel.assumedKg", { kg: fmt(assumed) }), open > 0 && t("bulkUpload.drawings.missingCount", { count: open })].filter(Boolean) as string[];
        return (
          <ButtonBase key={on.element} onClick={() => onOpen(on.element)} sx={{ width: "100%", display: "flex", gap: 1.25, py: 1.25, borderTop: "1px solid", borderColor: "divider", textAlign: "start", "&:hover": { bgcolor: "action.hover" } }}>
            <Box sx={{ width: 14, height: 14, bgcolor: elementColors[on.element], flexShrink: 0 }} />
            <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
              {t(`bulkUpload.steel.element.${on.element}`)}
            </Typography>
            <Typography variant="body2" color={values.length ? "textPrimary" : "textSecondary"} sx={{ fontVariantNumeric: "tabular-nums", textAlign: "end" }}>
              {values.length
                ? values.map((v) => (
                    <Box key={v} component="span" sx={{ display: "block" }}>
                      {isolate(v)}
                    </Box>
                  ))
                : t(on.shapes.length && on.shapes.every((s) => s.table) ? "bulkUpload.drawings.schedule" : "bulkUpload.drawings.shown")}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
};

/**
 * The Drawing explorer: the uploaded drawings, one at a time. A tab per element colours it on the drawing, dims the rest and lists
 * what was counted of it here. The same for PDF, DWG and models, on every page that shows a takeoff.
 */
const DrawingExplorer = ({ show }: { show?: ShowLine | null }) => {
  const { t } = useTranslation("dashboard");
  const { aggregatedResult: result, pdfTakeoff, drawings: sent } = useBulkUploadContext().store.state;
  const steel = result?.steel;
  const drawings = useMemo(() => allDrawings(sent, steel), [sent, steel]);
  const kg = useMemo(() => (steel ? shownKg(steel) : null), [steel]);
  const [at, setAt] = useState<number | null>(null);
  const [element, setElement] = useState<DrawingElement | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLDivElement>(null);

  const index = Math.min(at ?? firstDrawing(drawings), Math.max(0, drawings.length - 1));
  const drawing = drawings[index] as Drawing | undefined;
  const all = useMemo(() => drawings.map((d) => elementsOf(d, drawings, steel, pdfTakeoff)), [drawings, steel, pdfTakeoff]);
  const elements = all[index] ?? [];
  const on = elements.find((e) => e.element === element);
  const groups = useMemo(() => (on ? markGroups(on.lines) : []), [on]);
  const group = groups.find((g) => g.key === picked?.group);
  const member = group?.members.find((m) => m.key === picked?.member);
  const places = useMemo(() => (member ? member.places : (group?.members.flatMap((m) => m.places) ?? [])), [group, member]);

  const open = (i: number, e: DrawingElement | null = element, p: Picked | null = null) => {
    setAt(i);
    setElement(e && all[i]?.some((x) => x.element === e) ? e : null);
    setPicked(p);
  };

  /** the row of one line, or the one a shape on the drawing belongs to */
  const rowOf = (x: ElementOnDrawing, is: (l: SteelLine, places: [number, number, number, number][]) => boolean): Picked | null => {
    for (const g of markGroups(x.lines)) for (const m of g.members) if (m.lines.some((l) => is(l, m.places))) return g.members.length > 1 ? { group: g.key, member: m.key } : { group: g.key };
    return null;
  };

  useEffect(() => {
    if (!show) return;
    const i = all.findIndex((list) => list.some((x) => x.lines.some((l) => l.id === show.id)));
    const x = all[i]?.find((e) => e.lines.some((l) => l.id === show.id));
    if (!x) return;
    open(i, x.element, rowOf(x, (l) => l.id === show.id));
    root.current?.scrollIntoView({ block: "start" });
  }, [show]);

  // the chosen drawing stays visible in the list of drawings
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>("[aria-current=true]");
    if (el) nav.current!.scrollTo({ left: el.offsetLeft - 48 });
  }, [index]);

  if (!drawing) return null;

  const pick = (shape: DrawingShape) => {
    const x = elements.find((e) => e.element === shape.element);
    const own = x?.shapes ?? [];
    setElement(shape.element);
    setPicked(x ? rowOf(x, (_, ps) => ps.some((p) => shapeAt(own, p) === shape)) : null);
  };
  const other = on && !on.counted ? all.findIndex((list) => list.some((x) => x.element === on.element && x.counted)) : -1;
  const names = drawingNames(drawings);
  const nameOf = ({ title, number }: (typeof names)[number]) => (title ? floorText(title, t) : t(number?.of === "drawing" ? "bulkUpload.drawings.numbered" : "bulkUpload.review.sheet", { n: number?.n }));
  const below = ({ sheet, page }: (typeof names)[number]) => sheet ?? (page ? t("bulkUpload.review.sheet", { n: page }) : null);

  return (
    <Box ref={root} component="section" aria-labelledby="takeoff-drawings" sx={{ mt: 4, mb: 4, scrollMarginTop: 72 }} data-drawings={drawings.length}>
      <Typography id="takeoff-drawings" variant="h6" component="h3" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.drawings.title")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>
        {t("bulkUpload.drawings.hint")}
      </Typography>

      <Box sx={{ border: "1px solid", borderColor: "divider", bgcolor: "background.paper" }}>
        {drawings.length > 1 && (
          <Box ref={nav} component="nav" aria-label={t("bulkUpload.drawings.nav")} sx={{ display: "flex", overflowX: "auto", position: "relative", borderBottom: "1px solid", borderColor: "divider" }}>
            {drawings.map((d, i) => (
              <ButtonBase
                key={`${drawingKey(d)}|${i}`}
                onClick={() => open(i)}
                aria-current={i === index}
                sx={{
                  flex: "0 0 auto",
                  maxWidth: 260,
                  flexDirection: "column",
                  alignItems: "flex-start",
                  textAlign: "start",
                  px: 2,
                  py: 1,
                  borderInlineEnd: "1px solid",
                  borderColor: "divider",
                  bgcolor: i === index ? "action.selected" : undefined,
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Typography variant="body2" noWrap sx={{ fontWeight: i === index ? 700 : 500, maxWidth: "100%" }}>
                  <bdi>{nameOf(names[i])}</bdi>
                </Typography>
                {below(names[i]) && (
                  <Typography variant="caption" color="textSecondary" noWrap sx={{ maxWidth: "100%" }}>
                    <bdi>{below(names[i])}</bdi>
                  </Typography>
                )}
              </ButtonBase>
            ))}
          </Box>
        )}

        <Tabs
          value={on ? element : "all"}
          onChange={(_, v) => open(index, v === "all" ? null : v)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          aria-label={t("bulkUpload.drawings.tabs")}
          slotProps={{ indicator: { sx: { height: 4, bgcolor: on ? elementColors[on.element] : "text.primary" } } }}
          sx={{ borderBottom: "1px solid", borderColor: "divider", "& .MuiTab-root": { minHeight: 48, flexDirection: "row", gap: 1, textTransform: "none", color: "text.primary" }, "& .MuiTabs-scrollButtons.Mui-disabled": { opacity: 0.3 } }}
        >
          <Tab value="all" label={t("bulkUpload.drawings.all")} />
          {elements.map((e) => (
            <Tab key={e.element} value={e.element} icon={<Box component="span" sx={{ width: 12, height: 12, bgcolor: elementColors[e.element] }} />} iconPosition="start" label={t(`bulkUpload.steel.element.${e.element}`)} data-element-tab={e.element} />
          ))}
        </Tabs>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.9fr) minmax(320px, 1fr)" } }}>
          <Box sx={{ position: { xs: "sticky", md: "static" }, top: { xs: 56, sm: 64 }, zIndex: 2, height: { xs: PHONE_HEIGHT, md: DESK_HEIGHT }, borderBottom: { xs: "1px solid", md: 0 }, borderInlineEnd: { md: "1px solid" }, borderColor: { xs: "divider", md: "divider" } }}>
            <DrawingSheet key={drawingKey(drawing)} drawing={drawing} element={on ? element : null} places={places} mark={(member?.lines[0] ?? group?.members[0].lines[0])?.mark ?? ""} onPick={pick} />
          </Box>
          <Box sx={{ p: 2, height: { md: DESK_HEIGHT }, overflowY: { md: "auto" } }}>
            {on ? (
              <ElementDetails
                on={on}
                drawing={drawing}
                steel={steel}
                kg={kg}
                picked={picked}
                onPick={setPicked}
                elsewhere={other >= 0 ? { name: nameOf(names[other]), open: () => open(other, on.element) } : undefined}
              />
            ) : elements.length ? (
              <Overview elements={elements} kgOf={(x) => x.rows.reduce((a, r) => a + r.steel_kg, 0) || (kg?.of(x.lines) ?? 0)} assumedOf={(x) => kg?.assumed(x.lines) ?? 0} onOpen={(e) => open(index, e)} />
            ) : (
              <Typography variant="body2" color="textSecondary">
                {t("bulkUpload.drawings.nothing")}
              </Typography>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default DrawingExplorer;
