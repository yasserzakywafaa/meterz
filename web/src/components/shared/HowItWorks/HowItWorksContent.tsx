import { BoqSection, DrawingSection, OverviewSection, PricesSection, QuantitiesSection, QuestionsSection } from "./sections";
import { Box, Container, Tab, Tabs } from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/** In the order of a takeoff; each has its name under `howItWorks.tabs`. */
const SECTION_IDS = ["overview", "quantities", "drawing", "boq", "prices", "questions"] as const;

/** How Meterz works, the same on the public page and in the dashboard. `publicPage` only adds the animated head and the demo. */
const HowItWorksContent = ({ publicPage = false }: { publicPage?: boolean }) => {
  const { t } = useTranslation("page");
  const [activeTab, setActiveTab] = useState(0);
  const isClickScrolling = useRef(false);
  const clickTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const sections = useMemo(() => SECTION_IDS.map((id) => ({ id, label: t(`howItWorks.tabs.${id}`) })), [t]);

  const handleTabClick = useCallback(
    (_: React.SyntheticEvent, newValue: number) => {
      setActiveTab(newValue);
      isClickScrolling.current = true;

      const el = document.getElementById(sections[newValue].id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = setTimeout(() => {
        isClickScrolling.current = false;
      }, 1000);
    },
    [sections],
  );

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (isClickScrolling.current) return;

        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = sections.findIndex((s) => s.id === entry.target.id);
            if (idx !== -1) {
              setActiveTab(idx);
            }
          }
        }
      },
      {
        rootMargin: "-20% 0px -60% 0px",
        threshold: 0.1,
      },
    );

    sections.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => {
      observer.disconnect();
      clearTimeout(clickTimeoutRef.current);
    };
  }, [sections]);

  return (
    <Box>
      <Box
        sx={{
          position: "sticky",
          top: "var(--header-height)",
          zIndex: 10,
          bgcolor: "background.default",
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Container maxWidth="lg">
        <Tabs
          value={activeTab}
          onChange={handleTabClick}
          variant="scrollable"
          scrollButtons={false}
          sx={{ "& .MuiTab-root": { minWidth: "auto", px: 0, marginInlineEnd: 3 } }}
        >
          {sections.map((section) => (
            <Tab key={section.id} label={section.label} />
          ))}
        </Tabs>
        </Container>
      </Box>

      <Box sx={{ "& section": { scrollMarginTop: "calc(var(--header-height) + 48px)" } }}>
        <OverviewSection publicPage={publicPage} />
        <QuantitiesSection />
        <DrawingSection />
        <BoqSection />
        <PricesSection />
        <QuestionsSection />
      </Box>
    </Box>
  );
};

export default HowItWorksContent;
