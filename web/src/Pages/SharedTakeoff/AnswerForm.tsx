import { Alert, Box, TextField } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ShareVerdict } from "src/shared/types/share";
import type { SendAnswer } from "./useShare";

interface AnswerFormProps {
  /** null: a comment on the takeoff as a whole */
  rule: string | null;
  name: string;
  onName: (name: string) => void;
  send: SendAnswer;
}

const AnswerForm = ({ rule, name, onName, send }: AnswerFormProps) => {
  const { t } = useTranslation("dashboard");
  const [text, setText] = useState("");
  const [missing, setMissing] = useState<{ name?: boolean; text?: boolean }>({});
  const [failed, setFailed] = useState(false);

  const answer = (verdict: ShareVerdict) => async () => {
    const lacks = { name: !name.trim(), text: verdict !== "agree" && !text.trim() };
    setMissing(lacks);
    setFailed(false);
    // false: the button shows no check mark
    if (lacks.name || lacks.text) return false;
    try {
      await send({ rule, verdict, text: text.trim(), name: name.trim() });
      setText("");
      return true;
    } catch (error) {
      console.error("Answer:", error);
      setFailed(true);
      return false;
    }
  };

  return (
    <Box sx={{ display: "grid", gap: 2, mt: 2, maxWidth: 640 }} data-answer-form={rule ?? "all"}>
      <TextField
        size="small" label={t("share.yourName")} value={name} onChange={(e) => onName(e.target.value)} autoComplete="name"
        error={missing.name} helperText={missing.name && t("share.nameNeeded")} slotProps={{ htmlInput: { maxLength: 80 } }} sx={{ maxWidth: 320 }}
      />
      <TextField
        multiline minRows={2} label={t(rule ? "share.ruleText" : "share.comment")} value={text} onChange={(e) => setText(e.target.value)}
        error={missing.text} helperText={missing.text ? t("share.textNeeded") : rule && t("share.ruleTextHint")} slotProps={{ htmlInput: { maxLength: 1000, dir: "auto" } }}
      />
      {failed && <Alert severity="error">{t("share.sendFailed")}</Alert>}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
        {rule ? (
          <>
            <ActionButton variant="contained" onClick={answer("agree")}>
              {t("share.verdict.agree")}
            </ActionButton>
            <ActionButton variant="outlined" color="warning" onClick={answer("change")}>
              {t("share.verdict.change")}
            </ActionButton>
            <ActionButton onClick={answer("comment")}>{t("share.verdict.comment")}</ActionButton>
          </>
        ) : (
          <ActionButton variant="contained" onClick={answer("comment")}>
            {t("share.send")}
          </ActionButton>
        )}
      </Box>
    </Box>
  );
};

export default AnswerForm;
