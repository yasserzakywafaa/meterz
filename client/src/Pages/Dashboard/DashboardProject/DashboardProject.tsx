import { Box, Container, Typography } from "@mui/material";

import QtoDemo from "./features/qto_demo";
import { useDashboardProjectContext } from "./store/Provider";
import { useEffect } from "react";
import { useParams } from "react-router-dom";

const DashboardProject = () => {
  const { projectId } = useParams<{ projectId: string }>();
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

  console.log("🔍 DashboardProject:>>>", { project });

  return (
    <Container sx={{ margin: "0" }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
        <Typography variant="h4" component="h1" color="primary" gutterBottom>
          {project?.name || "Project"}
        </Typography>
      </Box>
      <Box sx={{ mt: 4 }}>
        <QtoDemo />
      </Box>
    </Container>
  );
};

export default DashboardProject;
