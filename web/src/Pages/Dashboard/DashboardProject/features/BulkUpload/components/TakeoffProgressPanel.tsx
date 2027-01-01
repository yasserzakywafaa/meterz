import { Box, LinearProgress, Paper, Typography } from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import { prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { elapsed, STAGES, type TakeoffProgress } from "../store/progress";

/** How far the takeoff is: one bar for the whole upload, its stages, the time so far and what to expect. */
const TakeoffProgressPanel = ({ progress }: { progress: TakeoffProgress }) => {
  const { t } = useTranslation("dashboard");
  const { kind, stage, percent, step, startedAt } = progress;
  const [now, setNow] = useState(() => Date.now());
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  const stages: readonly string[] = STAGES[kind];
  const at = stages.indexOf(stage);
  const { minutes, seconds } = elapsed(startedAt, now);
  return (
    <Paper ref={panel} variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderColor: "primary.main" }} data-takeoff-progress={stage}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 2, mb: 1.5 }}>
        <Typography variant="h5" component="h2" sx={{ fontWeight: 600, letterSpacing: "-0.01em" }}>
          {t(`bulkUpload.progress.title.${kind}`)}
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {t("bulkUpload.progress.elapsed", { minutes, seconds })}
        </Typography>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <LinearProgress
          variant={percent === null ? "indeterminate" : "determinate"}
          value={percent ?? undefined}
          aria-label={t(`bulkUpload.progress.title.${kind}`)}
          sx={{ flex: 1, height: 8 }}
        />
        {percent !== null && (
          <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 40, textAlign: "end", fontVariantNumeric: "tabular-nums" }}>
            {t("bulkUpload.progress.percent", { percent })}
          </Typography>
        )}
      </Box>
      {/* said once per stage and sheet, not every second */}
      <Typography role="status" sx={{ mt: 1.5, fontWeight: 600 }}>
        {t(`bulkUpload.progress.stage.${stage}`)}
        {step && step.total > 1 && (
          <Typography component="span" color="textSecondary">
            {" "}
            ({t("bulkUpload.progress.sheets", step)})
          </Typography>
        )}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5, maxWidth: "70ch" }}>
        {t(`bulkUpload.progress.expect.${kind}`)}
      </Typography>
      {stages.length > 2 && (
        <Box component="ol" sx={{ listStyle: "none", m: 0, mt: 2, p: 0, display: "flex", flexWrap: "wrap", columnGap: 2.5, rowGap: 0.5 }}>
          {stages.map((s, i) => (
            <Typography
              component="li"
              key={s}
              variant="body2"
              color={i === at ? "textPrimary" : "textSecondary"}
              aria-current={i === at ? "step" : undefined}
              sx={{ display: "flex", alignItems: "center", gap: 0.5, fontWeight: i === at ? 600 : 400 }}
            >
              {i < at ? <CheckIcon color="success" sx={{ fontSize: 16 }} /> : <Box aria-hidden sx={{ width: 8, height: 8, mx: 0.5, bgcolor: i === at ? "primary.main" : "action.disabled" }} />}
              {t(`bulkUpload.progress.stage.${s as typeof stage}`)}
            </Typography>
          ))}
        </Box>
      )}
    </Paper>
  );
};

export default TakeoffProgressPanel;
