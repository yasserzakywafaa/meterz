import { Box, Link, Paper, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { SampleDrawings, SampleList } from "../store/connection";
import { SampleSource } from "./Samples";

/** Above the quantities of a sample: that it is one, whose drawings they are, and the drawings themselves. */
const SampleNote = ({ id, samples }: { id: string; samples: SampleDrawings }) => {
  const { t } = useTranslation("dashboard");
  const [list, setList] = useState<SampleList | null>(null);
  useEffect(() => {
    let here = true;
    samples.list().then((l) => here && setList(l), () => undefined);
    return () => {
      here = false;
    };
  }, [samples]);
  const files = list?.samples.find((s) => s.id === id)?.files ?? [];

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, borderColor: "primary.main" }} data-sample-note={id}>
      <Typography sx={{ fontWeight: 600 }}>{t("bulkUpload.samples.label", { name: t(`bulkUpload.samples.${id}.name` as never) })}</Typography>
      <Typography variant="body2" sx={{ maxWidth: "80ch" }}>
        {t("bulkUpload.samples.prepared")}
      </Typography>
      {list && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5 }}>
          <SampleSource source={list.source} licenceUrl={samples.licenceUrl} />
        </Typography>
      )}
      {files.length > 0 && (
        <Box component="details" sx={{ mt: 1, "& summary": { cursor: "pointer", fontSize: 14, fontWeight: 600 } }}>
          <summary>{t("bulkUpload.samples.drawings", { n: files.length })}</summary>
          <Box component="ul" sx={{ m: 0, mt: 0.5, paddingInlineStart: 2.5, columns: { sm: 2 }, fontSize: 14 }}>
            {files.map((f, i) => (
              <li key={f}>
                <Link href={samples.pdfUrl(id, i + 1)} target="_blank" rel="noopener noreferrer">
                  <bdi>{f}</bdi>
                </Link>
              </li>
            ))}
          </Box>
        </Box>
      )}
    </Paper>
  );
};

export default SampleNote;
