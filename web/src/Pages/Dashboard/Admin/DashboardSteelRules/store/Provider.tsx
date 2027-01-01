import { createContext, useContext } from "react";
import { DashboardSteelRulesManager, useDashboardSteelRulesManager } from "./manager";
import useDashboardSteelRulesStore, { DashboardSteelRulesStore } from "./store";

interface DashboardSteelRulesContextProps {
  store: DashboardSteelRulesStore;
  manager: DashboardSteelRulesManager;
}

const DashboardSteelRulesContext = createContext<DashboardSteelRulesContextProps | undefined>(undefined);

export const useDashboardSteelRulesContext = () => {
  const context = useContext(DashboardSteelRulesContext);
  if (!context) {
    throw new Error("useDashboardSteelRulesContext must be used within a DashboardSteelRulesContextProvider");
  }
  return context;
};

export const DashboardSteelRulesContextProvider = ({ children }: { children: React.ReactNode }) => {
  const store = useDashboardSteelRulesStore();
  const manager = useDashboardSteelRulesManager(store);

  return <DashboardSteelRulesContext.Provider value={{ store, manager }}>{children}</DashboardSteelRulesContext.Provider>;
};
