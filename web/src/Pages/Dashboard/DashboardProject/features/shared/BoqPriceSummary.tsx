import { Alert, Box, Chip, Link, MenuItem, Paper, TextField, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { usePriceFormat } from "src/Pages/Dashboard/DashboardMarketPrices/usePriceFormat";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import type { BoqItem, BoqPrices } from "src/shared/types/boq";
import { PRICE_COUNTRIES } from "src/shared/utils/priceCountry";
import { priceFacts } from "./boqPrices";

interface BoqPriceSummaryProps {
  items: BoqItem[];
  prices?: BoqPrices | null;
  status?: "loading" | "ready" | "failed";
  /** the country asked for; the one of the prices when left out */
  country?: string;
  countries?: string[];
  /** left out: the prices are those of a day and stay as they are */
  onCountry?: (code: string) => void;
  otherCurrency?: string;
  /** beside the country: what else can be done with the prices */
  children?: ReactNode;
}

/** What the BOQ costs at market prices, what that leaves out, and each price with its day and source. */
const BoqPriceSummary = ({ items, prices, status = "ready", country, countries = PRICE_COUNTRIES, onCountry, otherCurrency, children }: BoqPriceSummaryProps) => {
  const { t } = useTranslation("dashboard");
  const n = useNumberFormat();
  const { day, country: nameOf, unitLabel } = usePriceFormat();
  const facts = priceFacts(items);
  const code = prices?.country ?? country ?? "";
  const known = countries.includes(code);
  const money = (v: number) => `\u2068${n(v)} ${prices?.currency ?? ""}\u2069`;

  return (
    <Paper variant="outlined" component="section" sx={{ p: { xs: 2, sm: 2.5 }, mb: 1.5, width: "100%" }} aria-label={t("boq.prices.title")} aria-busy={status === "loading"} data-boq-prices={prices ? facts.priced : status}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "flex-start", justifyContent: "space-between" }}>
        <Box sx={{ minWidth: 0, flex: "1 1 300px" }}>
          <Typography variant="body2" color="textSecondary">
            {t(facts.own ? "boq.prices.amount" : "boq.prices.materials")}
          </Typography>
          <Typography component="p" sx={{ fontSize: { xs: 26, sm: 30 }, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.25, fontVariantNumeric: "tabular-nums" }} data-boq-amount={facts.total}>
            {prices && facts.priced ? money(facts.total) : "–"}
          </Typography>
          {prices && facts.priced > 0 && (
            <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 1.5, rowGap: 0.5, mt: 0.5 }}>
              {facts.priced < facts.lines && <Chip color="warning" size="small" label={t("boq.prices.partial", { n: facts.priced, total: facts.lines })} sx={{ height: "auto", fontWeight: 600, "& .MuiChip-label": { whiteSpace: "normal", py: 0.375 } }} />}
              {facts.assumed > 0 && <Typography variant="body2">{t("boq.prices.assumed", { amount: money(facts.assumed) })}</Typography>}
            </Box>
          )}
        </Box>
        {(onCountry || children) && (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", flex: { xs: "1 1 100%", sm: "0 0 auto" } }}>
            {onCountry && (
              <TextField select size="small" label={t("boq.prices.country")} value={known ? code : ""} onChange={(e) => onCountry(e.target.value)} sx={{ minWidth: 200, flex: { xs: 1, sm: "none" } }}>
                {countries.map((c) => (
                  <MenuItem key={c} value={c}>
                    {nameOf(c)}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {children}
          </Box>
        )}
      </Box>

      {status === "loading" && (
        <Typography variant="body2" color="textSecondary" role="status" sx={{ mt: 1 }}>
          {t("boq.prices.loading")}
        </Typography>
      )}
      {status === "failed" && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {t("boq.prices.failed")}
        </Alert>
      )}
      {status === "ready" && !known && <Typography sx={{ mt: 1 }}>{t("boq.prices.choose")}</Typography>}
      {otherCurrency && (
        <Alert severity="info" sx={{ mt: 1.5 }}>
          {t("boq.prices.otherCurrency", { currency: otherCurrency, country: nameOf(code) })}
        </Alert>
      )}
      {status === "ready" && known && prices && !prices.rates.length && <Typography sx={{ mt: 1 }}>{t("boq.prices.none", { country: nameOf(code) })}</Typography>}

      {!!prices?.rates.length && (
        <>
          <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, mt: 1.5, display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" }, columnGap: 4 }}>
            {prices.rates.map((r) => (
              <Box component="li" key={r.material} sx={{ borderTop: 1, borderColor: "divider", py: 1, minWidth: 0 }} data-price-source={r.material}>
                <Typography sx={{ fontWeight: 600 }}>
                  {t(`marketPrices.materials.${r.material}`)}:{" "}
                  <Box component="bdi" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {n(r.price)} {prices.currency}/{unitLabel(r.unit)}
                  </Box>
                </Typography>
                <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
                  <Link href={r.sourceUrl} target="_blank" rel="noopener noreferrer">
                    <bdi>{r.sourceName}</bdi>
                  </Link>
                  , {t("marketPrices.published", { date: day(r.publishedOn) })}{r.basis !== "other" && <>, {t(`marketPrices.basis.${r.basis}` as never)}</>}
                  {(r.region || r.note) && (
                    <>
                      , <bdi>{[r.region, r.note].filter(Boolean).join(", ")}</bdi>
                    </>
                  )}
                </Typography>
                {r.suspect && (
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {t("marketPrices.suspect")}
                  </Typography>
                )}
              </Box>
            ))}
          </Box>
          <Typography variant="body2" color="textSecondary">
            {t("boq.prices.materialOnly")}
          </Typography>
        </>
      )}
    </Paper>
  );
};

export default BoqPriceSummary;
