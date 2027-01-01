import { useTranslation } from "react-i18next";

import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import { isolate } from "src/shared/utils/isolate";
import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { SteelDefault, SteelDefaultValue, SteelRule, SteelRuleChange } from "src/shared/types/steelRules";

/** Numbers, units, defaults and changes in words, in the reader's language. */
export const useRuleText = () => {
  const { t } = useTranslation("dashboard");
  const when = useDateTimeFormat();
  const whole = useNumberFormat(0);
  const fraction = useNumberFormat(1);
  const hundredths = useNumberFormat(2);

  const number = (value: number) => (Number.isInteger(value) ? whole(value) : Number.isInteger(value * 10) ? fraction(value) : hundredths(value));
  const unit = (name: string) => (name === "%" ? "%" : name ? t(`steelRules.unit.${name === "m²" ? "m2" : name}`) : "");
  const quantity = (value: number, name: string) => [number(value), unit(name)].filter(Boolean).join(" ");

  /** A calculation from the server, with the reader's decimal sign. */
  const working = (text: string) => text.replace(/(\d)\.(\d)/g, `$1${fraction(0.5).replace(/\d/g, "")}$2`);

  /** One line per figure of the default. */
  const defaultLines = (item: SteelDefault, value: SteelDefaultValue = item.value): string[] => {
    if (item.kind === "choice") return [item.options?.find((o) => o.value === value)?.label ?? String(value)];
    if (item.kind === "number") return [quantity(value as number, item.fields![0].unit)];
    return item.fields!.map((f) => `${f.label}: ${quantity((value as Record<string, number>)[f.key], f.unit)}`);
  };

  const change = ({ at, by }: SteelRuleChange) => {
    const date = when(at);
    return by ? t("steelRules.changedBy", { name: isolate(by), date }) : t("steelRules.changedOn", { date });
  };

  /** Whether a rule is confirmed, and since when and by whom when that was decided here. */
  const confirmation = ({ confirmed, edited }: SteelRule) => {
    if (!edited.confirmed) return t(confirmed ? "steelRules.confirmed" : "steelRules.notConfirmed");
    const { at, by } = edited.confirmed;
    const values = { name: isolate(by ?? ""), date: when(at) };
    if (confirmed) return t(by ? "steelRules.confirmedBy" : "steelRules.confirmedOn", values);
    return `${t("steelRules.notConfirmed")}. ${t(by ? "steelRules.takenBackBy" : "steelRules.takenBackOn", values)}`;
  };

  return { t, confirmation, unit, quantity, working, defaultLines, change, kg: hundredths };
};
