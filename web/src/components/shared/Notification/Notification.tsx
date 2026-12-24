import { isValidElement, type ReactNode } from "react";
import { Toaster, toast } from "@yasserzakywafaa/client-core/web/toast";
import { useAppDirection } from "@yasserzakywafaa/client-core/web/i18n";

import { useAppResolvedThemeMode } from "src/application/hooks/useAppResolvedThemeMode";

interface NotificationToast {
  content: ReactNode;
  type?: `${ToastTypes}`;
}

export enum ToastTypes {
  Info = "info",
  Error = "error",
  Success = "success",
  Warning = "warning",
  Default = "default",
}

/** Where toasts appear. Mounted once in AppContent, so a toast outlives a page change. */
export const Notification = () => (
  <Toaster theme={useAppResolvedThemeMode()} dir={useAppDirection()} />
);

export const Notify = ({ content, type = ToastTypes.Default }: NotificationToast) => {
  // API errors can carry anything as their message; it is shown as text, never as HTML.
  const message = isValidElement(content) ? content : String(content ?? "");

  return type === "default" ? toast(message) : toast[type](message);
};
