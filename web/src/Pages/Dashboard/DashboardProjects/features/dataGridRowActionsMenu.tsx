import {
  Box,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Typography,
} from "@mui/material";
import { Delete, Edit, GroupAdd, MoreVert } from "@mui/icons-material";
import { useTranslation } from "react-i18next";

import { DashboardProjectsGridFields } from "./dataGridConfig";
import DeleteProjectDialog from "./deleteProjectDialog";
import { GridRenderCellParams } from "@mui/x-data-grid";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useDashboardProjectsContext } from "../store/Provider";
import { useMorphNavigate } from "@yasserzakywafaa/client-core/web/motion/grid";
import { useState } from "react";

const DataGridRowActionsMenu = (params: GridRenderCellParams) => {
  const { t } = useTranslation("dashboard");
  const { t: tCommon } = useTranslation("common");
  const navigate = useMorphNavigate();
  const {
    manager: { handleDeleteProject, handleShareProject },
  } = useDashboardProjectsContext();
  const canShare = !!useApplicationContext().store.state.auth.user?.workspaceId && !params.row.shared;

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleToggleMenu = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(anchorEl ? null : event.currentTarget);
  };

  const handleOnClickViewEdit =
    (params: GridRenderCellParams<DashboardProjectsGridFields>) => () => {
      navigate(routes.dashboard.projects.projectById(params.row.id), {
        name: params.row.name,
      });
      handleMenuClose();
    };

  const handleOnClickDelete =
    (params: GridRenderCellParams<DashboardProjectsGridFields>) => () => {
      const project = params.row;
      setProjectToDelete({
        id: project.id,
        name: project.name,
      });
      setIsDeleteDialogOpen(true);
      handleMenuClose();
    };

  const handleConfirmDelete = () => {
    if (projectToDelete) {
      handleDeleteProject(projectToDelete.id);
      setIsDeleteDialogOpen(false);
      setProjectToDelete(null);
    }
  };

  const handleCloseDeleteDialog = () => {
    setIsDeleteDialogOpen(false);
    setProjectToDelete(null);
  };

  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "center",
        gap: 1
      }}>
      <IconButton
        size="small"
        color="secondary"
        aria-haspopup="true"
        aria-controls={anchorEl ? "row-actions-menu" : undefined}
        aria-expanded={anchorEl ? "true" : undefined}
        onClick={handleToggleMenu}
      >
        <MoreVert />
      </IconButton>
      <Menu
        id="row-actions-menu"
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleMenuClose}
        onClick={handleToggleMenu}
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "right",
        }}
        transformOrigin={{
          vertical: "top",
          horizontal: "right",
        }}
      >
        <MenuItem onClick={handleOnClickViewEdit(params)}>
          <Edit fontSize="small" sx={{ mr: 1 }} />
          <Typography variant="body2" sx={{ fontSize: "14px" }}>
            {t("projects.viewEdit")}
          </Typography>
        </MenuItem>

        {canShare && (
          <MenuItem onClick={() => handleShareProject(params.row.id)}>
            <GroupAdd fontSize="small" sx={{ marginInlineEnd: 1 }} />
            <Typography variant="body2" sx={{ fontSize: "14px" }}>
              {t("projects.share")}
            </Typography>
          </MenuItem>
        )}

        <Divider sx={{ my: 1 }} />

        <MenuItem
          onClick={handleOnClickDelete(params)}
          sx={{ color: "error.main" }}
        >
          <Delete fontSize="small" sx={{ mr: 1 }} />
          <Typography variant="body2" sx={{ fontSize: "14px" }}>
            {tCommon("delete")}
          </Typography>
        </MenuItem>
      </Menu>
      {projectToDelete && (
        <DeleteProjectDialog
          isOpen={isDeleteDialogOpen}
          onClose={handleCloseDeleteDialog}
          onConfirm={handleConfirmDelete}
          projectName={projectToDelete.name}
        />
      )}
    </Box>
  );
};

export default DataGridRowActionsMenu;
