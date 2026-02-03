import { Grid } from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  TestimonialCard,
} from "src/components/shared/LandingSections";
import { testimonials } from "src/shared/mockedData/Testimonials";

const TestimonialsSection = () => {
  return (
    <SectionWrapper background="alternate">
      <SectionTitle
        title="Trusted by Construction Professionals"
        subtitle="See what quantity surveyors and engineers say about Metriz"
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
