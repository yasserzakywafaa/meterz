import { Box, Link, Paper, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import { isolate } from "src/shared/utils/isolate";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { Correction } from "src/shared/types/steel";
import { floorText, reasonText } from "./steelText";

const SHOWN = 8;

/** Everything corrected in this takeoff, the newest first: what, from what to what, who and when. */
const CorrectionRecord = ({ corrections }: { corrections: Correction[] }) => {
  const { t } = useTranslation("dashboard");
  const number = useNumberFormat();
  const when = useDateTimeFormat();
  const [all, setAll] = useState(false);

  const value = (v: number | boolean | null) => (v === null ? t("bulkUpload.steel.record.nothing") : typeof v === "boolean" ? t(v ? "bulkUpload.steel.record.counted" : "bulkUpload.steel.record.notCounted") : String(Number(v.toFixed(3))));
  const where = (c: Correction) => {
    const { about } = c;
    return [
      about.sheet,
      about.page !== null && !about.rule && t("bulkUpload.review.sheet", { n: about.page }),
      about.floor && floorText(about.floor, t),
      about.mark,
      c.line && about.role && about.rule !== "ADD-COUNT" ? t(`bulkUpload.steel.role.${about.role}` as never) : "",
      about.note,
    ].filter((x): x is string => Boolean(x)).map(isolate).join(", ");
  };

  const newest = [...corrections].reverse();
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }} data-correction-record>
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.steel.record.title")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "75ch" }}>
        {t(corrections.length ? "bulkUpload.steel.record.hint" : "bulkUpload.steel.record.none")}
      </Typography>
      <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0, mt: corrections.length ? 1.5 : 0 }}>
        {(all ? newest : newest.slice(0, SHOWN)).map((c, i) => (
          <Box component="li" key={corrections.length - i} sx={{ borderTop: "1px solid", borderColor: "divider", py: 1.25 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t(`bulkUpload.steel.record.kind.${c.kind}`)}
            </Typography>
            <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
              {where(c)}
            </Typography>
            {c.reason && c.kind !== "sections" && c.kind !== "sections_undone" && (
              <Typography variant="body2" color="textSecondary">
                {t("bulkUpload.steel.record.wasOpen", { reason: reasonText(c.reason, t) })}
              </Typography>
            )}
            {c.changes.map((x) => (
              <Typography key={x.field} variant="body2">
                {t("bulkUpload.steel.record.change", { field: t(`bulkUpload.steel.field.${x.field}` as never), from: value(x.from), to: value(x.to) })}
              </Typography>
            ))}
            <Typography variant="caption" color="textSecondary" component="p">
              {c.kg && `${t("bulkUpload.steel.record.kg", { from: number(c.kg.from), to: number(c.kg.to) })} `}
              {t("bulkUpload.steel.record.by", { who: c.by ? isolate(c.by) : t("bulkUpload.steel.record.visitor"), when: when(c.at) })}
            </Typography>
          </Box>
        ))}
      </Box>
      {newest.length > SHOWN && (
        <Link component="button" type="button" variant="body2" onClick={() => setAll((v) => !v)}>
          {t(all ? "bulkUpload.steel.decide.fewer" : "bulkUpload.steel.record.all", { count: newest.length })}
        </Link>
      )}
    </Paper>
  );
};

export default CorrectionRecord;
