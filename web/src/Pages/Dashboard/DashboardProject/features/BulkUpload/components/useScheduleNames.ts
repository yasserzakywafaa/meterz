import { useTranslation } from "react-i18next";

/** Element groups and floors as the server names them ("Core walls", "Ground floor"), in the reader's language. */
export const useScheduleNames = () => {
  const { t, i18n } = useTranslation("dashboard");
  const named = (kind: "group" | "floor") => (name: string) => {
    const key = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
    return i18n.exists(`bulkUpload.steelResults.${kind}.${key}`, { ns: "dashboard" }) ? t(`bulkUpload.steelResults.${kind}.${key}` as never) : name;
  };
  return { group: named("group"), floor: named("floor") };
};
