import { Box, Tab, Tabs, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { elementColors, fontMono } from "src/application/shared/themes";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { SAMPLE_ROWS, SAMPLE_TOTAL, SampleElement } from "./sampleTakeoff";

// 1 m = 20 units. Columns A–D every 6 m, rows 1–3 every 5 m.
const X = [84, 204, 324, 444];
const Y = [78, 178, 278];
const F = 40; // footing 2.0 m
const C = 9; // column 0.4 m
const B = 7; // tie beam 0.3 m

const Drawing = ({ active }: { active: SampleElement | null }) => {
  const { t } = useTranslation("page");
  const layer = (element: SampleElement) => ({
    color: elementColors[element],
    opacity: active && active !== element ? 0.16 : 1,
    transition: "opacity 160ms var(--ease-out)",
  });
  const dim = { fontSize: 10.5, fill: "currentColor", textAnchor: "middle" as const };

  return (
    <Box
      component="svg"
      viewBox="0 0 512 366"
      role="img"
      aria-label={t("features.sheet.drawingAlt")}
      sx={{
        display: "block",
        width: "100%",
        height: "auto",
        direction: "ltr",
        fontFamily: fontMono,
        color: "text.secondary",
        "& text": { letterSpacing: "-0.02em" },
      }}
    >
      {/* Grid lines and bubbles */}
      <g stroke="currentColor" strokeWidth="0.75" fill="none" opacity="0.75">
        {X.map((x) => (
          <path key={x} d={`M${x} 36V322`} strokeDasharray="14 3 2 3" />
        ))}
        {Y.map((y) => (
          <path key={y} d={`M42 ${y}H484`} strokeDasharray="14 3 2 3" />
        ))}
        {X.map((x) => (
          <circle key={x} cx={x} cy="25" r="11" />
        ))}
        {Y.map((y) => (
          <circle key={y} cx="31" cy={y} r="11" />
        ))}
      </g>
      <g fontSize="11.5" fontWeight="600" fill="currentColor" textAnchor="middle">
        {X.map((x, i) => (
          <text key={x} x={x} y="29">
            {"ABCD"[i]}
          </text>
        ))}
        {Y.map((y, i) => (
          <text key={y} x="31" y={y + 4}>
            {i + 1}
          </text>
        ))}
      </g>

      {/* Footings, with the blinding outline around them */}
      <Box component="g" sx={layer("footing")}>
        {Y.flatMap((y) =>
          X.map((x) => (
            <g key={`${x}-${y}`} stroke="currentColor">
              <rect x={x - F / 2 - 2} y={y - F / 2 - 2} width={F + 4} height={F + 4} fill="none" strokeWidth="0.6" strokeDasharray="3 2" />
              <rect x={x - F / 2} y={y - F / 2} width={F} height={F} fill="currentColor" fillOpacity="0.14" strokeWidth="1.25" />
            </g>
          )),
        )}
        {/* Bars both ways in footing D1, and its callout */}
        <g stroke="currentColor" strokeWidth="0.8">
          {[-15, -10, -5, 5, 10, 15].map((o) => (
            <path key={o} d={`M${X[3] - 17} ${Y[0] + o}h34M${X[3] + o} ${Y[0] - 17}v34`} />
          ))}
        </g>
      </Box>

      {/* Tie beams, clear between footings */}
      <Box component="g" sx={layer("tie_beam")}>
        <g fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.1">
          {Y.flatMap((y) =>
            X.slice(1).map((x, i) => (
              <rect key={`h${x}-${y}`} x={X[i] + F / 2} y={y - B / 2} width={x - X[i] - F} height={B} />
            )),
          )}
          {X.flatMap((x) =>
            Y.slice(1).map((y, i) => (
              <rect key={`v${x}-${y}`} x={x - B / 2} y={Y[i] + F / 2} width={B} height={y - Y[i] - F} />
            )),
          )}
        </g>
        <text x={(X[0] + X[1]) / 2} y={Y[1] - 8} fontSize="10.5" fontWeight="600" fill="currentColor" textAnchor="middle">
          TB1 300×600
        </text>
      </Box>

      {/* Columns */}
      <Box component="g" sx={layer("column")}>
        <g fill="currentColor">
          {Y.flatMap((y) => X.map((x) => <rect key={`${x}-${y}`} x={x - C / 2} y={y - C / 2} width={C} height={C} />))}
        </g>
      </Box>

      {/* Footing callout, in the open bay between C and D */}
      <Box component="g" sx={layer("footing")}>
        <path d={`M${X[2] + 21} ${Y[1] + 21}l5 7`} fill="none" stroke="currentColor" strokeWidth="0.9" />
        <text x={X[2] + 14} y={Y[1] + 40} fontSize="10.5" fontWeight="600" fill="currentColor">
          F1 2000×2000×600
        </text>
        <text x={X[2] + 14} y={Y[1] + 54} fontSize="10.5" fill="currentColor">
          T16@150 B.W.
        </text>
      </Box>

      {/* Dimensions */}
      <g stroke="currentColor" strokeWidth="0.75" fill="none">
        <path d={`M${X[0]} 340H${X[3]}`} />
        {X.map((x) => (
          <path key={x} d={`M${x} 334v12M${x - 4} 344l8 -8`} />
        ))}
      </g>
      {X.slice(1).map((x, i) => (
        <text key={x} x={(X[i] + x) / 2} y="357" {...dim}>
          6000
        </text>
      ))}
    </Box>
  );
};

const ELEMENTS: SampleElement[] = ["footing", "tie_beam", "column"];

/**
 * The drawing view of a takeoff in small: a tab colours its element on the drawing and dims the rest, here and in the
 * BOQ measured from it. Pointing at a row does the same.
 */
const TakeoffSheet = () => {
  const { t } = useTranslation("page");
  const n = useNumberFormat();
  const { t: app } = useTranslation("dashboard");
  const [chosen, setChosen] = useState<SampleElement | null>(null);
  const [pointed, setPointed] = useState<SampleElement | null>(null);
  const active = pointed ?? chosen;

  const cell = { py: 1.25, px: 1, borderBottom: 1, borderColor: "divider", verticalAlign: "top", textAlign: "start" } as const;
  const num = { ...cell, textAlign: "end", whiteSpace: "nowrap" } as const;
  const wide = { display: { xs: "none", sm: "table-cell" } } as const;
  const head = { ...cell, py: 1, color: "text.secondary", fontWeight: 600, fontSize: "0.8125rem", borderColor: "borderStrong" } as const;

  return (
    <Box
      component="figure"
      sx={{ m: 0, border: 1, borderColor: "text.primary", bgcolor: "background.paper", overflow: "hidden" }}
    >
      <Tabs
        value={chosen ?? "all"}
        onChange={(_, v) => setChosen(v === "all" ? null : v)}
        variant="scrollable"
        scrollButtons={false}
        aria-label={app("bulkUpload.drawings.tabs")}
        slotProps={{ indicator: { sx: { height: 4, bgcolor: chosen ? elementColors[chosen] : "text.primary" } } }}
        sx={{ borderBottom: 1, borderColor: "borderStrong", "& .MuiTab-root": { minHeight: 48, flexDirection: "row", gap: 1, color: "text.primary" } }}
      >
        <Tab value="all" label={app("bulkUpload.drawings.all")} />
        {ELEMENTS.map((e) => (
          <Tab key={e} value={e} icon={<Box component="span" sx={{ width: 12, height: 12, bgcolor: elementColors[e] }} />} iconPosition="start" label={app(`bulkUpload.steel.element.${e}`)} />
        ))}
      </Tabs>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 5fr) minmax(0, 7fr)" } }}>
        {/* The sheet, with its title block */}
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            borderInlineEnd: { md: 1 },
            borderBottom: { xs: 1, md: 0 },
            borderColor: { xs: "borderStrong", md: "borderStrong" },
          }}
        >
          <Box sx={{ p: { xs: 1, sm: 2 }, flexGrow: 1, display: "grid", alignItems: "center" }}>
            <Drawing active={active} />
          </Box>
          <Box
            sx={{
              display: "flex",
              borderTop: 1,
              borderColor: "borderStrong",
              fontSize: "0.8125rem",
              "& > div": { px: 1.5, py: 1, borderInlineStart: 1, borderColor: "divider" },
              "& > div:first-of-type": { flexGrow: 1, borderInlineStart: 0, fontWeight: 600 },
            }}
          >
            <div>{t("features.sheet.drawingTitle")}</div>
            <Box sx={{ fontFamily: fontMono }}>
              <bdi>S-101.dwg</bdi>
            </Box>
            <Box sx={{ fontFamily: fontMono }}>1:100</Box>
          </Box>
        </Box>

        {/* The BOQ */}
        <Box sx={{ display: "flex", flexDirection: "column", p: { xs: 1.5, sm: 2.5 }, pt: { xs: 1, sm: 1.5 } }}>
          <Box
            component="table"
            onMouseLeave={() => setPointed(null)}
            sx={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem", fontVariantNumeric: "tabular-nums" }}
          >
            <Typography component="caption" variant="caption" sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" }}>
              {t("features.sheet.tableCaption")}
            </Typography>
            <thead>
              <tr>
                <Box component="th" scope="col" sx={{ ...head, width: 44 }}>
                  {t("features.sheet.item")}
                </Box>
                <Box component="th" scope="col" sx={head}>
                  {t("features.sheet.description")}
                </Box>
                <Box component="th" scope="col" sx={{ ...head, textAlign: "end" }}>
                  {t("features.sheet.quantity")}
                </Box>
                <Box component="th" scope="col" sx={{ ...head, ...wide, textAlign: "end" }}>
                  {t("features.sheet.rate")}
                </Box>
                <Box component="th" scope="col" sx={{ ...head, textAlign: "end" }}>
                  {t("features.sheet.amount")}
                </Box>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_ROWS.map((row, i) => (
                <Box
                  component="tr"
                  key={row.key}
                  onMouseEnter={() => setPointed(row.element)}
                  sx={{
                    opacity: active && active !== row.element ? 0.35 : 1,
                    transition: "opacity 160ms var(--ease-out)",
                    "@media (hover: hover)": { "&:hover": { bgcolor: "background.default" } },
                  }}
                >
                  <Box component="td" sx={{ ...cell, whiteSpace: "nowrap" }}>
                    <Box
                      component="span"
                      aria-hidden
                      sx={{ display: "inline-block", width: 9, height: 9, marginInlineEnd: 1, bgcolor: elementColors[row.element] }}
                    />
                    {i + 1}
                  </Box>
                  <Box component="td" sx={{ ...cell, lineHeight: 1.45 }}>
                    {t(`features.sheet.rows.${row.key}`)}
                  </Box>
                  <Box component="td" sx={num}>
                    {n(row.quantity)} {row.unit}
                  </Box>
                  <Box component="td" sx={{ ...num, ...wide }}>
                    {n(row.rate)}
                  </Box>
                  <Box component="td" sx={{ ...num, fontWeight: 600 }}>
                    {n(row.amount)}
                  </Box>
                </Box>
              ))}
            </tbody>
          </Box>

          <Box
            sx={{
              mt: "auto",
              pt: 2,
              px: 1,
              display: "flex",
              flexWrap: "wrap",
              gap: 2,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {t("features.sheet.exportsTo")}{" "}
              <Box component="span" sx={{ color: "text.primary", fontWeight: 600 }}>
                {t("features.sheet.exportFormats")}
              </Box>
            </Typography>
            <Typography sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
              {t("features.sheet.total")} <bdi>€ {n(SAMPLE_TOTAL)}</bdi>
            </Typography>
          </Box>
        </Box>
      </Box>
      <Typography
        component="figcaption"
        variant="caption"
        sx={{ px: 2, py: 1, borderTop: 1, borderColor: "divider", color: "text.secondary", bgcolor: "background.default" }}
      >
        {t("features.sheet.note")}
      </Typography>
    </Box>
  );
};

export default TakeoffSheet;
