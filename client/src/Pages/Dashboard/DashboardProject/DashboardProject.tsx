import { Box, Container, Tab, Tabs, Typography } from "@mui/material";

import QtoDemo from "./features/qto_demo";
import {
  BulkUploadFeature,
  BulkUploadContextProvider,
} from "./features/BulkUpload";
import { useDashboardProjectContext } from "./store/Provider";
import { useEffect, useState } from "react";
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
    sx={{ pt: 3 }}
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
    <Container sx={{ margin: "0" }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
        <Typography variant="h4" component="h1" color="primary" gutterBottom>
          {project?.name || "Project"}
        </Typography>
      </Box>

      {/* Upload Mode Tabs */}
      <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          aria-label="QTO upload mode"
        >
          <Tab label="Single File" id="qto-tab-0" aria-controls="qto-tabpanel-0" />
          <Tab label="Bulk Upload" id="qto-tab-1" aria-controls="qto-tabpanel-1" />
        </Tabs>
      </Box>

      {/* Single File Upload */}
      <TabPanel value={tabValue} index={0}>
        <QtoDemo />
      </TabPanel>

      {/* Bulk Upload */}
      <TabPanel value={tabValue} index={1}>
        <BulkUploadContextProvider>
          <BulkUploadFeature />
        </BulkUploadContextProvider>
      </TabPanel>
    </Container>
  );
};

export default DashboardProject;
