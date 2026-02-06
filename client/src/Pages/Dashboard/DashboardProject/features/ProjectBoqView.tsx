import { Box, Button, Typography } from "@mui/material";
import { useCallback, useEffect, useState } from "react";

import { BoqItem } from "src/shared/types/boq";
import { BoqTableEditable } from "./shared";
import END_POINTS from "src/application/shared/endpoints";
import GetAppIcon from "@mui/icons-material/GetApp";
import SaveIcon from "@mui/icons-material/Save";
import axios from "src/application/shared/axiosConfig";
import { useDashboardProjectContext } from "../store/Provider";
import { useParams } from "react-router-dom";

const ProjectBoqView = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const {
    store: {
      state: { project },
    },
    manager: { handleSaveProjectBoq },
  } = useDashboardProjectContext();

  const [items, setItems] = useState<BoqItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (project?.boq?.items?.length) {
      setItems(project.boq.items);
    } else {
      setItems([]);
    }
  }, [project?.boq?.items]);

  const handleSave = useCallback(async () => {
    if (!projectId) return;
    setSaving(true);
    try {
      await handleSaveProjectBoq(projectId, {
        boq: {
          items,
          qtoSummary: project?.boq?.qtoSummary,
          processedAt: project?.boq?.processedAt ?? new Date().toISOString(),
          sourceFiles: project?.boq?.sourceFiles,
        },
        tenderInfo: project?.tenderInfo,
      });
    } finally {
      setSaving(false);
    }
  }, [
    projectId,
    items,
    project?.boq?.qtoSummary,
    project?.boq?.processedAt,
    project?.boq?.sourceFiles,
    project?.tenderInfo,
    handleSaveProjectBoq,
  ]);

  const downloadExport = useCallback(
    async (format: "xlsx" | "pdf") => {
      if (!projectId) return;
      const url =
        format === "xlsx"
          ? END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_XLSX(projectId)
          : END_POINTS.DASHBOARD.PROJECTS.EXPORT_BOQ_PDF(projectId);
      const filename = `boq-${projectId}.${format}`;
      try {
        const { data } = await axios.get(url, { responseType: "blob" });
        const blob = new Blob([data]);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        URL.revokeObjectURL(link.href);
      } catch (e) {
        console.error("Export failed:", e);
      }
    },
    [projectId],
  );

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: 3,
          flexWrap: "wrap",
          gap: 2,
          p: 2,
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Typography variant="h6" fontWeight={600} color="primary">
          Bill of Quantities
        </Typography>
        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
          <Button
            variant="outlined"
            size="large"
            startIcon={<GetAppIcon />}
            onClick={() => downloadExport("xlsx")}
          >
            Export Excel
          </Button>
          <Button
            variant="outlined"
            size="medium"
            startIcon={<GetAppIcon />}
            onClick={() => downloadExport("pdf")}
          >
            Export PDF
          </Button>
          <Button
            variant="contained"
            size="large"
            startIcon={<SaveIcon />}
            onClick={handleSave}
            disabled={saving}
            sx={{ minWidth: 100 }}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </Box>
      </Box>
      <BoqTableEditable items={items} onItemsChange={setItems} />
    </Box>
  );
};

export default ProjectBoqView;
