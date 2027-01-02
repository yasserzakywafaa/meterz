import { Button, Link } from "@mui/material";
import { useTranslation } from "react-i18next";

import { routes } from "src/application/routes";
import { useCopyLink } from "src/Pages/Dashboard/DashboardProject/features/BulkUpload";

/** Opens the link of a visitor, or copies it to send on. */
const LinkActions = ({ id, tabIndex }: { id: string; tabIndex?: number }) => {
  const { t } = useTranslation("dashboard");
  const copy = useCopyLink();
  return (
    <>
      {/* in a tab of its own: the address holds the key and must not reach the statistics of this page */}
      <Link href={routes.share(id)} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex} variant="body2" sx={{ marginInlineEnd: 1 }}>
        {t("admin.demos.open")}
      </Link>
      <Button size="small" onClick={() => copy(id)} tabIndex={tabIndex}>
        {t("share.copy")}
      </Button>
    </>
  );
};

export default LinkActions;
