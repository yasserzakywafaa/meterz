import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, FormHelperText, MenuItem, TextField, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import type { AggregatedBoqResult } from "src/shared/types/bulkUpload";
import type { ShareRow } from "src/shared/types/share";
import type { ConcreteState } from "../resultFacts";
import type { TakeoffConnection } from "../store/connection";
import SharedLinks from "./SharedLinks";
import { shareUrl } from "./useCopyLink";
import { SHARE_DAYS, sharedResultOf } from "./sharedResult";
import { useShares } from "./useShares";

interface ShareDialogProps {
  result: AggregatedBoqResult;
  concrete: ConcreteState | null;
  share: NonNullable<TakeoffConnection["share"]>;
  projectId?: string;
  /** whose market prices go with the BOQ; left out: none */
  country?: string;
  onClose: () => void;
}

const ShareDialog = ({ result, concrete, share, projectId, country, onClose }: ShareDialogProps) => {
  const { t } = useTranslation("dashboard");
  const [shares, setShares] = useShares();
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(30);
  const rules = share.rules && !!result.steel;
  const [chosen, setChosen] = useState({ open: true, rules, files: false, examples: false });
  const [made, setMade] = useState<ShareRow | null>(null);
  const [failed, setFailed] = useState<"rulesChanged" | "tooMany" | "failed" | null>(null);

  const create = async () => {
    setFailed(null);
    try {
      const { data } = await axios.post<ShareRow>(END_POINTS.DASHBOARD.QTO.SHARES, {
        label, days, projectId, country, open: chosen.open, withRules: chosen.rules, rulesVersion: result.steel?.rulesVersion,
        result: sharedResultOf(result, concrete, { files: chosen.files, examples: chosen.rules && chosen.examples }),
      });
      setMade(data);
      setShares((all) => [data, ...all]);
      return true;
    } catch (error) {
      const code = axios.isAxiosError(error) ? (error.response?.data as { code?: string } | undefined)?.code : undefined;
      setFailed(code === "rulesChanged" || code === "tooMany" ? code : "failed");
      console.error("Share:", error);
      return false;
    }
  };

  const choice = (key: keyof typeof chosen, disabled = false) => (
    <FormControl disabled={disabled} sx={{ display: "block" }}>
      <FormControlLabel
        control={<Checkbox checked={chosen[key] && !disabled} onChange={(_, on) => setChosen((c) => ({ ...c, [key]: on }))} sx={{ alignSelf: "flex-start", mt: -1 }} />}
        label={t(`share.choice.${key}`)}
        sx={{ alignItems: "flex-start", mt: 1 }}
      />
      <FormHelperText sx={{ mt: 0, marginInlineStart: 4, textAlign: "start" }}>{t(`share.choice.${key}Hint`)}</FormHelperText>
    </FormControl>
  );

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-share-dialog>
      <DialogTitle>{t("share.title")}</DialogTitle>
      <DialogContent>
        {made ? (
          <Box data-share-made>
            <Typography sx={{ mb: 2 }}>{t("share.made")}</Typography>
            <TextField fullWidth label={t("share.link")} value={shareUrl(made.id)} slotProps={{ htmlInput: { readOnly: true, dir: "ltr", onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select() } }} />
          </Box>
        ) : (
          <>
            <Typography color="textSecondary" sx={{ mb: 2.5 }}>
              {t("share.intro")}
            </Typography>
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
            <Box sx={{ mt: 1.5 }}>
              {choice("open")}
              {rules && choice("rules")}
              {rules && choice("examples", !chosen.rules)}
              {choice("files")}
            </Box>
            {failed && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {t(`share.error.${failed}`)}
              </Alert>
            )}
          </>
        )}
        {shares.length > 0 && (
          <Box sx={{ mt: 3 }}>
            <Typography component="h3" sx={{ fontWeight: 600, mb: 0.5 }}>
              {t("share.mine")}
            </Typography>
            <SharedLinks shares={shares} onChange={setShares} />
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("bulkUpload.quantities.close")}</Button>
        {!made && (
          <ActionButton variant="contained" onClick={create}>
            {t("share.create")}
          </ActionButton>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default ShareDialog;
