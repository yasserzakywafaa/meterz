import { Box, ButtonBase, Typography } from "@mui/material";
import { SxProps, Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

import { primaryAlpha } from "src/application/shared/themes";
import { SteelTopic, SteelTopicId } from "src/shared/types/steelRules";
import TopicFigure from "./TopicFigure";

interface RulesMapProps {
  topics: SteelTopic[];
  selected: SteelTopicId;
  onSelect: (topic: SteelTopicId) => void;
}

const STAGES = ["read", "element", "result"] as const;
/** From this width the three steps are joined by lines; below, they are three short lists. */
const MAP = "md";
const GAP = 12;
/** Height of a line between a step and the rail. */
const DROP = 18;

/** A line from the middle of a box to the rail above or below it. */
const stem = (side: "top" | "bottom", look: string): SxProps<Theme> => ({
  [`&::${side === "top" ? "before" : "after"}`]: {
    content: '""',
    display: { xs: "none", [MAP]: "block" },
    position: "absolute",
    [side]: -DROP - 1,
    insetInlineStart: "calc(50% - 0.5px)",
    height: DROP,
    borderInlineStart: look,
  },
});

/** The way of the steel: what is read from the drawing, the six elements, and the total. */
const RulesMap = ({ topics, selected, onSelect }: RulesMapProps) => {
  const { t } = useTranslation("dashboard");

  const box = (topic: SteelTopic) => {
    const isSelected = topic.id === selected;
    const open = topic.rules.filter((rule) => !rule.confirmed).length;
    const isElement = topic.stage === "element";
    // dashed is "not in the total yet", as on the numbered plans
    const line = `1px ${topic.id === "open" ? "dashed" : "solid"} var(--mui-palette-borderStrong)`;
    return (
      <ButtonBase
        key={topic.id}
        aria-current={isSelected ? "true" : undefined}
        onClick={() => onSelect(topic.id)}
        sx={[
          {
            position: "relative",
            gridColumn: { [MAP]: isElement ? undefined : "span 2" },
            flexDirection: { xs: "column", [MAP]: isElement ? "column" : "row" },
            alignItems: { xs: "flex-start", [MAP]: isElement ? "flex-start" : "center" },
            justifyContent: "flex-start",
            gap: 1.25,
            p: 1.5,
            textAlign: "start",
            border: line,
            bgcolor: "background.paper",
            transition: "background-color 160ms",
            "&:hover": { bgcolor: primaryAlpha(0.05) },
          },
          isSelected && { outline: "2px solid", outlineColor: "primary.main", outlineOffset: "-1px", bgcolor: primaryAlpha(0.06) },
          topic.stage !== "read" && (stem("top", line) as object),
          topic.stage !== "result" && (stem("bottom", line) as object),
        ]}
      >
        <TopicFigure topic={topic.id} height={isElement ? 48 : 40} />
        <Box sx={{ minWidth: 0 }}>
          <Typography component="span" sx={{ display: "block", fontWeight: 600, fontSize: "0.9375rem", lineHeight: 1.3, color: isSelected ? "primary.main" : "text.primary" }}>
            {topic.title}
          </Typography>
          <Typography component="span" variant="caption" color="textSecondary" sx={{ display: "block" }}>
            {topic.rules.length > 0 ? t("steelRules.rules", { count: topic.rules.length }) : t("steelRules.fixed")}
          </Typography>
          {open > 0 && (
            <Typography component="span" variant="caption" sx={{ display: "block", color: "warning.main", fontWeight: 600 }}>
              {t("steelRules.notConfirmedCount", { count: open })}
            </Typography>
          )}
        </Box>
      </ButtonBase>
    );
  };

  return (
    <Box component="nav" aria-label={t("steelRules.map")} sx={{ display: "grid", rowGap: { xs: 2.5, [MAP]: `${DROP * 2 + 1}px` } }}>
      {STAGES.map((stage) => (
        <Box key={stage} sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", [MAP]: "112px minmax(0, 1fr)" }, gap: { xs: 1, [MAP]: 2 }, alignItems: "center" }}>
          <Typography variant="body2" color="textSecondary">
            {t(`steelRules.stage.${stage}`)}
          </Typography>
          <Box
            sx={{
              position: "relative",
              display: "grid",
              gap: `${GAP}px`,
              gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))", [MAP]: "repeat(6, minmax(0, 1fr))" },
              // the rails above and below the elements run from the middle of the first to the middle of the last
              ...(stage === "element" && {
                "&::before, &::after": {
                  content: '""',
                  display: { xs: "none", [MAP]: "block" },
                  position: "absolute",
                  insetInline: `calc((100% - ${5 * GAP}px) / 12)`,
                  borderTop: "1px solid",
                  borderColor: "borderStrong",
                },
                "&::before": { top: -DROP - 1 },
                "&::after": { bottom: -DROP - 1 },
              }),
              ...(stage !== "element" && { "& > button:first-of-type": { gridColumn: { [MAP]: "2 / span 2" } } }),
            }}
          >
            {topics.filter((topic) => topic.stage === stage).map(box)}
          </Box>
        </Box>
      ))}
    </Box>
  );
};

export default RulesMap;
