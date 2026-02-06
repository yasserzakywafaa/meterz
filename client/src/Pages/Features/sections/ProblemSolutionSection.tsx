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
  const problems = [
    "Manual BOQ creation takes 2-3 days per project",
    "Human calculation errors cost thousands in rework",
    "Multiple drawings require tedious manual aggregation",
    "Tight tender deadlines cause stress and overtime",
  ];

  const solutions = [
    "Generate complete BOQ in under 10 minutes",
    "AI-powered accuracy eliminates calculation errors",
    "Automatic bulk processing aggregates all drawings",
    "Meet any deadline with time to spare",
  ];

  return (
    <SectionWrapper id="comparison">
      <SectionTitle
        title="Stop Wasting Time on Manual Takeoffs"
        subtitle="See how Metriz transforms your quantity takeoff process"
      />

      <Grid container spacing={4}>
        {/* Problems Column */}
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
              <CloseIcon /> The Old Way
            </Typography>
            <List disablePadding>
              {problems.map((problem) => (
                <ComparisonItem key={problem} text={problem} type="problem" />
              ))}
            </List>
          </Box>
        </Grid>

        {/* Solutions Column */}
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
              <CheckIcon /> The Metriz Way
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
