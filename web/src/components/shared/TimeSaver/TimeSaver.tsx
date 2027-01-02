import { Box, Button, MenuItem, Slider, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { localeFromLanguage } from "@yasserzakywafaa/client-core";
import { AnimatedNumber, prefersReducedMotion } from "@yasserzakywafaa/client-core/web/motion";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useNumberFormat } from "src/shared/hooks/useNumberFormat";
import { compare, MINUTES_TO_READ, PRESETS, squareHours, STANDARD, type Work, WORKDAY_HOURS } from "./timeSaver";

const CURRENCIES = ["USD", "EUR", "GBP", "EGP", "SAR", "AED"];
/** How long the longer of the two takes in a race. */
const RACE_MS = 4500;

/** A number with its slider: what it is, and its value in words beside it. */
const Dial = ({ label, value, text, min, max, step = 1, onChange }: { label: string; value: number; text: string; min: number; max: number; step?: number; onChange: (v: number) => void }) => {
  const id = useId();
  return (
    <Box>
      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, alignItems: "baseline" }}>
        <Typography id={id} variant="body2">
          {label}
        </Typography>
        <Typography component="bdi" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
          {text}
        </Typography>
      </Box>
      <Slider value={value} min={min} max={max} step={step} onChange={(_, v) => onChange(v as number)} aria-labelledby={id} getAriaValueText={() => text} sx={{ "& .MuiSlider-thumb": { borderRadius: 0 }, "& .MuiSlider-rail, & .MuiSlider-track": { borderRadius: 0 }, /* MUI counts from the right there, but moves the handle to the left */ "[dir=rtl] & .MuiSlider-thumb": { transform: "translate(50%, -50%)" } }} />
    </Box>
  );
};

/** Hours as squares, filled up to now. */
const Hours = ({ hours, now, each, color }: { hours: number; now: number; each: number; color: string }) => (
  <Box aria-hidden sx={{ display: "flex", flexWrap: "wrap", gap: "3px", minHeight: 14 }}>
    {Array.from({ length: Math.ceil(hours / each - 1e-9) }, (_, i) => {
      const full = Math.min(1, Math.max(0, (Math.min(hours, now) - i * each) / each));
      return (
        <Box key={i} sx={{ width: 14, height: 14, border: 1, borderColor: color, position: "relative" }}>
          <Box sx={{ position: "absolute", insetBlock: 0, insetInlineStart: 0, bgcolor: color, width: `${full * 100}%` }} />
        </Box>
      );
    })}
  </Box>
);

