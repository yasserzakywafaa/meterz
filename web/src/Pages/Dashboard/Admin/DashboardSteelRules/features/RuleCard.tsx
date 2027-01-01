import EditOutlined from "@mui/icons-material/EditOutlined";
import { Box, Button, Chip, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";

import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { fontMono } from "src/application/shared/themes";
import { SteelRule, SteelRuleChange } from "src/shared/types/steelRules";
import Formula from "./Formula";
import { useRuleText } from "./useRuleText";

interface RuleCardProps {
  rule: SteelRule;
  /** Left out for readers who may not change rules. */
  onEdit?: () => void;
  onConfirm?: (confirmed: boolean) => Promise<boolean>;
}

const Changed = ({ text, standard }: { text: string; standard?: string }) => (
  <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
    {standard ? `${standard} ` : ""}
    {text}
  </Typography>
);

const RuleCard = ({ rule, onEdit, onConfirm }: RuleCardProps) => {
  const { t, confirmation, event, quantity, working, defaultLines, change, kg, unit } = useRuleText();
  const { example } = rule;
  const fieldChange = (field: "title" | "note"): SteelRuleChange | undefined => rule.edited[field];

  return (
    <Box component="article" sx={{ border: 1, borderColor: "divider", bgcolor: "background.paper", p: { xs: 2, sm: 3 } }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.25, mb: 1.5 }}>
        <Typography variant="h6" component="h3">
          {rule.title}
        </Typography>
        <Chip size="small" color={rule.confirmed ? "success" : "warning"} label={t(rule.confirmed ? "steelRules.confirmed" : "steelRules.notConfirmed")} />
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, marginInlineStart: "auto" }}>
          {onConfirm && (
            <ActionButton size="small" variant={rule.confirmed ? "text" : "contained"} onClick={() => onConfirm(!rule.confirmed)}>
              {t(rule.confirmed ? "steelRules.takeBack" : "steelRules.confirm")}
            </ActionButton>
          )}
          {onEdit && (
            <Button size="small" variant="outlined" startIcon={<EditOutlined />} onClick={onEdit} aria-label={t("steelRules.editRule", { rule: rule.title })}>
              {t("steelRules.edit")}
            </Button>
          )}
        </Box>
      </Box>

      <Formula text={rule.formula} />
      {rule.note && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1, maxWidth: "75ch" }}>
          {rule.note}
        </Typography>
      )}

      {rule.fillsGap && !rule.confirmed && (
        <Typography variant="body2" sx={{ mt: 1, maxWidth: "75ch" }} data-fills-gap>
          {t("steelRules.fillsGap")}
        </Typography>
      )}

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 7fr) minmax(0, 5fr)" }, gap: { xs: 2.5, lg: 5 }, mt: 2.5 }}>
        <TableContainer>
          <Table size="small" sx={{ "& td, & th": { px: 0, paddingInlineEnd: 2 }, "& td:last-of-type, & th:last-of-type": { paddingInlineEnd: 0 } }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ textAlign: "start" }}>{t("steelRules.input")}</TableCell>
                <TableCell sx={{ textAlign: "start" }}>{t("steelRules.from")}</TableCell>
                {example && <TableCell sx={{ textAlign: "end" }}>{t("steelRules.example")}</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {example && (
                <TableRow>
                  <TableCell sx={{ textAlign: "start", fontWeight: 500 }}>{t("steelRules.barNote")}</TableCell>
                  <TableCell sx={{ textAlign: "start", color: "text.secondary" }}>{t("steelRules.barNoteFrom")}</TableCell>
                  <TableCell sx={{ textAlign: "end", fontFamily: fontMono, whiteSpace: "nowrap" }}>
                    <bdi dir="ltr">{example.bar}</bdi>
                  </TableCell>
                </TableRow>
              )}
              {rule.inputs.map((input) => (
                <TableRow key={input.key}>
                  <TableCell sx={{ textAlign: "start", fontWeight: 500 }}>
                    {input.name}
                    {!example && input.unit && ` (${unit(input.unit)})`}
                  </TableCell>
                  <TableCell sx={{ textAlign: "start", color: "text.secondary" }}>{input.from}</TableCell>
                  {example && <TableCell sx={{ textAlign: "end", whiteSpace: "nowrap" }}>{quantity(example.values[input.key], input.unit)}</TableCell>}
                </TableRow>
              ))}
              {example && (
                <TableRow>
                  <TableCell colSpan={2} sx={{ textAlign: "start", borderBottom: 0, color: "text.secondary" }}>
                    {example.kg === null ? t("steelRules.noBars") : <bdi dir="ltr">{working(example.working)}</bdi>}
                  </TableCell>
                  <TableCell sx={{ textAlign: "end", borderBottom: 0, fontWeight: 700, whiteSpace: "nowrap" }}>
                    {example.kg === null ? "–" : `${kg(example.kg)} ${unit("kg")}`}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <Box component="dl" sx={{ m: 0, display: "grid", gap: 1.75, alignContent: "start", "& dt": { typography: "body2", color: "text.secondary" }, "& dd": { m: 0 } }}>
          {rule.settings.map((item) => (
            <div key={item.key}>
              <dt>{item.label}</dt>
              <dd>
                {defaultLines(item).map((line) => (
                  <Typography key={line} sx={{ fontWeight: 600 }}>
                    {line}
                  </Typography>
                ))}
                {item.question && (
                  <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
                    {t("steelRules.question", { question: item.question })}
                  </Typography>
                )}
                {item.edited && <Changed text={change(item.edited)} standard={t("steelRules.rulebookValue", { value: defaultLines(item, item.standard).join(", ") })} />}
              </dd>
            </div>
          ))}
          <div>
            <dt>{t("steelRules.source")}</dt>
            <dd>
              <Typography sx={{ fontWeight: 600, "&::first-letter": { textTransform: "uppercase" } }}>{rule.source}</Typography>
              <Changed text={confirmation(rule)} />
              {(["title", "note"] as const).map((field) => {
                const edited = fieldChange(field);
                return edited && <Changed key={field} text={`${t(`steelRules.field.${field}`)}: ${change(edited)}`} />;
              })}
            </dd>
          </div>
          {rule.history.length > 0 && (
            <div data-rule-history>
              <dt>{t("steelRules.history")}</dt>
              <dd>
                {rule.history.map((e, i) => (
                  <Typography key={i} variant="body2">
                    {event(rule, e)}
                  </Typography>
                ))}
              </dd>
            </div>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default RuleCard;
