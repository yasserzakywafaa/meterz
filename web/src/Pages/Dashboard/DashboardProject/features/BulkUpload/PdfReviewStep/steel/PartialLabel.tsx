import { Chip } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { SteelTakeoff } from "src/shared/types/steel";

/** A chip whose whole text stays readable: it grows over several lines instead of being cut off. */
export const wrappingChip = { height: "auto", maxWidth: "100%", fontWeight: 600, "& .MuiChip-label": { whiteSpace: "normal", py: 0.375, textAlign: "start" } } as const;

/** Beside every steel total while bars are open or assumed. A total is never shown without it. */
const PartialLabel = ({ steel }: { steel?: SteelTakeoff | null }) => {
  const { t } = useTranslation("dashboard");
  if (!steel?.partial) return null;
  return <Chip color="warning" size="small" label={steel.open.length ? t("bulkUpload.steel.partial", { count: steel.open.length }) : t("bulkUpload.steel.partialAssumed")} sx={wrappingChip} />;
};

export default PartialLabel;
