import { Box, Container, Typography } from "@mui/material";
import type { ReactNode } from "react";

interface EmbeddablePageProps {
  title: string;
  intro: string;
  /** shown inside another page, which has the main heading and the margins */
  embedded?: boolean;
  /** beside the heading */
  actions?: ReactNode;
  children: ReactNode;
}

/** A page of the dashboard that can also stand under a tab of the admin settings. */
const EmbeddablePage = ({ title, intro, embedded, actions, children }: EmbeddablePageProps) => {
  const content = (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "flex-end", justifyContent: "space-between" }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant={embedded ? "h5" : "h4"} component={embedded ? "h2" : "h1"}>
            {title}
          </Typography>
          <Typography color="textSecondary" sx={{ mt: 0.5, maxWidth: "75ch" }}>
            {intro}
          </Typography>
        </Box>
        {actions}
      </Box>
      {children}
    </>
  );
  return embedded ? content : <Container maxWidth="lg" sx={{ py: 3 }}>{content}</Container>;
};

export default EmbeddablePage;