/** A takeoff by hand beside the same one with Meterz: choose the drawings, change what is assumed, and let the two race. */
const TimeSaver = () => {
  const { t, i18n } = useTranslation("page");
  const [work, setWork] = useState<Work>(STANDARD);
  const [currency, setCurrency] = useState("USD");
  const set = (change: Partial<Work>) => setWork((w) => ({ ...w, ...change }));
  const { byHand, withMeterz, saved, money, days } = compare(work);
  const most = Math.max(byHand, withMeterz);
  const each = squareHours(most);

  const plain = useNumberFormat(0);
  const fine = useNumberFormat(1);
  const say = useMemo(() => {
    const locale = `${localeFromLanguage(i18n.language)}-u-nu-latn`;
    const unit = (of: string, digits: number) => {
      const f = new Intl.NumberFormat(locale, { style: "unit", unit: of, unitDisplay: "long", maximumFractionDigits: digits });
      return (v: number) => f.format(v);
    };
    const cash = new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 });
    return { hours: unit("hour", 1), minutes: unit("minute", 1), money: (v: number) => cash.format(v) };
  }, [i18n.language, currency]);

  // the race: both start together, Meterz stops when it is done. null: no race, all squares are full
  const [now, setNow] = useState<number | null>(null);
  const frame = useRef(0);
  const stop = () => {
    cancelAnimationFrame(frame.current);
    setNow(null);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(stop, [work]);
  const race = () => {
    cancelAnimationFrame(frame.current);
    if (prefersReducedMotion()) return;
    const start = performance.now();
    const step = (at: number) => {
      const hours = (Math.max(0, at - start) / RACE_MS) * most;
      if (hours >= most) return setNow(null);
      setNow(hours);
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };

  const preset = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((k) => PRESETS[k].drawings === work.drawings && PRESETS[k].elements === work.elements) ?? null;
  const reward = saved < 0.05 ? "none" : days < 0.5 ? "hours" : days < 1 ? "afternoon" : days < 5 ? "days" : "weeks";
  const lanes = [
    { key: "hand", hours: byHand, color: "text.secondary" },
    { key: "meterz", hours: withMeterz, color: "primary.main" },
  ] as const;

  return (
    <Box data-time-saver={fine(saved)} sx={{ border: 1, borderColor: "text.primary", bgcolor: "background.paper", display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 5fr) minmax(0, 7fr)" } }}>
      <Box sx={{ p: { xs: 2, sm: 3 }, display: "grid", gap: 1.5, alignContent: "start", borderInlineEnd: { md: 1 }, borderBottom: { xs: 1, md: 0 }, borderColor: { xs: "divider", md: "divider" } }}>
        <ToggleButtonGroup exclusive size="small" value={preset} onChange={(_, k: keyof typeof PRESETS | null) => k && set(PRESETS[k])} aria-label={t("features.saver.building")} sx={{ "& button": { flex: 1, minHeight: 44 } }}>
          {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((k) => (
            <ToggleButton key={k} value={k}>
              {t(`features.saver.preset.${k}`)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Dial label={t("features.saver.drawings")} value={work.drawings} text={plain(work.drawings)} min={1} max={60} onChange={(drawings) => set({ drawings })} />
        <Dial label={t("features.saver.elements")} value={work.elements} text={plain(work.elements)} min={5} max={120} step={5} onChange={(elements) => set({ elements })} />

        <Typography component="h3" sx={{ fontWeight: 600, mt: 1 }}>
          {t("features.saver.assumed")}
        </Typography>
        <Dial label={t("features.saver.perElement")} value={work.minutesPerElement} text={say.minutes(work.minutesPerElement)} min={0.5} max={6} step={0.5} onChange={(minutesPerElement) => set({ minutesPerElement })} />
        <Dial label={t("features.saver.check")} value={work.minutesToCheck} text={say.minutes(work.minutesToCheck)} min={5} max={60} step={5} onChange={(minutesToCheck) => set({ minutesToCheck })} />
        <Box sx={{ display: "flex", gap: 1 }}>
          <TextField
            size="small"
            type="number"
            label={t("features.saver.hourCost")}
            value={work.hourCost || ""}
            onChange={(e) => set({ hourCost: Math.min(100000, Math.max(0, Number(e.target.value) || 0)) })}
            slotProps={{ htmlInput: { min: 0, inputMode: "decimal" } }}
            sx={{ flex: 1 }}
          />
          <TextField select size="small" label={t("features.saver.currency")} value={currency} onChange={(e) => setCurrency(e.target.value)} sx={{ width: 104 }}>
            {CURRENCIES.map((c) => (
              <MenuItem key={c} value={c}>
                {c}
              </MenuItem>
            ))}
          </TextField>
        </Box>
      </Box>

      <Box sx={{ p: { xs: 2, sm: 3 }, display: "flex", flexDirection: "column", gap: 2.5, minWidth: 0 }}>
        {lanes.map(({ key, hours, color }) => (
          <Box key={key} data-lane={key}>
            <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, mb: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>{t(`features.saver.${key}`)}</Typography>
              <Typography component="bdi" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 600, whiteSpace: "nowrap" }}>
                {say.hours(now === null ? hours : Math.min(hours, now))}
              </Typography>
            </Box>
            <Hours hours={hours} now={now ?? hours} each={each} color={color} />
          </Box>
        ))}
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
          <Typography variant="body2" color="textSecondary">
            {t(each === 1 ? "features.saver.squareHour" : "features.saver.squareDay", { n: WORKDAY_HOURS })}
          </Typography>
          <Button variant="outlined" onClick={race} disabled={now !== null}>
            {t("features.saver.race")}
          </Button>
        </Box>

        <Box sx={{ borderTop: 1, borderColor: "divider", pt: 2, mt: "auto" }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 5, rowGap: 1 }}>
            {[
              { label: t("features.saver.saved"), value: saved, format: say.hours },
              { label: t("features.saver.money"), value: money, format: say.money },
            ].map(({ label, value, format }) => (
              <Box key={label}>
                <Typography variant="body2" color="textSecondary">
                  {label}
                </Typography>
                <Typography component="div" sx={{ fontSize: { xs: 28, sm: 36 }, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2, fontVariantNumeric: "tabular-nums" }}>
                  <AnimatedNumber value={value} format={format} />
                </Typography>
              </Box>
            ))}
          </Box>
          <Typography role="status" sx={{ mt: 1, fontWeight: 600 }} data-reward={reward}>
            {t(`features.saver.reward.${reward}`, { n: fine(days) })}
          </Typography>
        </Box>
        <Typography variant="body2" color="textSecondary" data-assumptions>
          {t("features.saver.note", { read: MINUTES_TO_READ })}
        </Typography>
      </Box>
    </Box>
  );
};

export default TimeSaver;
