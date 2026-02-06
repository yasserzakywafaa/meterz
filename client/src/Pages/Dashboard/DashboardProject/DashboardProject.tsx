import { Box, Container, Tab, Tabs, Typography } from "@mui/material";
import {
  BulkUploadContextProvider,
  BulkUploadFeature,
} from "./features/BulkUpload";
import { useEffect, useState } from "react";

import ProjectBoqView from "./features/ProjectBoqView";
import { primaryColor } from "src/application/shared/themes";
import { useDashboardProjectContext } from "./store/Provider";
import { useParams } from "react-router-dom";

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel = ({ children, value, index }: TabPanelProps) => (
  <Box
    role="tabpanel"
    hidden={value !== index}
    id={`qto-tabpanel-${index}`}
    aria-labelledby={`qto-tab-${index}`}
    sx={{ pt: 3, animation: "fadeIn 0.25s ease-out" }}
  >
    {value === index && children}
  </Box>
);

const DashboardProject = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [tabValue, setTabValue] = useState(0);
  const {
    store: {
      state: { project },
    },
    manager: { setUp },
  } = useDashboardProjectContext();

  useEffect(() => {
    if (projectId) {
      setUp(projectId);
    }
  }, [projectId]);

  const handleTabChange = (_: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };

  return (
    <Container sx={{ margin: 0, maxWidth: "lg" }}>
      <Box sx={{ mb: 3 }}>
        <Typography
          variant="h4"
          component="h1"
          fontWeight={700}
          sx={{ color: primaryColor }}
        >
          {project?.name || "Project"}
        </Typography>

        <Typography variant="body1" component="h2" color="primary">
          {project?.description || "Project Description"}
        </Typography>
      </Box>

      <Box
        sx={{
          borderBottom: 1,
          borderColor: "divider",
          "& .MuiTabs-indicator": {
            height: 3,
            backgroundColor: primaryColor,
          },
          "& .MuiTab-root": {
            textTransform: "none",
            fontWeight: 600,
            fontSize: "0.95rem",
          },
        }}
      >
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          aria-label="QTO upload mode"
        >
          <Tab
            label="Quantity Takeoff"
            id="qto-tab-0"
            aria-controls="qto-tabpanel-0"
          />
          <Tab label="BOQ" id="qto-tab-1" aria-controls="qto-tabpanel-1" />
        </Tabs>
      </Box>

      <TabPanel value={tabValue} index={0}>
        <BulkUploadContextProvider>
          <BulkUploadFeature projectId={projectId ?? undefined} />
        </BulkUploadContextProvider>
      </TabPanel>

      <TabPanel value={tabValue} index={1}>
        <ProjectBoqView />
      </TabPanel>
    </Container>
  );
};

export default DashboardProject;
