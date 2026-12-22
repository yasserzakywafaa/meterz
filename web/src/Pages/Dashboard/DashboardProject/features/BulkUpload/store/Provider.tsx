import { createContext, useContext } from "react";
import useBulkUploadStore, { BulkUploadStore } from "./store";
import { BulkUploadManager, useBulkUploadManager } from "./manager";

export interface BulkUploadContextProps {
  store: BulkUploadStore;
  manager: BulkUploadManager;
  /** Public demo: no login, no project; its own endpoints and limits. */
  demo: boolean;
}

export interface BulkUploadContextProviderProps {
  children: React.ReactNode;
  demo?: boolean;
}

const BulkUploadContext = createContext<BulkUploadContextProps | undefined>(
  undefined,
);

export const useBulkUploadContext = () => {
  const context = useContext(BulkUploadContext);
  if (!context) {
    throw new Error(
      "useBulkUploadContext must be used within a BulkUploadContextProvider",
    );
  }
  return context;
};

export const BulkUploadContextProvider = ({
  children,
  demo = false,
}: BulkUploadContextProviderProps) => {
  const store = useBulkUploadStore();
  const manager = useBulkUploadManager(store, demo);

  return (
    <BulkUploadContext.Provider value={{ store, manager, demo }}>
      {children}
    </BulkUploadContext.Provider>
  );
};
