import { Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import type { BoqItem } from "src/shared/types/boq";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { priceKind } from "./boqPrices";

/** Under the description of a line: where its rate comes from, or that it has none. `phone`: with the figures, which have no columns there. */
const LinePrice = ({ item, currency, phone }: { item: BoqItem; currency: string; phone?: boolean }) => {
  const { t } = useTranslation("dashboard");
  const n = useNumberFormat();
  const kind = priceKind(item);
  const assumed = kind === "grade" || kind === "quantity";
  return (
    <Typography variant="body2" component="div" color="textSecondary" data-line-price={kind} sx={{ fontWeight: 400 }}>
      {phone && item.amount != null && (
        <Typography component="div" variant="body2" sx={{ display: { md: "none" }, color: "text.primary", fontVariantNumeric: "tabular-nums" }}>
          <bdi>
            {n(item.amount)} {currency}
          </bdi>{" "}
          {item.rate != null && (
            <bdi>
              ({n(item.rate)} / {item.unit})
            </bdi>
          )}
        </Typography>
      )}
      {assumed ? <b>{t(`boq.prices.line.${kind}`)}</b> : t(`boq.prices.line.${kind}`)}
    </Typography>
  );
};

export default LinePrice;
