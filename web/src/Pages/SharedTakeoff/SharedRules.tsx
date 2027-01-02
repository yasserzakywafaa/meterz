import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Alert, Box, ButtonBase, Paper, Typography } from "@mui/material";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import RuleCard from "src/Pages/Dashboard/Admin/DashboardSteelRules/features/RuleCard";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { ShareView } from "src/shared/types/share";
import AnswerForm from "./AnswerForm";
import Answers, { verdictColor } from "./Answers";
import type { SendAnswer } from "./useShare";

type Rule = NonNullable<ShareView["rules"]>[number];

interface SharedRulesProps {
  view: ShareView & { rules: Rule[] };
  name: string;
  onName: (name: string) => void;
  send: SendAnswer;
}

const SharedRule = ({ rule, view, name, onName, send }: SharedRulesProps & { rule: Rule }) => {
  const { t } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const id = useId();
  const [open, setOpen] = useState(false);
  const { weight } = rule;
  const answers = view.answers.filter((a) => a.rule === rule.id);
  const last = answers.filter((a) => a.verdict !== "comment").slice(-1)[0];
  const kg = (v: number) => t("bulkUpload.steel.kg", { v: fmt(v) });
  const weighs = weight
    ? [weight.counted > 0 && t("share.counted", { kg: kg(weight.counted) }), weight.assumed > 0 && t("share.assumed", { kg: kg(weight.assumed) })].filter(Boolean).join(" · ")
    : t("share.notUsed");

  return (
    <Box component="li" sx={{ borderTop: 1, borderColor: "divider" }} data-shared-rule={rule.id}>
      <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} sx={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, px: { xs: 2, sm: 3 }, py: 1.5, textAlign: "start", font: "inherit", "&:hover": { bgcolor: "action.hover" } }}>
        <Box component="span" sx={{ minWidth: 0 }}>
          <Typography component="span" sx={{ display: "block", fontWeight: 600 }}>
            {rule.title}
          </Typography>
          <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block", fontVariantNumeric: "tabular-nums" }}>
            {weighs}
          </Typography>
          <Typography component="span" variant="body2" color={last ? verdictColor[last.verdict] : "textSecondary"} sx={{ display: "block", fontWeight: last && 600 }} data-verdict={last?.verdict ?? "none"}>
            {last ? t(`share.verdict.${last.verdict}`) : t(answers.length ? "share.onlyComments" : "share.noAnswer")}
          </Typography>
        </Box>
        {open ? <ExpandLessIcon color="primary" /> : <ExpandMoreIcon color="primary" />}
      </ButtonBase>
      <Box id={id} sx={{ px: { xs: 1, sm: 3 }, pb: open ? 3 : 0 }}>
        {open && (
          <>
            <RuleCard rule={rule} />
            {weight?.example && (
              <Box sx={{ mt: 2 }} data-example>
                <Typography variant="body2" color="textSecondary">
                  {t("share.example")}
                </Typography>
                <Typography sx={{ overflowWrap: "anywhere" }}>
                  <bdi dir="ltr">{weight.example.note}</bdi>
                </Typography>
                <Typography>
                  <bdi dir="ltr">{`${weight.example.working} = ${kg(weight.example.kg)}`}</bdi>
                </Typography>
              </Box>
            )}
            <Typography variant="body2" sx={{ mt: 2, maxWidth: "75ch" }}>
              {t(weight?.assumed && !weight.counted ? "share.meaningAssumed" : weight?.counted ? "share.meaningCounted" : "share.meaningUnused")}
            </Typography>
            <Answers answers={answers} />
            {view.open && <AnswerForm rule={rule.id} name={name} onName={onName} send={send} />}
          </>
        )}
      </Box>
    </Box>
  );
};

/** The steel rules awaiting confirmation, the heaviest first, each with the answers of those who have the link. */
const SharedRules = (props: SharedRulesProps) => {
  const { t } = useTranslation("dashboard");
  const { rules, answers, rulesChanged, open } = props.view;
  const answered = rules.filter((r) => answers.some((a) => a.rule === r.id && a.verdict !== "comment")).length;
  return (
    <Paper variant="outlined" component="section" sx={{ mb: 2 }} data-shared-rules={rules.length}>
      <Box sx={{ p: { xs: 2, sm: 3 } }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 2 }}>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
            {t("share.rules")}
          </Typography>
          <Typography sx={{ fontWeight: 600 }} color={answered === rules.length ? "success" : "warning"}>
            {t("share.answered", { answered, total: rules.length })}
          </Typography>
        </Box>
        <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "75ch" }}>
          {t("share.rulesIntro")} {open && t("share.rulesAsk")} {t("share.overlap")}
        </Typography>
        {rulesChanged && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {t("share.rulesChanged")}
          </Alert>
        )}
      </Box>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {rules.map((rule) => (
          <SharedRule key={rule.id} rule={rule} {...props} />
        ))}
      </Box>
    </Paper>
  );
};

export default SharedRules;
