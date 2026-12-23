import APP_CONSTANTS from "src/application/shared/app_constants";
import { Product } from "@yasserzakywafaa/client-core";
import { SubscriptionPlanEnum } from "src/shared/types/user";
import { getCurrencySymbol } from "@yasserzakywafaa/client-core";
import { trackEvent } from "src/shared/utils/ga4";
import { routes } from "src/application/routes";
import { useApplicationContext } from "src/application/store/Provider";
import { useNavigate } from "react-router-dom";
import { usePaymentContext } from "../Payment/store/Provider";
import { usePricingModalContext } from "src/components/Modals/PricingModal/store/Provider";
import { useRegisterModalContext } from "src/components/Modals/RegisterModal/store/Provider";
import { useTranslation } from "react-i18next";

interface SubscriptionPlanProps {
  title: SubscriptionPlanEnum;
  /** Projects the plan allows. */
  projects: number;
  isCurrent: boolean;
  product?: Product;
  features: string[];
  buttonText: string;
  buttonDisabled?: boolean;
  buttonVariant: "text" | "outlined" | "contained";
  buttonAction?: () => void;
}

export const usePricing = () => {
  const { t } = useTranslation("page");
  const navigate = useNavigate();
  const {
    store: {
      state: {
        auth: { user, isAuthenticated },
        userType: {
          isFreeUser,
          isLiteUser,
          isBasicUser,
          isEssentialUser,
          isPremiumUser,
        },
      },
    },
    manager: { handleIsFetching },
  } = useApplicationContext();

  const {
    store: {
      state: { products, prices, catalogStatus },
    },
    manager: { handleCreateCheckoutSession },
  } = usePaymentContext();

  const {
    store: {
      state: { isVisible: isPricingModalVisible },
      handleTogglePricingModal,
    },
  } = usePricingModalContext();
  const {
    store: { handleToggleRegisterModal },
  } = useRegisterModalContext();

  const workflowFeatures = t("pricing.includes", { returnObjects: true }) as string[];

  const mapProductToMonthlyPlan = (plan: SubscriptionPlanEnum) => {
    const planName = plan.toLocaleLowerCase();

    const currentPlan = products.find((product) => {
      const productName = product.name.toLocaleLowerCase();
      if (
        productName.includes(planName) &&
        product.prices.find((price) => price.recurring?.interval === "month")
      ) {
        return product;
      } else return;
    });

    return currentPlan;
  };

  const mapProductToYearlyPlan = (plan: SubscriptionPlanEnum) => {
    const currentPlan = products.find((product) => {
      if (
        product.name.toLocaleLowerCase().includes(plan) &&
        product.prices.find((price) => price.recurring?.interval === "year")
      ) {
        return product;
      } else return;
    });

    return currentPlan;
  };

  const getMonthlyPlan = (plan: SubscriptionPlanEnum) => {
    return mapProductToMonthlyPlan(plan);
  };

  const getYearlyPlan = (plan: SubscriptionPlanEnum) => {
    return mapProductToYearlyPlan(plan);
  };

  const getPrice = (product: Product) => {
    const currentProductPrices = product.prices.flatMap((price) => price.id);

    const monthlyPrice = prices.find(
      (price) =>
        currentProductPrices.includes(price.id) &&
        price.recurring?.interval === "month",
    )?.unit_amount;

    const yearlyPrice = prices.find(
      (price) =>
        currentProductPrices.includes(price.id) &&
        price.recurring?.interval === "year",
    )?.unit_amount;

    // Undefined when Stripe has no such price: never shown or published as 0.
    const monthly = monthlyPrice != null ? monthlyPrice / 100 : undefined;
    const yearly = yearlyPrice != null ? yearlyPrice / 100 : undefined;

    return {
      monthly,
      yearly,
    };
  };

  const getCurrency = (plan: SubscriptionPlanEnum) => {
    const currency = prices.find(
      (price) => price.id === getMonthlyPlan(plan)?.default_price,
    )?.currency;

    return getCurrencySymbol(currency);
  };

  const handleOnSubscribeClick = async (
    subscriptionPlan: SubscriptionPlanEnum,
  ) => {
    trackEvent("subscribe_click", {
      plan: subscriptionPlan,
      source: isPricingModalVisible ? "pricing_modal" : "pricing_page",
    });

    if (!isAuthenticated) {
      trackEvent("sign_up", {
        method: "modal_open",
        source: "pricing_subscribe_click",
      });
      handleToggleRegisterModal();
      return;
    }

    switch (subscriptionPlan) {
      case SubscriptionPlanEnum.Free:
        navigate(routes.dashboard.projects.create);
        return;

      case SubscriptionPlanEnum.Lite:
        try {
          handleIsFetching(true);
          const defaultPriceId = products.find((prod) => {
            const prodName = prod.name.toLocaleLowerCase();
            const planName = SubscriptionPlanEnum.Lite.toLocaleLowerCase();

            return prodName.includes(planName);
          })?.default_price;
          const currentPriceObject = prices.find(
            (price) => price.id === defaultPriceId,
          );

          if (!defaultPriceId || !currentPriceObject) return;

          await handleCreateCheckoutSession(
            `${defaultPriceId}`,
            currentPriceObject,
            SubscriptionPlanEnum.Lite,
            user,
          );
          handleIsFetching(false);
        } catch (error) {
          console.error("Error:>>", error);
        } finally {
          handleIsFetching(false);
          isPricingModalVisible && handleTogglePricingModal();
        }
        return;

      case SubscriptionPlanEnum.Basic:
        try {
          handleIsFetching(true);
          const defaultPriceId = products.find((prod) => {
            const prodName = prod.name.toLocaleLowerCase();
            const planName = SubscriptionPlanEnum.Basic.toLocaleLowerCase();

            return prodName.includes(planName);
          })?.default_price;
          const currentPriceObject = prices.find(
            (price) => price.id === defaultPriceId,
          );

          if (!defaultPriceId || !currentPriceObject) return;

          await handleCreateCheckoutSession(
            `${defaultPriceId}`,
            currentPriceObject,
            SubscriptionPlanEnum.Basic,
            user,
          );
          handleIsFetching(false);
        } catch (error) {
          console.error("Error:>>", error);
        } finally {
          handleIsFetching(false);
          isPricingModalVisible && handleTogglePricingModal();
        }
        return;

      case SubscriptionPlanEnum.Essential:
        try {
          handleIsFetching(true);
          const defaultPriceId = products.find((prod) => {
            const prodName = prod.name.toLocaleLowerCase();
            const planName = SubscriptionPlanEnum.Essential.toLocaleLowerCase();

            return prodName.includes(planName);
          })?.default_price;
          const currentPriceObject = prices.find(
            (price) => price.id === defaultPriceId,
          );

          if (!defaultPriceId || !currentPriceObject) return;

          await handleCreateCheckoutSession(
            `${defaultPriceId}`,
            currentPriceObject,
            SubscriptionPlanEnum.Essential,
            user,
          );
          handleIsFetching(false);
        } catch (error) {
          console.error("Error:>>", error);
        } finally {
          handleIsFetching(false);
          isPricingModalVisible && handleTogglePricingModal();
        }
        return;

      case SubscriptionPlanEnum.Premium:
        try {
          handleIsFetching(true);
          const defaultPriceId = products.find((prod) => {
            const prodName = prod.name.toLocaleLowerCase();
            const planName = SubscriptionPlanEnum.Premium.toLocaleLowerCase();

            return prodName.includes(planName);
          })?.default_price;
          const currentPriceObject = prices.find(
            (price) => price.id === defaultPriceId,
          );

          if (!defaultPriceId || !currentPriceObject) return;

          await handleCreateCheckoutSession(
            `${defaultPriceId}`,
            currentPriceObject,
            SubscriptionPlanEnum.Premium,
            user,
          );
          handleIsFetching(false);
        } catch (error) {
          console.error("Error:>>", error);
        } finally {
          handleIsFetching(false);
          isPricingModalVisible && handleTogglePricingModal();
        }
        return;

      default:
        return;
    }
  };

  const getButtonText = (plan: SubscriptionPlanEnum) => {
    switch (plan) {
      case SubscriptionPlanEnum.Free:
        if (!isAuthenticated) return t("pricing.cta.createProjects");
        if (isFreeUser) return t("pricing.cta.createProjects");
        else return "";

      case SubscriptionPlanEnum.Lite:
        if (!isAuthenticated) return t("pricing.cta.registerSubscribe");
        if (isFreeUser) return t("pricing.cta.upgrade");
        if (!isLiteUser && (isBasicUser || isEssentialUser || isPremiumUser))
          return "";
        else return t("pricing.cta.currentPlan");

      case SubscriptionPlanEnum.Basic:
        if (!isAuthenticated) return t("pricing.cta.registerSubscribe");
        if (isFreeUser || isLiteUser) return t("pricing.cta.upgrade");
        if (!isBasicUser && (isEssentialUser || isPremiumUser)) return "";
        else return t("pricing.cta.currentPlan");

      case SubscriptionPlanEnum.Essential:
        if (!isAuthenticated) return t("pricing.cta.registerSubscribe");
        if (isFreeUser || isLiteUser || isBasicUser) return t("pricing.cta.upgrade");
        if (!isBasicUser && !isEssentialUser && isPremiumUser) return "";
        else return t("pricing.cta.currentPlan");

      case SubscriptionPlanEnum.Premium:
        if (!isAuthenticated) return t("pricing.cta.registerSubscribe");
        if (!isPremiumUser) return t("pricing.cta.upgrade");
        else return t("pricing.cta.currentPlan");

      default:
        return t("pricing.cta.upgrade");
    }
  };

  const planOf = (
    title: SubscriptionPlanEnum,
    projects: number,
    isCurrent: boolean,
    isRecommended: boolean,
  ): SubscriptionPlanProps => ({
    title,
    projects,
    isCurrent,
    product: title === SubscriptionPlanEnum.Free ? undefined : getMonthlyPlan(title),
    features: [t("pricing.projects", { count: projects }), ...workflowFeatures],
    buttonDisabled: isCurrent && title !== SubscriptionPlanEnum.Free,
    buttonText: getButtonText(title),
    buttonVariant: isRecommended ? "contained" : "outlined",
    buttonAction: () => handleOnSubscribeClick(title),
  });

  // Plans differ only in how many projects they allow.
  const plans: SubscriptionPlanProps[] = [
    planOf(SubscriptionPlanEnum.Free, APP_CONSTANTS.MAX_APP_LIMIT_FREE, isAuthenticated && isFreeUser, !isAuthenticated),
    planOf(SubscriptionPlanEnum.Lite, APP_CONSTANTS.MAX_APP_LIMIT_LITE, isLiteUser, isAuthenticated && isFreeUser),
    planOf(SubscriptionPlanEnum.Basic, APP_CONSTANTS.MAX_APP_LIMIT_BASIC, isBasicUser, isLiteUser),
    planOf(SubscriptionPlanEnum.Essential, APP_CONSTANTS.MAX_APP_LIMIT_ESSENTIAL, isEssentialUser, isBasicUser),
    planOf(SubscriptionPlanEnum.Premium, APP_CONSTANTS.MAX_APP_LIMIT_PREMIUM, isPremiumUser, isEssentialUser),
  ];

  return {
    plans,
    prices,
    catalogStatus,
    workflowFeatures,
    getPrice,
    getCurrency,
    getMonthlyPlan,
    getYearlyPlan,
    handleOnSubscribeClick,
  };
};
