import { Box, LinearProgress, Paper, Typography } from "@mui/material";
import { AnimatedNumber, prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { type StagedFile } from "src/shared/types/bulkUpload";
import { elapsed, type TakeoffProgress } from "../store/progress";

const Tile = ({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) => (
  <Box sx={{ p: 2, border: "1px solid", borderColor: strong ? "primary.main" : "divider", minWidth: 0 }}>
    <Typography variant="body2" color="textSecondary">
      {label}
    </Typography>
    {children}
  </Box>
);
const figure = { fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.25, fontVariantNumeric: "tabular-nums" } as const;

/** One bar and one sentence for a whole takeoff, and each quantity as soon as it is known. */
const TakeoffProgressPanel = ({ progress, files, comesIntoView }: { progress: TakeoffProgress; files: StagedFile[]; comesIntoView?: boolean }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const { kind, stage, percent, step, steel, startedAt } = progress;
  const [now, setNow] = useState(() => Date.now());
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (comesIntoView) panel.current?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  const { minutes, seconds } = elapsed(startedAt, now);
  return (
    <Paper ref={panel} variant="outlined" sx={{ p: { xs: 2, sm: 3 } }} data-takeoff-progress={stage}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 2 }}>
        <Typography variant="h5" component="h2" sx={{ fontWeight: 600, letterSpacing: "-0.02em", fontSize: { xs: 24, sm: 28 } }}>
          {t(`bulkUpload.progress.title.${kind}`)}
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {t("bulkUpload.progress.elapsed", { minutes, seconds })}
        </Typography>
      </Box>
      <Typography color="textSecondary" sx={{ maxWidth: "70ch", mb: 2 }}>
        {steel && `${t("bulkUpload.progress.steelReady")} `}
        {t(stage === "upload" ? "bulkUpload.progress.expect.upload" : `bulkUpload.progress.expect.${kind}`)}
      </Typography>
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
      <Typography role="status" variant="body2" sx={{ mt: 1 }}>
        {t(`bulkUpload.progress.stage.${stage}`)}
        {step && step.total > 1 && (
          <Typography component="span" variant="body2" color="textSecondary">
            {" "}
            ({t("bulkUpload.progress.sheets", step)})
          </Typography>
        )}
      </Typography>
      {steel ? (
        <Box sx={{ mt: 2.5, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
          <Tile strong label={t("bulkUpload.review.steel")}>
            <Typography sx={figure} data-early-steel={steel.kg}>
              <AnimatedNumber value={steel.kg / 1000} format={(v) => t("bulkUpload.steel.tonnes", { v: fmt(v) })} animateOnMount />
            </Typography>
            <Typography variant="body2" color="textSecondary">
              {t(steel.partial ? "bulkUpload.progress.countedPartial" : "bulkUpload.progress.counted")}
            </Typography>
          </Tile>
          <Tile label={t("bulkUpload.review.concrete")}>
            <Typography sx={{ ...figure, color: "text.secondary" }} aria-hidden>
              …
            </Typography>
            <Typography variant="body2" color="textSecondary">
              {t("bulkUpload.progress.measuring")}
            </Typography>
          </Tile>
        </Box>
      ) : (
        files.length > 0 && (
          <Typography variant="body2" color="textSecondary" sx={{ mt: 2, overflowWrap: "anywhere" }}>
            {files.map((f, i) => (
              <span key={f.id}>
                {i > 0 && ", "}
                <bdi>{f.name}</bdi>
              </span>
            ))}
          </Typography>
        )
      )}
    </Paper>
  );
};

export default TakeoffProgressPanel;
