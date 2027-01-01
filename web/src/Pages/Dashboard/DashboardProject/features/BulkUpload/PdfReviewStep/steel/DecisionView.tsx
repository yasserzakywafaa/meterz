import { Box, Button, ButtonBase, Link, Paper, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import { isolate } from "src/shared/utils/isolate";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { SteelDecision, SteelTakeoff } from "src/shared/types/steel";
import ConcreteLabel from "../../components/ConcreteLabel";
import { decisionCounts } from "../../resultFacts";
import { useBulkUploadContext } from "../../store/Provider";
import PartialLabel from "./PartialLabel";
import { STEEL_STEPS, stepOf, type SteelStep } from "./steelSteps";
import { claimKey, reasonText, ruleTitle } from "./steelText";

const SHOWN = 5;

/** One kind of decision: how many, whether their weight is in the total, and where to make them. */
const Group = ({ count, text, hint, children }: { count: number; text: string; hint: string; children?: ReactNode }) => (
  <Box component="li" sx={{ display: "grid", gridTemplateColumns: "40px minmax(0, 1fr)", columnGap: 1.5, borderTop: "1px solid", borderColor: "divider", py: 1.25 }} data-decision-group={count}>
    <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.1, textAlign: "end", fontVariantNumeric: "tabular-nums" }}>{count}</Typography>
    <Box sx={{ minWidth: 0 }}>
      <Typography>
        <Box component="span" sx={{ fontWeight: 600 }}>
          {text}
        </Box>{" "}
        <Typography component="span" variant="body2" color="textSecondary">
          {hint}
        </Typography>
      </Typography>
      {children}
    </Box>
  </Box>
);

