import { type ComponentType, lazy } from "react";

/** A part of the settings: shown under its own tab, with a heading of its own below the one of the page. */
export interface SettingsTab {
  /** last part of the address, and the key of its name: `admin.settings.tabs.<id>` */
  id: string;
  Content: ComponentType<{ embedded?: boolean }>;
}

/** What an admin can really set up, in order; market prices are only looked at, on their own page. A new setting is one line here and its name in the four languages. */
export const SETTINGS_TABS: SettingsTab[] = [
  { id: "steel-rules", Content: lazy(() => import("../DashboardSteelRules/DashboardSteelRules")) },
];
