import { Chip } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { SteelTakeoff } from "src/shared/types/steel";

/** Beside every steel total while bars are open. A total is never shown without it. */
const PartialLabel = ({ steel }: { steel?: SteelTakeoff | null }) => {
  const { t } = useTranslation("dashboard");
  if (!steel?.partial) return null;
  return <Chip color="warning" size="small" label={t("bulkUpload.steel.partial", { count: steel.open.length })} sx={{ fontWeight: 600 }} />;
};

export default PartialLabel;
