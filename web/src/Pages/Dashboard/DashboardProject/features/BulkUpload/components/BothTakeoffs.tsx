import { Alert, Box, LinearProgress, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { TakeoffKind } from "../store/progress";
import { useBulkUploadContext } from "../store/Provider";

const KINDS: TakeoffKind[] = ["pdf", "cad"];

/** Why one of the two takeoffs could not be done, beside the other one. */
export const FailedTakeoffs = () => {
  const { t } = useTranslation("dashboard");
  const { results, failed } = useBulkUploadContext().store.state;
  return KINDS.filter((k) => failed[k] && !results[k]).map((k) => (
    <Alert key={k} severity="error" data-failed-takeoff={k}>
      {t(`bulkUpload.both.${k}`)}: {failed[k]}
    </Alert>
  ));
};

/**
 * An upload with PDF drawings and DWG files or models gives two results. They are shown one at a time and never
 * added up: both may describe the same building. Nothing is shown for an upload of one kind.
 */
const BothTakeoffs = () => {
  const { t } = useTranslation("dashboard");
  const {
    store: {
      state: { results, progress, failed, shown },
      show,
    },
  } = useBulkUploadContext();
  const ready = KINDS.filter((k) => results[k]);
  const reading = KINDS.filter((k) => progress[k] && !results[k]);
  if (ready.length < 2 && !reading.length && !KINDS.some((k) => failed[k] && !results[k])) return null;

  return (
    <Box sx={{ mb: 3, display: "grid", gap: 1.5 }} data-both-takeoffs={ready.length}>
      {ready.length > 1 && (
        <div>
          <ToggleButtonGroup exclusive size="small" value={shown} onChange={(_, kind: TakeoffKind | null) => kind && show(kind)} aria-label={t("bulkUpload.both.label")} sx={{
              mb: 1,
              // MUI sets the joined borders for left to right only
              "& .MuiToggleButton-root": { border: 1, borderColor: "divider", marginInlineStart: 0 },
              "& .MuiToggleButton-root + .MuiToggleButton-root": { borderInlineStart: 0 },
            }}
          >
            {ready.map((k) => (
              <ToggleButton key={k} value={k} sx={{ px: 2, textTransform: "none" }}>
                {t(`bulkUpload.both.${k}`)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "80ch" }}>
            {t("bulkUpload.both.hint")}
          </Typography>
        </div>
      )}
      {reading.map((k) => (
        <div key={k} role="status">
          <Typography variant="body2" sx={{ mb: 0.75 }}>
            {t("bulkUpload.both.reading", { files: t(`bulkUpload.both.${k}`) })}
          </Typography>
          <LinearProgress variant={progress[k]!.percent === null ? "indeterminate" : "determinate"} value={progress[k]!.percent ?? undefined} aria-label={t(`bulkUpload.progress.title.${k}`)} />
        </div>
      ))}
      <FailedTakeoffs />
    </Box>
  );
};

export default BothTakeoffs;
