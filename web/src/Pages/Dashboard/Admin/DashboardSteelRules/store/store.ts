import { useState } from "react";
import { SteelRulebook } from "src/shared/types/steelRules";
import { DashboardSteelRulesState, initialDashboardSteelRulesState } from "./state";

export interface DashboardSteelRulesStore {
  state: DashboardSteelRulesState;
  setRulebook: (rulebook: SteelRulebook) => void;
  setHasFailed: (hasFailed: boolean) => void;
}

const useDashboardSteelRulesStore = (): DashboardSteelRulesStore => {
  const [state, setState] = useState(initialDashboardSteelRulesState);

  return {
    state,
    setRulebook: (rulebook) => setState({ rulebook, hasFailed: false }),
    setHasFailed: (hasFailed) => setState((prev) => ({ ...prev, hasFailed })),
  };
};

export default useDashboardSteelRulesStore;
