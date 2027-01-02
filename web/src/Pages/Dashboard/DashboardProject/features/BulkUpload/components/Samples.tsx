import { Box, Button, Link, Paper, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { SampleDrawings, SampleList } from "../store/connection";

/** For a reader without drawings: a real project to look at, one click each. Offers only what can be opened now. */
const Samples = ({ samples, onOpen, disabled }: { samples: SampleDrawings; onOpen: (id: string) => void; disabled?: boolean }) => {
  const { t } = useTranslation("dashboard");
  const [list, setList] = useState<SampleList | null>(null);
  useEffect(() => {
    let here = true;
    samples
      .list()
      .then((l) => here && setList(l))
      .catch((error) => console.error("Samples:", error));
    return () => {
      here = false;
    };
  }, [samples]);
  if (!list?.samples.length) return null;
  const { source } = list;

  return (
    <Paper variant="outlined" component="section" sx={{ p: { xs: 2, sm: 3 }, mt: 2 }} data-samples={list.samples.length}>
      <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
        {t("bulkUpload.samples.title")}
      </Typography>
      <Typography color="textSecondary" sx={{ maxWidth: "70ch", mb: 2 }}>
        {t("bulkUpload.samples.intro")}
      </Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
        {list.samples.map(({ id, files }) => (
          <Box key={id} sx={{ border: 1, borderColor: "divider", p: 2, display: "flex", flexDirection: "column", gap: 0.5, alignItems: "flex-start" }}>
            <Typography component="h3" sx={{ fontWeight: 600 }}>
              {t(`bulkUpload.samples.${id}.name` as never)}
            </Typography>
            <Typography variant="body2" color="textSecondary" sx={{ flex: 1 }}>
              {t(`bulkUpload.samples.${id}.text` as never)} {t("bulkUpload.samples.sheets", { n: files.length })}
            </Typography>
            <Button variant="outlined" sx={{ mt: 1 }} disabled={disabled} onClick={() => onOpen(id)} data-sample={id}>
              {t(`bulkUpload.samples.${id}.open` as never)}
            </Button>
          </Box>
        ))}
      </Box>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 1.5 }}>
        <SampleSource source={source} licenceUrl={samples.licenceUrl} />
      </Typography>
    </Paper>
  );
};

/** Who drew it, and under which licence: has to stand wherever the drawings are shown. */
export const SampleSource = ({ source, licenceUrl }: { source: SampleList["source"]; licenceUrl: string }) => {
  const { t } = useTranslation("dashboard");
  return (
    <>
      {t("bulkUpload.samples.source")}{" "}
      <Link href={source.url} target="_blank" rel="noopener noreferrer">
        <bdi>{source.title}</bdi>
      </Link>
      , <bdi>{source.copyright}</bdi>,{" "}
      <Link href={licenceUrl} target="_blank" rel="noopener noreferrer">
        <bdi>{source.licence}</bdi>
      </Link>
    </>
  );
};

export default Samples;
