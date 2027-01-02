import { Box, Button, ButtonGroup, Typography } from "@mui/material";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import type { SteelElement, SteelImage } from "src/shared/types/steel";
import { elementColors, fontMono } from "src/application/shared/themes";
import type { SteelGroup } from "./steelSteps";

const COLOR: Record<SteelElement, string> = {
  slab: elementColors.slab,
  stair: elementColors.slab,
  other: elementColors.slab,
  beam: elementColors.beam,
  tie_beam: elementColors.beam,
  column: elementColors.column,
  wall: elementColors.slab,
  footing: elementColors.footing,
};
const ZOOMS = [1, 1.5, 2, 3, 4];

interface SteelDrawingProps {
  image?: SteelImage;
  groups: SteelGroup[];
  selected: string | null;
  onSelect: (key: string) => void;
}

/** The plan with a number at every place a bar was read. Look and click only: values are changed in the table. */
const SteelDrawing = ({ image, groups, selected, onSelect }: SteelDrawingProps) => {
  const { t } = useTranslation("dashboard");
  const frame = useRef<HTMLDivElement>(null);
  /** width of the whole drawing at 100%: as large as fits, in both directions */
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);

  const [x0, y0, x1, y1] = image?.clip ?? [0, 0, 1, 1];
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setWidth(Math.min(el.clientWidth, (parseFloat(getComputedStyle(el).maxHeight) - 2 || Infinity) * ((x1 - x0) / (y1 - y0))));
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [image]);

  const perPt = (width * zoom) / (x1 - x0);

  // bring the chosen number into view, close enough to read the bars beside it
  useEffect(() => {
    const at = groups.find((g) => g.key === selected)?.places[0];
    if (at && zoom < 2) setZoom(2);
  }, [selected]);
  useEffect(() => {
    const el = frame.current;
    const at = groups.find((g) => g.key === selected)?.places[0];
    if (!el || !at || !width) return;
    el.scrollTo({
      left: ((at[0] + at[2]) / 2 - x0) * perPt - el.clientWidth / 2,
      top: ((at[1] + at[3]) / 2 - y0) * perPt - el.clientHeight / 2,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, [selected, perPt]);

  if (!image)
    return (
      <Typography variant="body2" color="textSecondary" sx={{ p: 2, border: "1px solid", borderColor: "divider" }}>
        {t("bulkUpload.steel.noPicture")}
      </Typography>
    );

  const px = 1 / (perPt || 1);
  const size = 15 * px;
  return (
    // it stays in view while the list beside it (on a phone: under it) scrolls with the page
    <Box sx={{ position: "sticky", top: { xs: 56, md: 72 }, zIndex: 2, bgcolor: "background.paper", py: 1, my: -1 }} data-steel-drawing>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, mb: 1 }}>
        <Typography variant="body2" color="textSecondary" dir="auto">
          {image.sheet} · {image.title}
        </Typography>
        <ButtonGroup size="small" variant="outlined" dir="ltr" aria-label={t("bulkUpload.steel.zoom")}>
          <Button
            aria-label={t("bulkUpload.steel.zoomOut")}
            disabled={zoom === ZOOMS[0]}
            onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])}
          >
            −
          </Button>
          <Button onClick={() => setZoom(1)} sx={{ minWidth: 64, fontVariantNumeric: "tabular-nums" }}>
            {Math.round(zoom * 100)}%
          </Button>
          <Button
            aria-label={t("bulkUpload.steel.zoomIn")}
            disabled={zoom === ZOOMS[ZOOMS.length - 1]}
            onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])}
          >
            +
          </Button>
        </ButtonGroup>
      </Box>
      {/* a drawing reads left to right in every language */}
      <Box
        ref={frame}
        dir="ltr"
        tabIndex={0}
        role="group"
        aria-label={t("bulkUpload.steel.drawing")}
        sx={{ overflow: "auto", maxHeight: { xs: "44vh", md: "calc(100vh - 190px)" }, minHeight: { md: 320 }, border: "1px solid", borderColor: "divider", bgcolor: "common.white" }}
      >
        <Box sx={{ position: "relative", mx: "auto" }} style={{ width: width ? width * zoom : "100%" }}>
          <Box component="img" src={image.src} alt="" sx={{ display: "block", width: "100%" }} />
          <Box
            component="svg"
            viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
          >
            {width > 0 &&
              [...groups].sort((a, b) => Number(a.key === selected) - Number(b.key === selected)).map((g) => {
                const on = g.key === selected;
                const color = COLOR[g.lines[0].element];
                const wide = size * (String(g.no).length > 1 ? 0.55 * String(g.no).length + 0.5 : 1.1);
                return (
                  <g key={g.key} onClick={() => onSelect(g.key)} style={{ cursor: "pointer" }} data-steel-no={g.no}>
                    <title>{`${g.no}. ${g.title}`}</title>
                    {g.places.map(([a, b, c, d], i) => (
                      <g key={i}>
                        <rect
                          x={a - 3}
                          y={b - 3}
                          width={c - a + 6}
                          height={d - b + 6}
                          fill={color}
                          fillOpacity={on ? 0.25 : 0.06}
                          stroke={color}
                          strokeWidth={(on ? 3 : 1.25) * px}
                          strokeDasharray={g.open ? `${5 * px} ${3 * px}` : undefined}
                        />
                        <rect x={a - 3 - wide} y={b - 3} width={wide} height={size} fill={color} stroke="#fff" strokeWidth={(on ? 2 : 0.75) * px} />
                        <text
                          x={a - 3 - wide / 2}
                          y={b - 3 + size * 0.76}
                          textAnchor="middle"
                          fontSize={size * 0.76}
                          fontFamily={fontMono}
                          fontWeight={600}
                          fill="#fff"
                        >
                          {g.no}
                        </text>
                      </g>
                    ))}
                  </g>
                );
              })}
          </Box>
        </Box>
      </Box>
      <Typography variant="caption" color="textSecondary">
        {t("bulkUpload.steel.legend")}
      </Typography>
    </Box>
  );
};

export default SteelDrawing;
