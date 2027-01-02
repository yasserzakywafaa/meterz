import { Box, Button, Chip, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelLine, SteelTakeoff } from "src/shared/types/steel";
import { fontMono } from "src/application/shared/themes";
import { useBulkUploadContext } from "../store/Provider";
import SteelLineEdit from "../PdfReviewStep/steel/SteelLineEdit";
import { barsOf, type ShownKg } from "../PdfReviewStep/steel/steelSteps";
import { floorText, reasonText } from "../PdfReviewStep/steel/steelText";

const STATUS_COLOR = { read: "success", estimated: "default", assumed: "info", open: "warning" } as const;

/** One kind of bars of a member: what it is, how it was calculated, and a quiet way to correct it. */
const BarLine = ({ line, steel, single, kg }: { line: SteelLine; steel: SteelTakeoff; /** its bars are already in the row above */ single: boolean; kg: ShownKg }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { readOnly } = useBulkUploadContext().connection;
  const [editing, setEditing] = useState(false);
  return (
    <Box sx={{ borderTop: "1px solid", borderColor: "divider", py: 1 }} data-bar-line={line.status}>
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
        {!readOnly && <Button size="small" color="inherit" sx={{ color: "text.secondary" }} onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
          {t(editing ? "bulkUpload.steel.close" : "bulkUpload.steel.correct")}
        </Button>}
      </Box>
      {editing && <SteelLineEdit key={`${line.kg}|${line.status}`} line={line} steel={steel} onDone={() => setEditing(false)} />}
    </Box>
  );
};

export default BarLine;
