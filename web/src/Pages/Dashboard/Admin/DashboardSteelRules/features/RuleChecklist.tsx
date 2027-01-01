import CheckIcon from "@mui/icons-material/Check";
import { Box, Link, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useEffect, useRef } from "react";

import { SteelRule } from "src/shared/types/steelRules";
import { useRuleText } from "./useRuleText";

interface RuleChecklistProps {
  rules: SteelRule[];
  /** The rule someone came here for. */
  highlighted: string | null;
  onShow: (rule: SteelRule) => void;
  /** Left out for readers who may not confirm rules. */
  onConfirm?: (rule: SteelRule, confirmed: boolean) => Promise<boolean>;
}

/** Every rule of Meterz with its state: those awaiting confirmation first. */
const RuleChecklist = ({ rules, highlighted, onShow, onConfirm }: RuleChecklistProps) => {
  const { t, confirmation, event } = useRuleText();
  const target = useRef<HTMLLIElement>(null);
  useEffect(() => target.current?.scrollIntoView({ block: "center" }), [highlighted]);

  const confirmed = rules.filter((rule) => rule.confirmed).length;
  const ordered = [...rules].sort((a, b) => Number(a.confirmed) - Number(b.confirmed));
  return (
    <Box component="section" aria-labelledby="rule-checklist" sx={{ border: 1, borderColor: "divider", bgcolor: "background.paper", p: { xs: 2, sm: 3 } }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 2 }}>
        <Typography id="rule-checklist" variant="h6" component="h2">
          {t("steelRules.checklist")}
        </Typography>
        <Typography sx={{ fontWeight: 600 }} color={confirmed === rules.length ? "success" : "warning"}>
          {t("steelRules.confirmedOf", { confirmed, total: rules.length })}
        </Typography>
      </Box>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5, mb: 1.5, maxWidth: "75ch" }}>
        {t("steelRules.checklistHint")}
      </Typography>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {ordered.map((rule) => (
          <Box
            component="li"
            key={rule.id}
            ref={rule.id === highlighted ? target : undefined}
            data-rule={rule.id}
            data-confirmed={rule.confirmed}
            sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 0.5, py: 1.25, px: 1, borderTop: 1, borderColor: "divider", bgcolor: rule.id === highlighted ? "action.selected" : undefined }}
          >
            <Box aria-hidden sx={{ width: 20, height: 20, flex: "none", display: "grid", placeItems: "center", border: 1, borderColor: rule.confirmed ? "success.main" : "warning.main", bgcolor: rule.confirmed ? "success.main" : undefined, color: "success.contrastText" }}>
              {rule.confirmed && <CheckIcon sx={{ fontSize: 16 }} />}
            </Box>
            <Box sx={{ flex: "1 1 130px", minWidth: 0 }}>
              <Link component="button" type="button" underline="hover" color="inherit" onClick={() => onShow(rule)} sx={{ fontWeight: 600, fontSize: "1rem", textAlign: "start" }}>
                {rule.title}
              </Link>
              <Typography variant="body2" color={rule.confirmed ? "textSecondary" : "warning"}>
                {confirmation(rule)}
              </Typography>
              {rule.reset.map((e, i) => (
                <Typography key={i} variant="body2" color="textSecondary" data-reset>
                  {event(rule, e)}
                </Typography>
              ))}
            </Box>
            {onConfirm && (
              <ActionButton size="small" variant={rule.confirmed ? "text" : "contained"} onClick={() => onConfirm(rule, !rule.confirmed)}>
                {t(rule.confirmed ? "steelRules.takeBack" : "steelRules.confirm")}
              </ActionButton>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  );
};

export default RuleChecklist;