const Figure = ({ label, value, children }: { label: string; value: string; children?: ReactNode }) => (
  <Box sx={{ minWidth: 0 }}>
    <Typography variant="body2" color="textSecondary">
      {label}
    </Typography>
    <Typography sx={{ fontSize: { xs: 30, sm: 36 }, fontWeight: 700, lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>{value}</Typography>
    {children}
  </Box>
);

interface DecisionViewProps {
  steel: SteelTakeoff;
  concreteM3: number;
  /** Opens a step at these lines. */
  onOpen: (step: SteelStep, ids: string[]) => void;
  /** The decisions about the concrete. */
  children?: ReactNode;
}

/** The first thing a reviewer sees: the total, what is not in it yet, and what a person has to decide, the largest weight first. */
const DecisionView = ({ steel, concreteM3, onOpen, children }: DecisionViewProps) => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useNumberFormat();
  const whole = useNumberFormat(0);
  const when = useDateTimeFormat();
  const { store, manager, connection } = useBulkUploadContext();
  const [all, setAll] = useState(false);
  const busy = store.state.isProcessing;

  const openIn = STEEL_STEPS.map((step) => ({ step, ids: steel.lines.filter((l) => l.status === "open" && stepOf(l) === step).map((l) => l.id) })).filter((x) => x.ids.length);
  const counts = decisionCounts(steel);
  const shown = all ? steel.decisions : steel.decisions.slice(0, SHOWN);
  const unknown = steel.decisions.slice(SHOWN).filter((d) => d.kg === null).length;

  const weight = (d: SteelDecision) => {
    if (d.kg === null) return { kg: "?", hint: t("bulkUpload.steel.decide.unknown") };
    if (d.basis === "similar") return { kg: t("bulkUpload.steel.decide.about", { kg: whole(d.kg) }), hint: t("bulkUpload.steel.decide.notIn") };
    return { kg: t("bulkUpload.steel.kg", { v: whole(d.kg) }), hint: t(d.basis === "counted" ? "bulkUpload.steel.decide.inTotal" : "bulkUpload.steel.decide.notIn") };
  };

  const row = (d: SteelDecision, i: number) => {
    const { item } = d;
    const key = item ? item.ids[0] : d.rule;
    const { kg, hint } = weight(d);
    const step = stepOf(steel.lines.find((l) => l.id === d.ids[0])!);
    let title: string;
    let text: string;
    let action: ReactNode;
    if (d.kind === "rule") {
      title = t("bulkUpload.steel.decide.rule", { rule: ruleTitle(steel, d.rule, i18n.language) });
      text = t("bulkUpload.steel.decide.ruleText");
      action = connection.steelRulesPath ? (
        <Button size="small" variant="contained" href={`${connection.steelRulesPath}?rule=${d.rule}`} target="_blank">
          {t("bulkUpload.steel.decide.openRule")}
        </Button>
      ) : (
        <Typography variant="body2" color="warning">
          {t("bulkUpload.steel.decide.awaiting")}
        </Typography>
      );
    } else if (d.kind === "sections") {
      const line = steel.lines.find((l) => l.id === key)!;
      title = t("bulkUpload.steel.decide.sections", { sheet: line.sheet });
      text = t("bulkUpload.steel.decide.sectionsText", { what: line.evidence });
      action = (
        <ActionButton size="small" variant="contained" disabled={busy} onClick={() => manager.correct([{ kind: "sections", line: key }])}>
          {t("bulkUpload.steel.decide.compared")}
        </ActionButton>
      );
    } else {
      title = `${t(`bulkUpload.steel.element.${item!.element}`)}: ${t(`bulkUpload.steel.role.${item!.what.replace(" ", "_")}` as never)} × ${item!.count}`;
      text = reasonText(item!.reason, t);
      action = step && (
        <Button size="small" variant="outlined" onClick={() => onOpen(step, d.ids)}>
          {t("bulkUpload.steel.decide.open", { step: t(`bulkUpload.steel.step.${step}`) })}
        </Button>
      );
    }
    return (
      <Box
        component="li"
        key={`${d.kind}|${key}`}
        data-decision={d.kind}
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "24px minmax(0, 1fr)", sm: "24px minmax(0, 1fr) 132px 236px" },
          columnGap: 1.5,
          rowGap: 1,
          alignItems: "start",
          borderTop: "1px solid",
          borderColor: "divider",
          py: 1.5,
          "& > *": { gridColumn: { xs: "2", sm: "auto" } },
        }}
      >
        <Typography aria-hidden sx={{ gridColumn: "1 !important", color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
          {i + 1}
        </Typography>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
          <Typography variant="body2" color="textSecondary" dir="auto" sx={{ overflowWrap: "anywhere", textAlign: "start", "&::first-letter": { textTransform: "uppercase" } }}>
            {text}
          </Typography>
        </Box>
        <Box sx={{ textAlign: { xs: "start", sm: "end" }, display: { xs: "flex", sm: "block" }, gap: 1, alignItems: "baseline" }}>
          <Typography sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{kg}</Typography>
          <Typography variant="caption" color="textSecondary">
            {hint}
          </Typography>
        </Box>
        <Box sx={{ justifySelf: { sm: "end" } }}>{action}</Box>
      </Box>
    );
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mb: 2.5 }} data-decision-view>
      <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 6, rowGap: 2 }}>
        <Figure label={t("bulkUpload.steel.total.title")} value={t("bulkUpload.steel.kg", { v: fmt(steel.total_kg) })}>
          <PartialLabel steel={steel} />
        </Figure>
        <Figure label={t("bulkUpload.review.concrete")} value={`${fmt(concreteM3)} m³`}>
          <ConcreteLabel />
        </Figure>
      </Box>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
        {t(`bulkUpload.steel.claim.${claimKey(steel)}`)}
      </Typography>

      <Typography variant="h6" component="h3" sx={{ fontWeight: 600, mt: 3, mb: 1 }}>
        {t("bulkUpload.steel.decide.stillOpen", { count: counts.all })}
      </Typography>
      {counts.all ? (
        <>
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {counts.bars > 0 && (
              <Group count={counts.bars} text={t("bulkUpload.steel.decide.bars", { count: counts.bars })} hint={`(${t("bulkUpload.steel.decide.notIn")})`}>
                <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, mt: 1 }}>
                  {openIn.map(({ step, ids }) => (
                    <ButtonBase key={step} onClick={() => onOpen(step, ids)} sx={{ border: 1, borderColor: "divider", px: 1.5, py: 0.75, "&:hover": { bgcolor: "action.hover" } }}>
                      <Typography variant="body2">{t("bulkUpload.steel.decide.openIn", { step: t(`bulkUpload.steel.step.${step}`), count: ids.length })}</Typography>
                    </ButtonBase>
                  ))}
                </Box>
              </Group>
            )}
            {counts.sections > 0 && <Group count={counts.sections} text={t("bulkUpload.steel.decide.openSections", { count: counts.sections })} hint={`(${t("bulkUpload.steel.decide.notIn")})`} />}
            {counts.rules > 0 && <Group count={counts.rules} text={t("bulkUpload.steel.decide.openRules", { count: counts.rules })} hint={`(${t("bulkUpload.steel.decide.inTotal")})`} />}
          </Box>
          {counts.bars > 0 && counts.sections > 0 && (
            <Typography variant="body2" color="textSecondary" sx={{ maxWidth: "75ch" }}>
              {t("bulkUpload.steel.decide.reconcile", { bars: counts.bars, sections: counts.sections, count: counts.bars + counts.sections })}
            </Typography>
          )}
        </>
      ) : (
        <Typography variant="body2" color="textSecondary">
          {t("bulkUpload.steel.decide.nothingOpen")}
        </Typography>
      )}
      {steel.compared.map((c) => (
        <Box key={c.id} data-compared={c.sheet} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, mt: 1.5 }}>
          <Typography variant="body2" sx={{ flex: "0 1 auto" }}>
            <Typography component="span" variant="body2" color="success" sx={{ fontWeight: 600 }}>
              {t("bulkUpload.steel.decide.comparedDone", { sheet: c.sheet })}
            </Typography>{" "}
            {t("bulkUpload.steel.record.by", { who: c.by ? isolate(c.by) : t("bulkUpload.steel.record.visitor"), when: when(c.at) })}
          </Typography>
          <Button size="small" disabled={busy} onClick={() => manager.correct([{ kind: "sections_undone", line: c.id }])}>
            {t("bulkUpload.steel.decide.undo")}
          </Button>
        </Box>
      ))}

      {steel.decisions.length > 0 && (
        <>
          <Typography variant="h6" component="h3" sx={{ fontWeight: 600, mt: 3 }}>
            {t("bulkUpload.steel.decide.title")}
          </Typography>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5, maxWidth: "75ch" }}>
            {t("bulkUpload.steel.decide.order")}
          </Typography>
          <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {shown.map(row)}
          </Box>
          {steel.decisions.length > SHOWN && (
            <Link component="button" type="button" variant="body2" onClick={() => setAll((v) => !v)} sx={{ mt: 0.5, textAlign: "start" }}>
              {all
                ? t("bulkUpload.steel.decide.fewer")
                : `${t("bulkUpload.steel.decide.all", { count: steel.decisions.length })}${unknown ? ` ${t("bulkUpload.steel.decide.allUnknown", { count: unknown })}` : ""}`}
            </Link>
          )}
        </>
      )}
      {children}
    </Paper>
  );
};

export default DecisionView;
