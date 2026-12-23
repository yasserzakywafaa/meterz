import {
  createBreadcrumbSchema,
  createProductListSchema,
  useSchemaOrg,
} from "src/shared/utils/schemaOrg";

import Page from "src/components/shared/Page/Page";
import { Pricing } from "src/components/shared/Pricing/Pricing";
import { getCurrencyCode } from "@yasserzakywafaa/client-core";
import { routes } from "src/application/routes";
import { SubscriptionPlanEnum } from "src/shared/types/user";
import { useLocalizedPath } from "@yasserzakywafaa/client-core/web/i18n";
import { useMemo } from "react";
import { usePaymentContext } from "src/components/shared/Payment/store/Provider";
import { usePricing } from "src/components/shared/Pricing/usePricing";
import { usePricingContext } from "./store/Provider";
import { useTranslation } from "react-i18next";

const PricingPage = () => {
  const { t } = useTranslation("page");
  const localizedPath = useLocalizedPath();
  const {
    store: {
      state: { isFetching },
    },
  } = usePricingContext();

  const { plans, getPrice } = usePricing();
  const {
    store: {
      state: { prices },
    },
  } = usePaymentContext();

  // Generate Product schemas for all pricing plans
  const productListSchema = useMemo(() => {
    const pricingPlans = plans.flatMap((plan) => {
      const price =
        plan.title === SubscriptionPlanEnum.Free
          ? 0
          : plan.product && getPrice(plan.product).monthly;
      // No offer for a paid plan whose price is unknown.
      if (price == null) return [];

      // Get actual currency code (EUR, USD, CHF) from prices, not symbol
      let currencyCode = "USD";
      if (plan.product && prices.length > 0) {
        const monthlyPrice = prices.find(
          (price) =>
            plan.product?.prices.some((p) => p.id === price.id) &&
            price.recurring?.interval === "month",
        );
        currencyCode = getCurrencyCode(monthlyPrice?.currency);
      }

      return {
        title: plan.title,
        product: plan.product,
        price,
        currency: currencyCode,
        interval: "month" as const,
      };
    });

    return createProductListSchema(pricingPlans);
  }, [plans, getPrice, prices]);

  // Generate Breadcrumb schema
  const breadcrumbSchema = useMemo(() => {
    const breadcrumbs = [
      { name: t("pricing.breadcrumbHome"), url: localizedPath(routes.features) },
      { name: t("pricing.breadcrumbPricing"), url: localizedPath(routes.pricing) },
    ];
    return createBreadcrumbSchema(breadcrumbs);
  }, [t, localizedPath]);

  // Inject Schema.org structured data
  useSchemaOrg(productListSchema, "product-list-schema");
  useSchemaOrg(breadcrumbSchema, "breadcrumb-schema");

  return (
    <Page
      title={t("pricing.pageTitle")}
      className="pricing-page"
      isLoading={isFetching}
      seo={{
        description: t("pricing.subtitle"),
        segment: routes.pricing,
      }}
    >
      <Pricing titleComponent="h1" />
    </Page>
  );
};

export default PricingPage;
