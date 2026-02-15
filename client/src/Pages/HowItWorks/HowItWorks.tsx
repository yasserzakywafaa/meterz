import { Container } from "@mui/material";
import HowItWorksContent from "src/components/shared/HowItWorks/HowItWorksContent";
import Page from "src/components/shared/Page/Page";

const HowItWorksPage = () => {
  return (
    <Page title="How It Works | Metriz" className="how-it-works-page">
      <Container sx={{ pt: 4, pb: 4 }}>
        <HowItWorksContent />
      </Container>
    </Page>
  );
};

export default HowItWorksPage;
