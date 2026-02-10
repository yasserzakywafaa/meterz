import {
  DashboardWorkspaceManager,
  useDashboardWorkspaceManager,
} from "./manager";
import { createContext, useContext } from "react";
import useDashboardWorkspaceStore, {
  DashboardWorkspaceStore,
} from "./store";

export interface DashboardWorkspaceContextProps {
  store: DashboardWorkspaceStore;
  manager: DashboardWorkspaceManager;
}

export interface DashboardWorkspaceContextProviderProps {
  children: React.ReactNode;
}

const DashboardWorkspaceContext = createContext<
  DashboardWorkspaceContextProps | undefined
>(undefined);

export const useDashboardWorkspaceContext = () => {
  const context = useContext(DashboardWorkspaceContext);
  if (!context) {
    throw new Error(
      "useDashboardWorkspaceContext must be used within a DashboardWorkspaceContextProvider",
    );
  }
  return context;
};

export const DashboardWorkspaceContextProvider = (
  params: DashboardWorkspaceContextProviderProps,
) => {
  const store = useDashboardWorkspaceStore();
  const manager = useDashboardWorkspaceManager(store);

  return (
    <DashboardWorkspaceContext.Provider value={{ store, manager }}>
      {params.children}
    </DashboardWorkspaceContext.Provider>
  );
};
