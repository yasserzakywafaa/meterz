import { FolderZip, InsertDriveFile } from "@mui/icons-material";
import {
  Box,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import {
  SectionWrapper,
  SectionTitle,
  FeatureCard,
} from "src/components/shared/LandingSections";
import { InfoCallout, ConceptExplainer } from "../components";
import { primaryColor } from "src/application/shared/themes";
import { useTranslation } from "react-i18next";

const QuantityTakeoffSection = () => {
  const { t } = useTranslation("page");
  const uploadSteps = t("howItWorks.quantityTakeoff.uploadSteps", {
    returnObjects: true,
  }) as string[];

  return (
    <SectionWrapper id="quantity-takeoff" spacing="compact">
      <SectionTitle
        title={t("howItWorks.quantityTakeoff.title")}
        subtitle={t("howItWorks.quantityTakeoff.subtitle")}
        titleVariant="h3"
      />
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <FeatureCard
            icon={<InsertDriveFile />}
            title={t("howItWorks.quantityTakeoff.dwgTitle")}
            description={t("howItWorks.quantityTakeoff.dwgDescription")}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <FeatureCard
            icon={<FolderZip />}
            title={t("howItWorks.quantityTakeoff.zipTitle")}
            description={t("howItWorks.quantityTakeoff.zipDescription")}
          />
        </Grid>
      </Grid>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.quantityTakeoff.howToUpload")}
      </Typography>
      <Box component="ol" sx={{ pl: 2.5, mb: 4 }}>
        {uploadSteps.map((step, i) => (
          <Box
            component="li"
            key={i}
            sx={{
              mb: 1.5,
              pl: 1,
              "& strong": { color: primaryColor },
            }}
          >
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                lineHeight: 1.7,
              }}
            >
              {step}
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 2 }}>
        {t("howItWorks.quantityTakeoff.whatGetsExtracted")}
      </Typography>
      <TableContainer sx={{ mb: 3, border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: "action.hover" }}>
              <TableCell sx={{ fontWeight: 700 }}>
                {t("howItWorks.quantityTakeoff.table.material")}
              </TableCell>
              <TableCell sx={{ fontWeight: 700 }}>
                {t("howItWorks.quantityTakeoff.table.detected")}
              </TableCell>
              <TableCell sx={{ fontWeight: 700 }}>
                {t("howItWorks.quantityTakeoff.table.units")}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell sx={{ fontWeight: 600 }}>
                {t("howItWorks.quantityTakeoff.table.concrete")}
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("howItWorks.quantityTakeoff.table.concreteDetected")}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("howItWorks.quantityTakeoff.table.concreteUnits")}
                </Typography>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell sx={{ fontWeight: 600 }}>
                {t("howItWorks.quantityTakeoff.table.steel")}
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("howItWorks.quantityTakeoff.table.steelDetected")}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("howItWorks.quantityTakeoff.table.steelUnits")}
                </Typography>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mb: 3,
          lineHeight: 1.7,
        }}
      >
        {t("howItWorks.quantityTakeoff.mergeNote")}
      </Typography>
      <ConceptExplainer title={t("howItWorks.quantityTakeoff.layerDetection.title")}>
        {t("howItWorks.quantityTakeoff.layerDetection.body")}
      </ConceptExplainer>
      <InfoCallout variant="pro-tip">
        {t("howItWorks.quantityTakeoff.proTip")}
      </InfoCallout>
      <InfoCallout variant="warning">
        {t("howItWorks.quantityTakeoff.warning")}
      </InfoCallout>
    </SectionWrapper>
  );
};

export default QuantityTakeoffSection;
