import { useTranslation } from "react-i18next";

import type { AiCall, DemoRun } from "src/shared/types/admin";
import { isolate, useAdminFormat } from "../shared/useAdminFormat";

/** Values of a demo takeoff in words. What was not noted at the time is said to be so, never shown as 0. */
export const useDemoText = () => {
  const { t, i18n } = useTranslation("dashboard");
  const fmt = useAdminFormat();
  const steel = (found: { steelT: number; partial: boolean }) => (found.steelT ? `${fmt.figure(found.steelT)} t${found.partial ? ` (${t("admin.partial")})` : ""}` : "–");
  return {
    steel,
    concrete: (m3: number) => (m3 ? `${fmt.figure(m3)} m³` : "–"),
    files: (run: DemoRun) => `${t("admin.demos.files", { count: run.files })}${fmt.comma}${isolate((run.types.length ? run.types : [run.kind === "pdf" ? "pdf" : "cad"]).join(" + ").toUpperCase())}`,
    found: (run: DemoRun) => (run.failed ? t("admin.demos.failed") : run.found ? steel(run.found) : t("admin.demos.notNoted")),
    /** a call without a known price makes the sum a lower limit */
    cost: (run: DemoRun, format = fmt.usd) => (run.unpriced ? t("admin.demos.atLeast", { usd: format(run.usd) }) : format(run.usd)),
    views: (views: number | null) => (views === null ? t("admin.demos.notNoted") : fmt.whole(views)),
    pass: (pass: string) => (i18n.exists(`dashboard:admin.demos.pass.${pass}`) ? t(`admin.demos.pass.${pass}`) : pass.replace(/_/g, " ")),
    state: (call: AiCall) => (call.stored ? t("admin.demos.stored") : call.ok ? t("admin.demos.answered") : t("admin.demos.noAnswer")),
  };
};
