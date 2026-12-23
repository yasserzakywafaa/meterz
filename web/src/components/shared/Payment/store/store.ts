import { PaymentInitialState, getPaymentInitialState } from "./state";
import { Price, Product } from "@yasserzakywafaa/client-core";

import { useState } from "react";

export interface PaymentStore {
  state: PaymentInitialState;
  setClientSecret: (clientSecret: string) => void;
  setPublishableKey: (publishableKey: string) => void;
  setProducts: (products: Product[]) => void;
  setPrices: (prices: Price[]) => void;
  setCatalogStatus: (catalogStatus: PaymentInitialState["catalogStatus"]) => void;
}

const usePaymentStore = (): PaymentStore => {
  const initialState = getPaymentInitialState();
  const [state, setState] = useState<PaymentInitialState>(initialState);

  const setPublishableKey = (publishableKey: string) => {
    setState((prev) => ({
      ...prev,
      publishableKey,
    }));
  };

  const setClientSecret = (clientSecret: string) => {
    setState((prev) => ({
      ...prev,
      clientSecret,
    }));
  };

  const setProducts = (products: Product[]) => {
    setState((prev) => ({
      ...prev,
      products,
    }));
  };

  const setPrices = (prices: Price[]) => {
    setState((prev) => ({
      ...prev,
      prices,
    }));
  };

  const setCatalogStatus = (catalogStatus: PaymentInitialState["catalogStatus"]) => {
    setState((prev) => ({
      ...prev,
      catalogStatus,
    }));
  };

  return {
    state,
    setClientSecret,
    setPublishableKey,
    setProducts,
    setPrices,
    setCatalogStatus,
  };
};

export default usePaymentStore;
