import { Box, Tab, Tabs } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  OverviewSection,
  ProjectSetupSection,
  QuantityTakeoffSection,
  SmartMapperSection,
  PricingSection,
  AnalysisExportSection,
  TipsFAQSection,
} from "./sections";

const sections = [
  { label: "Overview", id: "overview" },
  { label: "Project Setup", id: "project-setup" },
  { label: "Quantity Takeoff", id: "quantity-takeoff" },
  { label: "Smart Mapper", id: "smart-mapper" },
  { label: "Pricing", id: "pricing" },
  { label: "Analysis & Export", id: "analysis-export" },
  { label: "Tips & FAQ", id: "tips-faq" },
];

interface HowItWorksContentProps {
  stickyTop?: number | string;
}

const HowItWorksContent = ({ stickyTop = 0 }: HowItWorksContentProps) => {
  const [activeTab, setActiveTab] = useState(0);
  const isClickScrolling = useRef(false);
  const clickTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

  const handleTabClick = useCallback((_: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
    isClickScrolling.current = true;

    const el = document.getElementById(sections[newValue].id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    // Disable scroll-spy briefly during programmatic scroll
    clearTimeout(clickTimeoutRef.current);
    clickTimeoutRef.current = setTimeout(() => {
      isClickScrolling.current = false;
    }, 1000);
  }, []);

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
  }, []);

  return (
    <Box>
      {/* Sticky Tab Navigation */}
      <Box
        sx={{
          position: "sticky",
          top: stickyTop,
          zIndex: 10,
          bgcolor: "background.default",
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Tabs
          value={activeTab}
          onChange={handleTabClick}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            "& .MuiTab-root": {
              textTransform: "none",
              fontWeight: 500,
              minWidth: "auto",
              px: 2,
            },
            "& .Mui-selected": {
              fontWeight: 600,
            },
          }}
        >
          {sections.map((section) => (
            <Tab key={section.id} label={section.label} />
          ))}
        </Tabs>
      </Box>

      {/* Page Content */}
      <Box>
        <OverviewSection />
        <ProjectSetupSection />
        <QuantityTakeoffSection />
        <SmartMapperSection />
        <PricingSection />
        <AnalysisExportSection />
        <TipsFAQSection />
      </Box>
    </Box>
  );
};

export default HowItWorksContent;
