import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { ShareRow } from "src/shared/types/share";
import type { ConcreteState } from "../resultFacts";
import type { ResultLinks } from "../store/connection";
import SharedLinks, { shareUrl } from "./SharedLinks";
import { SHARE_DAYS, sharedResultOf } from "./sharedResult";

interface LinkDialogProps {
  result: AggregatedBoqResult;
  concrete: ConcreteState | null;
  links: ResultLinks;
  onClose: () => void;
}

/** A link to these numbers, to open again later or to send to somebody. */
const LinkDialog = ({ result, concrete, links, onClose }: LinkDialogProps) => {
  const { t } = useTranslation("dashboard");
  const [mine, setMine] = useState(links.mine);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(30);
  const [files, setFiles] = useState(false);
  const [made, setMade] = useState<ShareRow | null>(null);
  const [failed, setFailed] = useState(false);

  const make = async () => {
    setFailed(false);
    try {
      setMade(await links.make({ label, days, result: sharedResultOf(result, concrete, { files, examples: false }) }));
      setMine(links.mine());
      return true;
    } catch (error) {
      console.error("Link:", error);
      setFailed(true);
      return false;
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(made!.id));
      Notify({ content: t("share.copied"), type: ToastTypes.Success });
    } catch {
      Notify({ content: t("share.copyFailed"), type: ToastTypes.Error });
    }
  };
  const others = mine.filter((l) => l.id !== made?.id);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-link-dialog>
      <DialogTitle>{t(made ? "share.visitor.madeTitle" : "share.visitor.title")}</DialogTitle>
      <DialogContent>
        {made ? (
          <Box data-link-made={made.id}>
            <Typography sx={{ mb: 2 }}>{t("share.visitor.made")}</Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
              <TextField sx={{ flex: "1 1 260px" }} label={t("share.link")} value={shareUrl(made.id)} slotProps={{ htmlInput: { readOnly: true, dir: "ltr", onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select() } }} />
              <Button variant="contained" onClick={copy}>
                {t("share.copy")}
              </Button>
            </Box>
          </Box>
        ) : (
          <>
            <Typography color="textSecondary">{t("share.visitor.intro")}</Typography>
            <Alert severity="warning" sx={{ my: 2.5 }}>
              {t("share.visitor.confidential")}
            </Alert>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) 170px" }, gap: 2 }}>
              <TextField label={t("share.name")} helperText={t("share.nameHint")} value={label} onChange={(e) => setLabel(e.target.value)} slotProps={{ htmlInput: { maxLength: 120 } }} />
              <TextField select label={t("share.works")} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {SHARE_DAYS.map((d) => (
                  <MenuItem key={d} value={d}>
                    {t("share.days", { count: d })}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            <FormControlLabel control={<Checkbox checked={files} onChange={(_, on) => setFiles(on)} />} label={t("share.visitor.files")} sx={{ mt: 1 }} />
            {failed && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {t("share.error.failed")}
              </Alert>
            )}
          </>
        )}
        {others.length > 0 && (
          <Box sx={{ mt: 3 }}>
            <Typography component="h3" sx={{ fontWeight: 600, mb: 0.5 }}>
              {t("share.visitor.mine")}
            </Typography>
            <SharedLinks shares={others} onChange={setMine} stopLink={links.stop} withAnswers={false} />
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("bulkUpload.quantities.close")}</Button>
        {!made && (
          <ActionButton variant="contained" onClick={make}>
            {t("share.create")}
          </ActionButton>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default LinkDialog;
