import { Response, Router } from "express";
import END_POINTS from "../models/endpoints";
import { AuthenticatedRequest, authMiddleware } from "../middleware/authMiddleware";
import { UserRole } from "../models/types/user";
import { COUNTRIES, MATERIALS, countryByCode } from "../services/marketPrices/catalog";
import { marketPrices } from "../services/marketPrices/MarketPriceService";

const marketPriceRoutes = Router();
const MP = END_POINTS.DASHBOARD.MARKET_PRICES;

const isAdmin = (req: AuthenticatedRequest) =>
  req.user?.role === UserRole.admin || req.user?.role === UserRole.super_admin;

/** Countries, materials and one country's latest prices (?country=EG). */
marketPriceRoutes.get(MP.LIST, authMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const country = countryByCode(String(req.query.country || "EG"));
    if (!country) { res.status(400).json({ error: "Unknown country" }); return; }
    const [prices, lastFetch] = await Promise.all([
      marketPrices().latest(country.code),
      marketPrices().lastFetch(country.code),
    ]);
    res.json({
      countries: COUNTRIES.map(({ code, name, currency, regions, sources }) => ({ code, name, currency, regions, sources })),
      materials: MATERIALS,
      country: country.code,
      lastFetch: lastFetch.at,
      lastFetchFailed: lastFetch.failed,
      prices,
    });
  } catch (err) {
    console.error("❌ market prices:", err);
    res.status(500).json({ error: "Could not load market prices" });
  }
});

/** ?country=EG&material=rebar&days=365 */
marketPriceRoutes.get(MP.HISTORY, authMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const country = countryByCode(String(req.query.country || ""));
    const material = MATERIALS.find((m) => m.id === req.query.material);
    if (!country || !material) { res.status(400).json({ error: "Unknown country or material" }); return; }
    const days = Math.min(Math.max(Number(req.query.days) || 365, 7), 1825);
    res.json({ history: await marketPrices().history(country.code, material.id, days) });
  } catch (err) {
    console.error("❌ market price history:", err);
    res.status(500).json({ error: "Could not load price history" });
  }
});

/**
 * Fetch one country now. Any signed-in user can ask; it runs at most once per ~20 h per country,
 * also after a failure (later requests get the stored prices; the daily job retries failures). Admins can force a new fetch with { force: true }.
 */
marketPriceRoutes.post(MP.REFRESH, authMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const country = countryByCode(String(req.body?.country || ""));
    if (!country) { res.status(400).json({ error: "Unknown country" }); return; }
    const forced = Boolean(req.body?.force) && isAdmin(req);
    const result = await marketPrices().refreshCountry(country.code, forced ? "forced" : "manual");
    res.json(result);
  } catch (err) {
    console.error("❌ market price refresh:", err);
    res.status(500).json({ error: "Could not refresh prices" });
  }
});

export default marketPriceRoutes;
