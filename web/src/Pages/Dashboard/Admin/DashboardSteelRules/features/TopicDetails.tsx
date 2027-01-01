import { Box, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { fontMono } from "src/application/shared/themes";
import { SteelRule, SteelTopic } from "src/shared/types/steelRules";
import RuleCard from "./RuleCard";
import TopicFigure from "./TopicFigure";

interface TopicDetailsProps {
  topic: SteelTopic;
  onEdit?: (rule: SteelRule) => void;
  onConfirm?: (rule: SteelRule, confirmed: boolean) => Promise<boolean>;
}

const Sheet = ({ title, children }: { title?: string; children: ReactNode }) => (
  <Box component="section" sx={{ border: 1, borderColor: "divider", bgcolor: "background.paper", p: { xs: 2, sm: 3 } }}>
    {title && (
      <Typography variant="h6" component="h3" sx={{ mb: 1.5 }}>
        {title}
      </Typography>
    )}
    {children}
  </Box>
);

/** Two columns on a wide screen, one below it: a name, and what it means. */
const Pairs = ({ rows, mono }: { rows: [string, string][]; mono?: boolean }) => (
  <Table sx={{ "& tr:last-of-type td": { borderBottom: 0, pb: 0 }, "& tr:first-of-type td:first-of-type": { pt: 0 }, "& tr:first-of-type td:last-of-type": { pt: { sm: 0 } }, "& td": { px: 0, verticalAlign: "top", textAlign: "start" } }}>
    <TableBody>
      {rows.map(([name, text]) => (
        <TableRow key={name} sx={{ display: { xs: "grid", sm: "table-row" } }}>
          <TableCell sx={{ width: { sm: "32%" }, fontWeight: 600, paddingInlineEnd: 2, pb: { xs: 0, sm: 2 }, borderBottom: { xs: 0, sm: 1 }, borderColor: { sm: "divider" }, ...(mono && { fontFamily: fontMono }) }}>
            {mono ? <bdi dir="ltr">{name}</bdi> : name}
          </TableCell>
          <TableCell sx={{ pt: { xs: 0.5, sm: 2 } }}>{text}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

const TopicDetails = ({ topic, onEdit, onConfirm }: TopicDetailsProps) => {
  const { t } = useTranslation("dashboard");
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <TopicFigure topic={topic.id} height={72} />
        <Box>
          <Typography variant="h5" component="h2">
            {topic.title}
          </Typography>
          <Typography color="textSecondary">{topic.summary}</Typography>
        </Box>
      </Box>

      {topic.notation.length > 0 && (
        <Sheet>
          <Pairs mono rows={topic.notation.map((n) => [n.note, n.meaning])} />
        </Sheet>
      )}
      {topic.points.length > 0 && (
        <Sheet>
          <Pairs rows={topic.points.map((p) => [p.title, p.text])} />
        </Sheet>
      )}
      {topic.rules.map((rule) => (
        <RuleCard key={rule.id} rule={rule} onEdit={onEdit && (() => onEdit(rule))} onConfirm={onConfirm && ((confirmed) => onConfirm(rule, confirmed))} />
      ))}
      {topic.questions.length > 0 && (
        <Sheet title={t("steelRules.questions")}>
          <Pairs rows={topic.questions.map((q) => [q.question, t("steelRules.usedNow", { value: q.usedNow })])} />
        </Sheet>
      )}
      {topic.notIncluded.length > 0 && (
        <Sheet title={t("steelRules.notIncluded")}>
          <Box component="ul" sx={{ m: 0, paddingInlineStart: 2.5, columnCount: { sm: 2 }, columnGap: 4, "& li": { py: 0.5, breakInside: "avoid", "&::first-letter": { textTransform: "uppercase" } } }}>
            {topic.notIncluded.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </Box>
        </Sheet>
      )}
    </Box>
  );
};

export default TopicDetails;
