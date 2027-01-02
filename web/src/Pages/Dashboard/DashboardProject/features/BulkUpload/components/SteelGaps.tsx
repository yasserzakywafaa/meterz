import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import { useListFormat } from "src/shared/hooks/useListFormat";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { isolate } from "src/shared/utils/isolate";
import { summaryGaps } from "../resultFacts";
import { useScheduleNames } from "./useScheduleNames";

/** Which elements of a DWG or model takeoff have no bars, or too few, so that the steel total is not read as the whole. */
const SteelGaps = ({ result }: { result: AggregatedBoqResult }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { group, floor } = useScheduleNames();
  const gaps = result.steelGaps ?? [];
  const list = useListFormat();
  const floors = (f: string[]) => list(f.map(floor));
  const none = gaps.filter((g) => !g.floors.length && !g.linksUpTo && !g.withoutBars);
  const lines = [
    ...(none.length ? [t("bulkUpload.steelResults.gaps.none", { list: list(none.map((g) => group(g.group))) })] : []),
    ...gaps.filter((g) => g.floors.length && !g.linksUpTo).map((g) => t("bulkUpload.steelResults.gaps.some", { element: group(g.group), floors: floors(g.floors) })),
    ...gaps.filter((g) => g.withoutBars).map((g) => t("bulkUpload.steelResults.gaps.share", { element: group(g.group), percent: g.withoutBars })),
    ...gaps.filter((g) => g.linksUpTo).map((g) => t("bulkUpload.steelResults.gaps.links", { element: group(g.group), floors: floors(g.floors), dia: isolate(`Ø${g.linksUpTo}`) })),
    ...summaryGaps(result).map((c) => t("bulkUpload.steelResults.gaps.summary", { element: group(c.group), t: fmt((c.summary_kg - c.detail_kg) / 1000) })),
  ];
  if (!lines.length) return null;
  return (
    <Box component="ul" sx={{ m: 0, paddingInlineStart: 2.25 }} data-steel-gaps={lines.length}>
      {lines.map((line) => (
        <Typography key={line} component="li" variant="body2" sx={{ "&::first-letter": { textTransform: "uppercase" } }}>
          {line}
        </Typography>
      ))}
    </Box>
  );
};

export default SteelGaps;
