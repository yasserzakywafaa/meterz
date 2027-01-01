import axios from "axios";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import END_POINTS from "src/application/shared/endpoints";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { SteelRulebook, SteelRuleUpdate } from "src/shared/types/steelRules";
import { DashboardSteelRulesStore } from "./store";

export interface DashboardSteelRulesManager {
  handleGetRulebook: () => Promise<void>;
  /** True when it was saved. */
  handleUpdateRule: (ruleId: string, update: SteelRuleUpdate) => Promise<boolean>;
}

export const useDashboardSteelRulesManager = (store: DashboardSteelRulesStore): DashboardSteelRulesManager => {
  const { t, i18n } = useTranslation("dashboard");
  // only the newest request may fill the page: the language can change while one is running
  const newest = useRef(0);
  const params = { lang: i18n.language.slice(0, 2) };

  const handleGetRulebook = async () => {
    const mine = ++newest.current;
    try {
      const { data } = await axios.get<SteelRulebook>(END_POINTS.DASHBOARD.STEEL_RULEBOOK.GET, { params });
      if (mine === newest.current) store.setRulebook(data);
    } catch (error) {
      console.error("❌ Failed to get the steel rules:", error);
      if (mine === newest.current) store.setHasFailed(true);
    }
  };

  const handleUpdateRule = async (ruleId: string, update: SteelRuleUpdate) => {
    const mine = ++newest.current;
    try {
      const { data } = await axios.put<SteelRulebook>(END_POINTS.DASHBOARD.STEEL_RULEBOOK.UPDATE_RULE(ruleId), update, { params });
      if (mine === newest.current) store.setRulebook(data);
      Notify({ content: t("steelRules.saved"), type: ToastTypes.Success });
      return true;
    } catch (error) {
      console.error("❌ Failed to save the steel rule:", error);
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        Notify({ content: t("steelRules.changedMeanwhile"), type: ToastTypes.Error });
        await handleGetRulebook();
        return false;
      }
      Notify({ content: (axios.isAxiosError(error) && error.response?.data?.message) || t("steelRules.saveFailed"), type: ToastTypes.Error });
      return false;
    }
  };

  return { handleGetRulebook, handleUpdateRule };
};
