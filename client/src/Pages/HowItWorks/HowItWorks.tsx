import { Container } from "@mui/material";
import Page from "src/components/shared/Page/Page";
import HowItWorksContent from "src/components/shared/HowItWorks/HowItWorksContent";

const HowItWorksPage = () => {
  return (
    <Page title="How It Works | Metriz" className="how-it-works-page">
      <Container sx={{ pt: 4, pb: 4 }}>
        <HowItWorksContent stickyTop={80} />
      </Container>
    </Page>
  );
};

export default HowItWorksPage;
