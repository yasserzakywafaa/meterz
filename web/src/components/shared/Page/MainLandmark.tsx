import { Box } from "@mui/material";
import React, { createContext, useContext } from "react";

// A page has one <main>. Layouts that render their own <main> (DashboardLayout)
// wrap their content in InsideMainLandmark, so a Page inside them renders a <div>.
const InsideMainContext = createContext(false);

export const InsideMainLandmark: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <InsideMainContext.Provider value={true}>{children}</InsideMainContext.Provider>
);

export const MainLandmark: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const insideMain = useContext(InsideMainContext);
  return (
    <InsideMainLandmark>
      <Box component={insideMain ? "div" : "main"} sx={{ flex: "1 0 auto" }}>{children}</Box>
    </InsideMainLandmark>
  );
};
