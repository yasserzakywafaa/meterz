import { Grid } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  TestimonialCard,
} from "src/components/shared/LandingSections";
import { testimonials } from "src/shared/mockedData/Testimonials";
import { useTranslation } from "react-i18next";

const TestimonialsSection = () => {
  const { t } = useTranslation("page");

  return (
    <SectionWrapper background="alternate">
      <SectionTitle
        title={t("features.testimonials.title")}
        subtitle={t("features.testimonials.subtitle")}
      />

      <Grid container spacing={3}>
        {testimonials.map((testimonial) => (
          <Grid key={testimonial.author} size={{ xs: 12, md: 4 }}>
            <TestimonialCard
              author={testimonial.author}
              authorTitle={testimonial.authorTitle || ""}
              quote={testimonial.reviewBody}
              rating={testimonial.rating}
            />
          </Grid>
        ))}
      </Grid>
    </SectionWrapper>
  );
};

export default TestimonialsSection;
