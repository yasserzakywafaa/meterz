import { Box, Paper, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Price } from "./types";
import { usePriceFormat } from "./usePriceFormat";

/** One series over time: line + hover crosshair with the value and date. */
const HistoryChart = ({ points, currency, unit }: { points: Price[]; currency: string; unit: string }) => {
  const { t } = useTranslation("dashboard");
  const { money, day, unitLabel } = usePriceFormat();
  const theme = useTheme();
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at about its display width, so the labels keep their size on a phone.
  const isNarrow = useMediaQuery(theme.breakpoints.down("sm"));
  const W = isNarrow ? 340 : 1100;
  const H = isNarrow ? 220 : 280;
  const pad = { l: 64, r: 16, t: 16, b: 28 };
  const series = points.filter((p) => p.currency === currency);
  if (series.length < 2) {
    return (
      <Typography variant="body2" color="textSecondary">
        {t("marketPrices.chartLater")}
      </Typography>
    );
  }
  const xs = series.map((p) => Date.parse(p.day));
  const ys = series.map((p) => p.price);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const span = hi - lo || hi * 0.05 || 1;
  const y0 = Math.max(0, lo - span * 0.15);
  const y1 = hi + span * 0.15;
  const sx = (t: number) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const ticks = [y0, (y0 + y1) / 2, y1];
  const line = series.map((p, i) => `${i ? "L" : "M"}${sx(xs[i]).toFixed(1)},${sy(p.price).toFixed(1)}`).join("");
  const color = theme.vars.palette.primary.main;
  const ink = theme.vars.palette.text.secondary;
  const grid = theme.vars.palette.divider;
  const h = hover != null ? series[hover] : null;

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const box = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const t = x0 + ((e.clientX - box.left) / box.width) * (x1 - x0);
    let best = 0;
    xs.forEach((x, i) => {
      if (Math.abs(x - t) < Math.abs(xs[best] - t)) best = i;
    });
    setHover(best);
  };

  return (
    <Box dir="ltr" sx={{ position: "relative", width: "100%" }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={t("marketPrices.chartLabel", { count: series.length, from: money(ys[0]), to: money(ys[ys.length - 1]), unit: `${currency}/${unitLabel(unit)}` })}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={grid} strokeWidth={1} />
            <text x={pad.l - 8} y={sy(v) + 4} textAnchor="end" fontSize={13} fill={ink}>
              {money(v)}
            </text>
          </g>
        ))}
        <text x={pad.l} y={H - 8} fontSize={13} fill={ink}>
          {day(series[0].day)}
        </text>
        <text x={W - pad.r} y={H - 8} fontSize={13} fill={ink} textAnchor="end">
          {day(series[series.length - 1].day)}
        </text>
        <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {h && (
          <g>
            <line x1={sx(xs[hover!])} x2={sx(xs[hover!])} y1={pad.t} y2={H - pad.b} stroke={ink} strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={sx(xs[hover!])} cy={sy(h.price)} r={5} fill={color} stroke={theme.vars.palette.background.paper} strokeWidth={2} />
          </g>
        )}
        <rect
          x={pad.l}
          y={pad.t}
          width={W - pad.l - pad.r}
          height={H - pad.t - pad.b}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        />
      </svg>
      {h && (
        <Paper
          variant="outlined"
          sx={{
            position: "absolute",
            top: 0,
            left: `${(sx(xs[hover!]) / W) * 100}%`,
            transform: sx(xs[hover!]) > W * 0.7 ? "translateX(-105%)" : "translateX(8px)",
            px: 1.25,
            py: 0.75,
            pointerEvents: "none",
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {money(h.price)} {h.currency}/{unitLabel(h.unit)}
          </Typography>
          <Typography variant="caption" color="textSecondary">
            {day(h.day)} · {h.sourceName}
          </Typography>
        </Paper>
      )}
    </Box>
  );
};

export default HistoryChart;
