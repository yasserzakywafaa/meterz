import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import axios from "src/application/shared/axiosConfig";
import END_POINTS from "src/application/shared/endpoints";
import type { ShareAnswer, ShareVerdict, ShareView } from "src/shared/types/share";

export type SendAnswer = (answer: { rule: string | null; verdict: ShareVerdict; text: string; name: string }) => Promise<void>;

/** The takeoff behind a link, in the reader's language. `gone`: stopped, over, or never there. */
export const useShare = (id: string) => {
  const { i18n } = useTranslation();
  const lang = i18n.language.slice(0, 2);
  const [view, setView] = useState<ShareView | null>(null);
  const [problem, setProblem] = useState<"gone" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setProblem(null);
    axios
      .get<ShareView>(END_POINTS.SHARE.READ(id), { params: { lang } })
      .then(({ data }) => current && setView(data))
      .catch((error) => current && setProblem(axios.isAxiosError(error) && error.response?.status === 404 ? "gone" : "failed"));
    return () => {
      current = false;
    };
  }, [id, lang, attempt]);

  const send: SendAnswer = async (answer) => {
    const { data } = await axios.post<{ answers: ShareAnswer[] }>(END_POINTS.SHARE.ANSWERS(id), answer);
    setView((v) => v && { ...v, answers: data.answers });
  };

  return { view, problem, retry: useCallback(() => setAttempt((n) => n + 1), []), send };
};
