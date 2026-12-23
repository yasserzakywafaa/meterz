import CheckIcon from "@mui/icons-material/Check";
import { Box, Button, Skeleton, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { routes } from "src/application/routes";
import { SubscriptionPlanEnum } from "src/shared/types/user";
import { usePaymentCatalog } from "../Payment/usePaymentCatalog";
import { usePricing } from "./usePricing";

/** The plans, one row each: they share every feature and differ in the number of projects. */
export const Pricing = ({ hideTitle = false }: { hideTitle?: boolean }) => {
  const { t } = useTranslation("page");
  const localizedPath = useLocalizedPath();
  usePaymentCatalog();
  const { plans, catalogStatus, workflowFeatures, getPrice, getCurrency } = usePricing();

  const priceOf = (plan: (typeof plans)[number]) => {
    if (plan.title === SubscriptionPlanEnum.Free) return <strong>{t("pricing.free")}</strong>;
    if (catalogStatus === "loading") return <Skeleton width={88} />;
    const monthly = plan.product && getPrice(plan.product).monthly;
    if (monthly == null) {
      return (
        <Typography component="span" sx={{ color: "text.secondary" }}>
          {t("pricing.priceUnavailable")}
        </Typography>
      );
    }
    return (
      <>
        <strong>
          <bdi>
            {getCurrency(plan.title)}
            {monthly}
          </bdi>
        </strong>
        <Typography component="span" sx={{ color: "text.secondary" }}>
          {t("pricing.perMonth")}
        </Typography>
      </>
    );
  };

  const canSubscribe = (plan: (typeof plans)[number]) =>
    plan.title === SubscriptionPlanEnum.Free || (!!plan.product && getPrice(plan.product).monthly != null);

  return (
    <Box id="pricing-cards">
      {!hideTitle && (
        <>
          <Typography component="h2" variant="h3" sx={{ maxWidth: "18ch" }}>
            {t("pricing.title")}
          </Typography>
          <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "1.125rem", maxWidth: "58ch" }}>
            {t("pricing.subtitle")}
          </Typography>
        </>
      )}

      <Box
        sx={{
          mt: hideTitle ? { xs: 4, md: 1 } : { xs: 4, md: 6 },
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 8fr) minmax(0, 4fr)" },
          gap: { xs: 5, md: 8 },
          alignItems: "start",
        }}
      >
        <Box>
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, borderTop: 1, borderColor: "borderStrong" }}>
            {plans.map((plan) => (
              <Box
                component="li"
                key={plan.title}
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr auto", sm: "minmax(0, 5fr) minmax(0, 4fr) 176px" },
                  alignItems: "center",
                  columnGap: 2,
                  rowGap: 1.5,
                  py: 2.25,
                  borderBottom: 1,
                  borderColor: "divider",
                }}
              >
                <Box>
                  <Typography component="h3" variant="h5">
                    {plan.title}
                  </Typography>
                  <Typography sx={{ color: "text.secondary" }}>
                    {t("pricing.projects", { count: plan.projects })}
                  </Typography>
                </Box>
                <Box sx={{ fontSize: "1.25rem", fontVariantNumeric: "tabular-nums", textAlign: { xs: "end", sm: "start" } }}>
                  {priceOf(plan)}
                </Box>
                <Box sx={{ gridColumn: { xs: "1 / -1", sm: "auto" } }}>
                  {canSubscribe(plan)
                    ? plan.buttonText && (
                        <Button fullWidth disabled={plan.buttonDisabled} variant={plan.buttonVariant} onClick={plan.buttonAction}>
                          {plan.buttonText}
                        </Button>
                      )
                    : catalogStatus !== "loading" && (
                        <Button fullWidth component={Link} to={localizedPath(routes.contact)} variant="outlined">
                          {t("pricing.cta.contact")}
                        </Button>
                      )}
                </Box>
              </Box>
            ))}
          </Box>
          {catalogStatus === "unavailable" && (
            <Typography role="status" variant="body2" sx={{ mt: 2, color: "text.secondary" }}>
              {t("pricing.unavailableNote")}
            </Typography>
          )}
        </Box>

        <Box>
          <Typography component="h3" variant="h6" sx={{ pt: { md: 2 } }}>
            {t("pricing.everyPlan")}
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0 }}>
            {workflowFeatures.map((feature) => (
              <Box component="li" key={feature} sx={{ display: "flex", gap: 1.25, py: 0.75 }}>
                <CheckIcon aria-hidden sx={{ fontSize: 20, mt: "2px", color: "primary.main" }} />
                <Typography component="span" sx={{ color: "text.secondary" }}>
                  {feature}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
};
