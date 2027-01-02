import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

import { useDateTimeFormat } from "src/shared/hooks/useDateTimeFormat";
import type { ShareAnswer } from "src/shared/types/share";

export const verdictColor = { agree: "success", change: "warning", comment: "textSecondary" } as const;

/** What readers of the link said, the oldest first. Their names are as they wrote them. */
const Answers = ({ answers }: { answers: ShareAnswer[] }) => {
  const { t } = useTranslation("dashboard");
  const when = useDateTimeFormat();
  if (!answers.length) return null;
  return (
    <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, mt: 2 }}>
      {answers.map((a, i) => (
        <Box component="li" key={i} sx={{ py: 1, borderTop: 1, borderColor: "divider" }} data-answer={a.verdict}>
          <Typography variant="body2" color="textSecondary">
            <Typography component="span" variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
              <bdi>{a.name}</bdi>
            </Typography>
            {a.verdict !== "comment" && (
              <>
                {": "}
                <Typography component="span" variant="body2" color={verdictColor[a.verdict]} sx={{ fontWeight: 600 }}>
                  {t(`share.verdict.${a.verdict}`)}
                </Typography>
              </>
            )}{" "}
            <span>{when(a.at)}</span>
          </Typography>
          {a.text && (
            <Typography dir="auto" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", textAlign: "start" }}>
              {a.text}
            </Typography>
          )}
        </Box>
      ))}
    </Box>
  );
};

export default Answers;
