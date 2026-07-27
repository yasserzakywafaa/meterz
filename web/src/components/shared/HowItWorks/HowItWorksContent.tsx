import {
  AnalysisExportSection,
  OverviewSection,
  PricingSection,
  ProjectSetupSection,
  QuantityTakeoffSection,
  SmartMapperSection,
  TipsFAQSection,
} from "./sections";
import { Box, Tab, Tabs } from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

const SECTION_IDS = [
  "overview",
  "project-setup",
  "quantity-takeoff",
  "smart-mapper",
  "pricing",
  "analysis-export",
  "tips-faq",
] as const;

const HowItWorksContent = () => {
  const { t } = useTranslation("page");
  const [activeTab, setActiveTab] = useState(0);
  const isClickScrolling = useRef(false);
  const clickTimeoutRef = useRef<ReturnType<typeof setTimeout>>();

  const sections = useMemo(
    () => [
      { label: t("howItWorks.tabs.overview"), id: SECTION_IDS[0] },
      { label: t("howItWorks.tabs.projectSetup"), id: SECTION_IDS[1] },
      { label: t("howItWorks.tabs.quantityTakeoff"), id: SECTION_IDS[2] },
      { label: t("howItWorks.tabs.smartMapper"), id: SECTION_IDS[3] },
      { label: t("howItWorks.tabs.pricing"), id: SECTION_IDS[4] },
      { label: t("howItWorks.tabs.analysisExport"), id: SECTION_IDS[5] },
      { label: t("howItWorks.tabs.tipsFaq"), id: SECTION_IDS[6] },
    ],
    [t],
  );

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
          top: { xs: "4rem", md: "5rem" },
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
