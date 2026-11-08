import { createContext, useContext } from "react";
import useBulkUploadStore, { BulkUploadStore } from "./store";
import { BulkUploadManager, useBulkUploadManager } from "./manager";

export interface BulkUploadContextProps {
  store: BulkUploadStore;
  manager: BulkUploadManager;
}

export interface BulkUploadContextProviderProps {
  children: React.ReactNode;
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
}: BulkUploadContextProviderProps) => {
  const store = useBulkUploadStore();
  const manager = useBulkUploadManager(store);

  return (
    <BulkUploadContext.Provider value={{ store, manager }}>
      {children}
    </BulkUploadContext.Provider>
  );
};
