import { Box } from "@mui/material";
import { ReactNode } from "react";

import { elementColors } from "src/application/shared/themes";
import { SteelTopicId } from "src/shared/types/steelRules";

/** The colour a topic has on drawings and in tables; the steps before and after the elements have none. */
export const topicColor: Record<SteelTopicId, string> = {
  notation: "text.primary",
  ai_links: "text.primary",
  mesh: elementColors.slab,
  additional: elementColors.slab,
  beams: elementColors.beam,
  columns: elementColors.column,
  footings: elementColors.footing,
  tie_beams: elementColors.beam,
  totals: "text.primary",
  open: "text.primary",
};

const dots = (points: [number, number][], r = 2) => points.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="currentColor" stroke="none" />);
/** The concrete: thin and quiet, so that the steel is what one sees. */
const concrete = { strokeWidth: 1, opacity: 0.45 };

/** Small details as an engineer draws them, on a 64 × 48 sheet: concrete thin, steel strong. */
const figures: Record<SteelTopicId, ReactNode> = {
  // a hooked bar under its note
  notation: (
    <>
      <text x={32} y={19} textAnchor="middle" fontSize={11} fill="currentColor" stroke="none" style={{ fontFamily: '"Plex Mono", ui-monospace, monospace' }}>T12-200</text>
      <path d="M8 27v8h48v-8" />
    </>
  ),
  // two numbered things, joined
  ai_links: (
    <>
      <rect x={6} y={6} width={18} height={14} />
      <rect x={40} y={28} width={18} height={14} />
      <path d="M24 13h25v15" strokeDasharray="3 3" />
      {dots([[15, 13], [49, 35]])}
    </>
  ),
  mesh: (
    <>
      <rect x={6} y={4} width={52} height={40} {...concrete} />
      <path d="M6 12h52M6 20h52M6 28h52M6 36h52M14 4v40M23 4v40M32 4v40M41 4v40M50 4v40" strokeWidth={1.25} />
    </>
  ),
  // bars over a column, spread along an arrow
  additional: (
    <>
      <rect x={4} y={4} width={56} height={40} {...concrete} />
      <rect x={28} y={20} width={8} height={8} fill="currentColor" stroke="none" opacity={0.45} />
      <path d="M14 14h36M14 19h36M14 24h36M14 29h36M14 34h36" strokeWidth={1.5} />
      <path d="M54 11v26M52 13.500l2-2.500 2 2.500M52 34.500l2 2.500 2-2.500" strokeWidth={1} />
    </>
  ),
  // section: stirrup, bottom and top bars, side bars
  beams: (
    <>
      <rect x={18} y={2} width={28} height={44} {...concrete} />
      <rect x={22} y={6} width={20} height={36} />
      {dots([[25.5, 38.5], [32, 38.5], [38.5, 38.5], [25.5, 9.5], [38.5, 9.5], [25.5, 24], [38.5, 24]])}
    </>
  ),
  // section: square, outer and inner link, 8 bars
  columns: (
    <>
      <rect x={10} y={2} width={44} height={44} {...concrete} />
      <rect x={14} y={6} width={36} height={36} />
      <path d="M32 6l18 18-18 18-18-18z" strokeWidth={1} />
      {dots([[17.5, 9.5], [32, 9.5], [46.5, 9.5], [17.5, 24], [46.5, 24], [17.5, 38.5], [32, 38.5], [46.5, 38.5]])}
    </>
  ),
  // elevation: column stub on a footing with its bottom mesh
  footings: (
    <>
      <path d="M26 2v22H6v20h52V24H38V2" {...concrete} />
      <path d="M10 33v6h44v-6" />
      {dots([[16, 36], [24, 36], [32, 36], [40, 36], [48, 36]], 1.75)}
    </>
  ),
  // elevation: a beam with its stirrups between two footings
  tie_beams: (
    <>
      <path d="M2 24h12v20H2zM50 24h12v20H50zM14 28h36v12H14" {...concrete} />
      <path d="M6 31h52M6 37h52" strokeWidth={1.5} />
      <path d="M18 29.500v9M23 29.500v9M28 29.500v9M36 29.500v9M41 29.500v9M46 29.500v9" strokeWidth={1} />
      <path d="M5 24V8M11 24V8M53 24V8M59 24V8" {...concrete} />
    </>
  ),
  // a column of figures and their sum
  totals: (
    <>
      <path d="M26 8h28M36 16h18M30 24h24" strokeWidth={1.5} />
      <path d="M10 31h44" strokeWidth={1} />
      <path d="M20 39h34" strokeWidth={4} />
    </>
  ),
  // the same sum with a line that is not in it
  open: (
    <>
      <path d="M26 8h28M30 24h24" strokeWidth={1.5} />
      <path d="M36 16h18" strokeWidth={1.5} strokeDasharray="3 3" />
      <path d="M10 31h44" strokeWidth={1} />
      <path d="M20 39h34" strokeWidth={4} strokeDasharray="6 4" />
    </>
  ),
};

/** Where each figure starts and how wide it is, so that it lines up with the text beside or below it. */
const extent: Record<SteelTopicId, [number, number]> = {
  notation: [7, 50], ai_links: [5, 54], mesh: [5, 54], additional: [3, 58], beams: [17, 30],
  columns: [9, 46], footings: [5, 54], tie_beams: [1, 62], totals: [9, 46], open: [9, 46],
};

const TopicFigure = ({ topic, height }: { topic: SteelTopicId; height: number }) => (
  <Box
    component="svg"
    viewBox={`${extent[topic][0]} 0 ${extent[topic][1]} 48`}
    aria-hidden
    sx={{ display: "block", height, aspectRatio: `${extent[topic][1]} / 48`, flexShrink: 0, color: topicColor[topic], fill: "none", stroke: "currentColor", strokeWidth: 1.75 }}
  >
    {figures[topic]}
  </Box>
);

export default TopicFigure;
