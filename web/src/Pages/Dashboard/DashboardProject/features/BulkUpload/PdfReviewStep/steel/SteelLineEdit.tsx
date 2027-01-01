import { Box, Button, Checkbox, FormControlLabel, TextField } from "@mui/material";
import { ActionButton } from "@yasserzakywafaa/client-core/web/motion";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CorrectionInput, SteelField, SteelLine, SteelTakeoff } from "src/shared/types/steel";
import { useBulkUploadContext } from "../../store/Provider";
import { FIELDS, parseValue, sameOpen, valueOf } from "./steelSteps";

const show = (v?: number) => (v === undefined ? "" : String(Number(v.toFixed(3))));

/** Correct the numbers of one line. Code recalculates; an open line closes when nothing is missing any more. */
const SteelLineEdit = ({ line, steel, onDone }: { line: SteelLine; steel: SteelTakeoff; onDone: () => void }) => {
  const { t } = useTranslation("dashboard");
  const { store, manager } = useBulkUploadContext();
  const busy = store.state.isProcessing;
  const fields: (SteelField | "dia_mm" | "times")[] = ["dia_mm", ...FIELDS[line.kind], "times"];
  const before = (f: (typeof fields)[number]) => show(f === "dia_mm" ? line.dia_mm || undefined : f === "times" ? line.times : valueOf(line, f));
  const [text, setText] = useState(() => Object.fromEntries(fields.map((f) => [f, before(f)])));
  const others = sameOpen(steel, line);
  const [all, setAll] = useState(false);

  const changed = fields.filter((f) => text[f] !== before(f));
  const valid = changed.length > 0 && changed.every((f) => parseValue(text[f]) !== null);
  const send = async (changes: CorrectionInput[]) => {
    const worked = await manager.correct(changes);
    if (worked) onDone();
    return worked;
  };

  return (
    <Box
      component="form"
      onSubmit={(e) => {
        e.preventDefault();
        const set = Object.fromEntries(changed.map((f) => [f, parseValue(text[f])!]));
        if (valid && !busy) void send([line, ...(all ? others : [])].map((l) => ({ kind: "steel", line: l.id, set })));
      }}
      sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, py: 1.5 }}
    >
      {fields.map((f) => (
        <TextField
          key={f}
          size="small"
          label={t(`bulkUpload.steel.field.${f}`)}
          value={text[f]}
          onChange={(e) => setText((s) => ({ ...s, [f]: e.target.value }))}
          error={(!!text[f] || text[f] !== before(f)) && parseValue(text[f]) === null}
          color={!before(f) ? "warning" : undefined}
          focused={!before(f) && !text[f] ? true : undefined}
          disabled={busy}
          slotProps={{ htmlInput: { inputMode: "decimal", dir: "ltr" } }}
          sx={{ width: 128 }}
        />
      ))}
      {others.length > 0 && (
        <FormControlLabel
          sx={{ flexBasis: "100%", m: 0 }}
          control={<Checkbox size="small" checked={all} onChange={(e) => setAll(e.target.checked)} />}
          label={t("bulkUpload.steel.useForAll", { count: others.length })}
          slotProps={{ typography: { variant: "body2" } }}
        />
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, flexBasis: "100%" }}>
        <Button type="submit" size="small" variant="contained" disabled={busy || !valid}>
          {t("bulkUpload.steel.apply")}
        </Button>
        {line.edited ? (
          <ActionButton size="small" variant="outlined" disabled={busy} onClick={() => send([{ kind: "undone", line: line.id }])}>
            {t("bulkUpload.steel.undo")}
          </ActionButton>
        ) : (
          line.status !== "open" && (
            <ActionButton size="small" variant="outlined" disabled={busy} onClick={() => send([{ kind: "left_out", line: line.id }])}>
              {t("bulkUpload.steel.leaveOut")}
            </ActionButton>
          )
        )}
      </Box>
    </Box>
  );
};

export default SteelLineEdit;
