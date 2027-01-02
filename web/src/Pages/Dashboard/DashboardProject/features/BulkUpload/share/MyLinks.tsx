import { Box, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ShareRow } from "src/shared/types/share";
import { useBulkUploadContext } from "../store/Provider";
import SharedLinks from "./SharedLinks";

/** The takeoffs this visitor kept by link, to open them again. Nothing is shown before the first one. */
const MyLinks = () => {
  const { t } = useTranslation("dashboard");
  const { links } = useBulkUploadContext().connection;
  const [mine, setMine] = useState<ShareRow[]>([]);
  // after the page is there: the server does not know them
  useEffect(() => setMine(links?.mine() ?? []), [links]);
  if (!links || !mine.length) return null;
  return (
    <Box component="section" sx={{ mt: 5 }} data-my-links={mine.length}>
      <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
        {t("share.visitor.mine")}
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1 }}>
        {t("share.visitor.mineHint")}
      </Typography>
      <SharedLinks shares={mine} onChange={setMine} stopLink={links.stop} withAnswers={false} />
    </Box>
  );
};

export default MyLinks;
