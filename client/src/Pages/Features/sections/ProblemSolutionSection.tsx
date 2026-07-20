import {
  Box,
  Grid,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Typography,
} from "@mui/material";
import {
  SectionTitle,
  SectionWrapper,
} from "src/components/shared/LandingSections";

import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

interface ComparisonItemProps {
  text: string;
  type: "problem" | "solution";
}

const ComparisonItem = ({ text, type }: ComparisonItemProps) => (
  <ListItem sx={{ px: 0, py: 1 }}>
    <ListItemIcon sx={{ minWidth: 40 }}>
      <Box
        sx={{
          width: 28,
          height: 28,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: type === "problem" ? "#ff5252" : primaryColor,
          color: "white",
        }}
      >
        {type === "problem" ? (
          <CloseIcon sx={{ fontSize: 18 }} />
        ) : (
          <CheckIcon sx={{ fontSize: 18 }} />
        )}
      </Box>
    </ListItemIcon>
    <ListItemText
      primary={text}
      primaryTypographyProps={{
        variant: "body1",
        sx: { fontWeight: 500 },
      }}
    />
  </ListItem>
);

const ProblemSolutionSection = () => {
  const { t } = useTranslation("page");
  const problems = t("features.problemSolution.problems", {
    returnObjects: true,
  }) as string[];
  const solutions = t("features.problemSolution.solutions", {
    returnObjects: true,
  }) as string[];

  return (
    <SectionWrapper id="comparison">
      <SectionTitle
        title={t("features.problemSolution.title")}
        subtitle={t("features.problemSolution.subtitle")}
      />

      <Grid container spacing={4}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Box
            sx={{
              p: 4,
              bgcolor: "#ff525210",
              border: "1px solid",
              borderColor: "#ff525230",
              height: "100%",
            }}
          >
            <Typography
              variant="h5"
              component="h3"
              sx={{
                fontWeight: 600,
                mb: 3,
                color: "#d32f2f",
                display: "flex",
                alignItems: "center",
                gap: 1,
              }}
            >
              <CloseIcon /> {t("features.problemSolution.oldWay")}
            </Typography>
            <List disablePadding>
              {problems.map((problem) => (
                <ComparisonItem key={problem} text={problem} type="problem" />
              ))}
            </List>
          </Box>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Box
            sx={{
              p: 4,
              bgcolor: `${primaryColor}10`,
              border: "1px solid",
              borderColor: `${primaryColor}30`,
              height: "100%",
            }}
          >
            <Typography
              variant="h5"
              component="h3"
              sx={{
                fontWeight: 600,
                mb: 3,
                color: primaryColor,
                display: "flex",
                alignItems: "center",
                gap: 1,
              }}
            >
              <CheckIcon /> {t("features.problemSolution.meterzWay")}
            </Typography>
            <List disablePadding>
              {solutions.map((solution) => (
                <ComparisonItem
                  key={solution}
                  text={solution}
                  type="solution"
                />
              ))}
            </List>
          </Box>
        </Grid>
      </Grid>
    </SectionWrapper>
  );
};

export default ProblemSolutionSection;
