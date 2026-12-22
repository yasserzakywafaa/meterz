import { useEffect } from "react";
import { isServerRendering } from "@yasserzakywafaa/client-core/web/framework";
import { usePaymentContext } from "./store/Provider";

let catalogInitStarted = false;

/** Loads Stripe price/product catalog without mounting a wrapper component. */
export const usePaymentCatalog = (): void => {
  const {
    manager: { setUp },
  } = usePaymentContext();

  useEffect(() => {
    if (isServerRendering()) return;
    if (catalogInitStarted) return;
    catalogInitStarted = true;
    setUp();
  }, [setUp]);
};
