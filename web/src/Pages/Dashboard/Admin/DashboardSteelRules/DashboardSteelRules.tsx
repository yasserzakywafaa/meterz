import { Alert, Box, Button, CircularProgress, Container, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { SteelRule, SteelTopicId } from "src/shared/types/steelRules";
import RuleChecklist from "./features/RuleChecklist";
import RuleEditDialog from "./features/RuleEditDialog";
import RulesMap from "./features/RulesMap";
import TopicDetails from "./features/TopicDetails";
import { DashboardSteelRulesContextProvider, useDashboardSteelRulesContext } from "./store/Provider";

/** How steel is taken off a drawing: every rule, generated from the rulebook the calculator uses. */
const SteelRules = () => {
  const { t, i18n } = useTranslation("dashboard");
  const {
    store: {
      state: { rulebook, hasFailed },
    },
    manager,
  } = useDashboardSteelRulesContext();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<SteelRule | null>(null);
  const details = useRef<HTMLDivElement>(null);

  useEffect(() => {
    manager.handleGetRulebook();
    // the texts come from the server in the reader's language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language]);

  const topics = rulebook?.topics ?? [];
  const rules = topics.flatMap((x) => x.rules);
  /** ?rule=… comes from a takeoff that waits for this rule. */
  const wanted = params.get("rule");
  const topicOf = (ruleId: string | null) => topics.find((x) => x.rules.some((rule) => rule.id === ruleId));
  const topic = topics.find((x) => x.id === params.get("topic")) ?? topicOf(wanted) ?? topics.find((x) => x.stage === "element");
  const confirm = rulebook?.canEdit ? (rule: SteelRule, confirmed: boolean) => manager.handleUpdateRule(rule.id, confirmed ? { confirmed, covers: Object.fromEntries(rule.settings.map((s) => [s.key, s.value])) } : { confirmed }) : undefined;

  const select = (id: SteelTopicId, always = false) => {
    setParams({ topic: id }, { replace: true, preventScrollReset: true });
    // on a phone, and always from the checklist, the details are below the fold
    if (details.current && (always || details.current.getBoundingClientRect().top > window.innerHeight * 0.8)) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      details.current.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Typography variant="h4" component="h1">
        {t("steelRules.title")}
      </Typography>
      <Typography color="textSecondary" sx={{ mt: 0.5, maxWidth: "75ch" }}>
        {t("steelRules.intro")}
      </Typography>

      {hasFailed && (
        <Alert severity="error" sx={{ mt: 2 }} action={<Button size="small" color="inherit" onClick={manager.handleGetRulebook}>{t("steelRules.retry")}</Button>}>
          {t("steelRules.loadFailed")}
        </Alert>
      )}
      {!rulebook && !hasFailed && (
        <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
          <CircularProgress aria-label={t("steelRules.title")} />
        </Box>
      )}

      {rulebook && topic && (
        <>
          <Box sx={{ mt: 3, mb: 5 }}>
            <RuleChecklist rules={rules} highlighted={wanted} onShow={(rule) => select(topicOf(rule.id)!.id, true)} onConfirm={confirm} />
          </Box>
          <RulesMap topics={topics} selected={topic.id} onSelect={select} />
          <Box ref={details} sx={{ mt: 5, scrollMarginTop: 80 }}>
            <TopicDetails topic={topic} onEdit={rulebook.canEdit ? setEditing : undefined} onConfirm={confirm} />
          </Box>
          <Typography variant="body2" color="textSecondary" sx={{ mt: 3, maxWidth: "75ch" }}>
            {t("steelRules.reach")}
          </Typography>
        </>
      )}
      {editing && <RuleEditDialog rule={editing} onClose={() => setEditing(null)} onSave={(update) => manager.handleUpdateRule(editing.id, update)} />}
    </Container>
  );
};

const DashboardSteelRules = () => (
  <DashboardSteelRulesContextProvider>
    <SteelRules />
  </DashboardSteelRulesContextProvider>
);

export default DashboardSteelRules;
