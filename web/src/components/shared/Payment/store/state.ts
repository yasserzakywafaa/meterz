import { Price, Product } from "@yasserzakywafaa/client-core";

export interface PaymentInitialState {
  publishableKey: string;
  clientSecret: string;
  products: Product[];
  prices: Price[];
  /** Prices and products from Stripe. `unavailable`: the request failed, so no price may be shown. */
  catalogStatus: "loading" | "ready" | "unavailable";
}

export const getPaymentInitialState = (): PaymentInitialState => {
  return {
    publishableKey: "",
    clientSecret: "",
    products: [],
    prices: [],
    catalogStatus: "loading",
  };
};
