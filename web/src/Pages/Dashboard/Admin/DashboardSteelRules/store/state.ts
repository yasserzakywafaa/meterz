import { SteelRulebook } from "src/shared/types/steelRules";

export interface DashboardSteelRulesState {
  rulebook: SteelRulebook | null;
  hasFailed: boolean;
}

export const initialDashboardSteelRulesState: DashboardSteelRulesState = {
  rulebook: null,
  hasFailed: false,
};
