import { Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useListFormat } from "src/shared/hooks/useListFormat";
import type { FileRole } from "../resultFacts";

/** Under a file's name: what it is good for when it has no quantities of its own, or why it failed. */
const FileRoleText = ({ role, error }: { role: FileRole; error?: string }) => {
  const { t, i18n } = useTranslation("dashboard");
  const list = useListFormat();
  if (role.role === "quantities" || (role.role === "failed" && !error)) return null;
  let text = error ?? "";
  if (role.role === "nothing") text = t("bulkUpload.fileRole.nothing");
  if (role.role === "tables") {
    // nouns keep their capital in German
    const name = (e: string) => (i18n.language.startsWith("de") ? e : e.toLocaleLowerCase(i18n.language));
    const elements = list(role.schedules.map((s) => name(t(`bulkUpload.steel.element.${s}`))));
    const what = [elements && t("bulkUpload.fileRole.schedules", { elements }), role.sections && t("bulkUpload.fileRole.sections")].filter((x): x is string => !!x);
    text = t("bulkUpload.fileRole.tables", { what: list(what) });
  }
  return (
    <Typography variant="caption" color={role.role === "failed" ? "error" : "textSecondary"} component="div" sx={{ maxWidth: "48ch" }}>
      {text}
    </Typography>
  );
};

export default FileRoleText;
