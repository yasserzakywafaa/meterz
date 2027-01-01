import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, FormHelperText, MenuItem, Switch, TextField, Typography } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { ReactNode, useState } from "react";

import { SteelDefault, SteelDefaultValue, SteelNumberField, SteelRule, SteelRuleUpdate } from "src/shared/types/steelRules";
import { useRuleText } from "./useRuleText";

interface RuleEditDialogProps {
  rule: SteelRule;
  onClose: () => void;
  /** True when it was saved. */
  onSave: (update: SteelRuleUpdate) => Promise<boolean>;
}

/** Numbers are kept as typed until they are saved. */
type Typed = string | Record<string, string>;
const typed = (value: SteelDefaultValue): Typed =>
  typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, String(v)])) : String(value);

const numberOf = (text: string, field: SteelNumberField): number | null => {
  const n = Number(text.replace(",", "."));
  const fits = text.trim() !== "" && Number.isFinite(n) && n >= field.min && n <= field.max && (!field.whole || Number.isInteger(n)) && (!field.oneOf || field.oneOf.includes(n));
  return fits ? n : null;
};

/** The value to save, or null while something does not fit. */
const valueOf = (item: SteelDefault, value: Typed): SteelDefaultValue | null => {
  if (item.kind === "choice") return value as string;
  if (item.kind === "number") return numberOf(value as string, item.fields![0]);
  const figures = item.fields!.map((f) => [f.key, numberOf((value as Record<string, string>)[f.key], f)] as const);
  return figures.every(([, n]) => n !== null) ? (Object.fromEntries(figures) as Record<string, number>) : null;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const Field = ({ children, onReset, resetLabel }: { children: ReactNode; onReset?: () => void; resetLabel: string }) => (
  <Box>
    {children}
    {onReset && (
      <Button size="small" onClick={onReset} sx={{ px: 0.5, minWidth: 0, mt: 0.25 }}>
        {resetLabel}
      </Button>
    )}
  </Box>
);

const RuleEditDialog = ({ rule, onClose, onSave }: RuleEditDialogProps) => {
  const { t, unit, quantity, defaultLines } = useRuleText();
  const [title, setTitle] = useState(rule.title);
  const [note, setNote] = useState(rule.note);
  const [confirmed, setConfirmed] = useState(rule.confirmed);
  const [values, setValues] = useState<Record<string, Typed>>(() => Object.fromEntries(rule.settings.map((s) => [s.key, typed(s.value)])));

  // Only what changed is sent, and the rulebook's own value is sent as "no change of ours".
  const update: SteelRuleUpdate = {};
  if (title.trim() !== rule.title) update.title = title.trim() === rule.standard.title ? null : title.trim();
  if (note.trim() !== rule.note) update.note = note.trim() === rule.standard.note ? null : note.trim();
  if (confirmed !== rule.confirmed) update.confirmed = confirmed === rule.standard.confirmed ? null : confirmed;
  const newValues = rule.settings.map((s) => [s, valueOf(s, values[s.key])] as const);
  const changed = newValues.filter(([s, v]) => v !== null && !same(v, s.value));
  if (changed.length) update.settings = Object.fromEntries(changed.map(([s, v]) => [s.key, same(v, s.standard) ? null : v]));
  const isValid = title.trim() !== "" && newValues.every(([, v]) => v !== null);

  const save = async () => {
    const isSaved = await onSave(update);
    if (isSaved) onClose();
    return isSaved;
  };

  const reset = (label: string) => t("steelRules.reset", { value: label });

  const figure = (item: SteelDefault, field: SteelNumberField, value: string, onChange: (text: string) => void) => {
    const label = field.label || item.label;
    const options = field.oneOf;
    return (
      <TextField
        key={field.key}
        fullWidth
        size="small"
        select={Boolean(options)}
        label={field.unit ? `${label} (${unit(field.unit)})` : label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={numberOf(value, field) === null}
        helperText={options ? undefined : t("steelRules.range", { min: quantity(field.min, ""), max: quantity(field.max, field.unit) })}
        slotProps={options ? undefined : { htmlInput: { inputMode: "decimal", dir: "ltr" } }}
      >
        {options?.map((n) => (
          <MenuItem key={n} value={String(n)}>
            {n}
          </MenuItem>
        ))}
      </TextField>
    );
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("steelRules.editRule", { rule: rule.title })}</DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2.5, alignContent: "start" }}>
        <Typography variant="body2" color="textSecondary">
          {t("steelRules.editHint")}
        </Typography>

        {rule.settings.map((item) => {
          const value = values[item.key];
          const set = (next: Typed) => setValues((all) => ({ ...all, [item.key]: next }));
          return (
            <Field key={item.key} resetLabel={reset(defaultLines(item, item.standard).join(", "))} onReset={same(valueOf(item, value), item.standard) ? undefined : () => set(typed(item.standard))}>
              {item.kind === "choice" && (
                <TextField select fullWidth size="small" label={item.label} value={value} onChange={(e) => set(e.target.value)}>
                  {item.options!.map((o) => (
                    <MenuItem key={o.value} value={o.value} sx={{ whiteSpace: "normal" }}>
                      {o.label}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              {item.kind === "number" && figure(item, item.fields![0], value as string, set)}
              {item.kind === "group" && (
                <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
                  <Typography component="legend" variant="body2" sx={{ fontWeight: 600, mb: 1.25, p: 0 }}>
                    {item.label}
                  </Typography>
                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                    {item.fields!.map((f) => figure(item, f, (value as Record<string, string>)[f.key], (text) => set({ ...(value as Record<string, string>), [f.key]: text })))}
                  </Box>
                </Box>
              )}
              {item.alsoUsedBy.length > 0 && <FormHelperText>{t("steelRules.alsoUsedBy", { rules: item.alsoUsedBy.join(", ") })}</FormHelperText>}
            </Field>
          );
        })}

        <Box>
          <FormControlLabel control={<Switch checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />} label={t("steelRules.confirmed")} sx={{ marginInlineStart: "-11px", marginInlineEnd: 0 }} />
          <FormHelperText>{t("steelRules.confirmedHint")}</FormHelperText>
        </Box>

        <Field resetLabel={reset(rule.standard.title)} onReset={title === rule.standard.title ? undefined : () => setTitle(rule.standard.title)}>
          <TextField fullWidth size="small" label={t("steelRules.field.title")} value={title} error={!title.trim()} onChange={(e) => setTitle(e.target.value)} helperText={t("steelRules.ownWords")} slotProps={{ htmlInput: { maxLength: 80 } }} />
        </Field>
        <Field resetLabel={t("steelRules.resetNote")} onReset={note === rule.standard.note ? undefined : () => setNote(rule.standard.note)}>
          <TextField fullWidth size="small" multiline minRows={2} maxRows={6} label={t("steelRules.field.note")} value={note} onChange={(e) => setNote(e.target.value)} helperText={t("steelRules.ownWords")} slotProps={{ htmlInput: { maxLength: 600 } }} />
        </Field>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>
          {t("steelRules.cancel")}
        </Button>
        <ActionButton variant="contained" disabled={!isValid || Object.keys(update).length === 0} onClick={save}>
          {t("steelRules.save")}
        </ActionButton>
      </DialogActions>
    </Dialog>
  );
};

export default RuleEditDialog;
