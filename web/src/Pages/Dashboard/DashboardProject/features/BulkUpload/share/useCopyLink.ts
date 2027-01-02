import { useTranslation } from "react-i18next";

import { routes } from "src/application/routes";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";

export const shareUrl = (id: string) => `${window.location.origin}${routes.share(id)}`;

/** Copies the address of a link and says so. */
export const useCopyLink = () => {
  const { t } = useTranslation("dashboard");
  return async (id: string) => {
    try {
      await navigator.clipboard.writeText(shareUrl(id));
      Notify({ content: t("share.copied"), type: ToastTypes.Success });
    } catch {
      Notify({ content: t("share.copyFailed"), type: ToastTypes.Error });
    }
  };
};
