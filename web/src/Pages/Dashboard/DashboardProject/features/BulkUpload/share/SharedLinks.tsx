import { Box, Button, Link, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useTranslation } from "react-i18next";

import { routes } from "src/application/routes";
import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import type { ShareRow } from "src/shared/types/share";

export const shareUrl = (id: string) => `${window.location.origin}${routes.share(id)}`;

/** Stops a link of an account; the links that are left. */
const stopMine = async (id: string) => (await axios.delete<{ shares: ShareRow[] }>(END_POINTS.DASHBOARD.QTO.SHARE(id))).data.shares;

interface SharedLinksProps {
  shares: ShareRow[];
  onChange: (shares: ShareRow[]) => void;
  /** links of a visitor are stopped another way, and hold no answers */
  stopLink?: (id: string) => Promise<ShareRow[]>;
  withAnswers?: boolean;
}

/** My links that still work: open, copy or stop one. */
const SharedLinks = ({ shares, onChange, stopLink = stopMine, withAnswers = true }: SharedLinksProps) => {
  const { t } = useTranslation("dashboard");
  const when = useDateTimeFormat();

  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(shareUrl(id));
      Notify({ content: t("share.copied"), type: ToastTypes.Success });
    } catch {
      Notify({ content: t("share.copyFailed"), type: ToastTypes.Error });
    }
  };
  const stop = async (id: string) => {
    try {
      onChange(await stopLink(id));
      return true;
    } catch (error) {
      // over, or stopped in another window: gone all the same
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        onChange(shares.filter((s) => s.id !== id));
        return true;
      }
      Notify({ content: t("share.stopFailed"), type: ToastTypes.Error });
      console.error("Stop sharing:", error);
      return false;
    }
  };

  return (
    <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }} data-shared-links={shares.length}>
      {shares.map((s) => (
        <Box component="li" key={s.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 0.5, py: 1, borderTop: 1, borderColor: "divider" }}>
          <Box sx={{ flex: "1 1 200px", minWidth: 0 }}>
            {/* in a tab of its own: the address holds the key and must not reach the statistics of this page */}
            <Link href={routes.share(s.id)} target="_blank" rel="noopener noreferrer" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>
              <bdi>{s.label || t("share.untitled")}</bdi>
            </Link>
            <Typography variant="body2" color="textSecondary">
              {withAnswers && `${t("share.answers", { count: s.answers })}, `}
              {t("share.until", { date: when(s.expiresAt) })}
            </Typography>
          </Box>
          <Button size="small" onClick={() => copy(s.id)}>
            {t("share.copy")}
          </Button>
          <ActionButton size="small" color="error" onClick={() => stop(s.id)}>
            {t("share.stop")}
          </ActionButton>
        </Box>
      ))}
    </Box>
  );
};

export default SharedLinks;
