import { createContext, useContext } from "react";
import useBulkUploadStore, { BulkUploadStore } from "./store";
import { TakeoffConnection } from "./connection";
import { BulkUploadManager, useBulkUploadManager } from "./manager";

export interface BulkUploadContextProps {
  store: BulkUploadStore;
  manager: BulkUploadManager;
  connection: TakeoffConnection;
}

export interface BulkUploadContextProviderProps {
  children: React.ReactNode;
  connection: TakeoffConnection;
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
  connection,
}: BulkUploadContextProviderProps) => {
  const store = useBulkUploadStore(connection.project?.country);
  const manager = useBulkUploadManager(store, connection);

  return (
    <BulkUploadContext.Provider value={{ store, manager, connection }}>
      {children}
    </BulkUploadContext.Provider>
  );
};
