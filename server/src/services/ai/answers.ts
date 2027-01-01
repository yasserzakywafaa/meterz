/**
 * Answers of the AI kept by what was asked: the same sheet with the same question is not paid for
 * twice, and gives the same answer. Only complete answers are kept.
 */

import crypto from "crypto";

export interface AnswerStore {
  get(key: string): Promise<unknown | undefined>;
  set(key: string, answer: unknown): Promise<void>;
}

/** Everything that decides the answer: change one and the question is a new one. */
export const answerKey = (parts: { model: string; effort?: string; system: string; content: unknown; schema: unknown }): string =>
  crypto.createHash("sha256").update(JSON.stringify([parts.model, parts.effort ?? "", parts.system, parts.schema, parts.content])).digest("hex");

/** In memory, the oldest dropped first: for tests and while there is no database. */
export const memoryAnswerStore = (max = 300): AnswerStore => {
  const kept = new Map<string, string>();
  return {
    async get(key) {
      const v = kept.get(key);
      return v === undefined ? undefined : JSON.parse(v);
    },
    async set(key, answer) {
      kept.set(key, JSON.stringify(answer));
      if (kept.size > max) kept.delete(kept.keys().next().value!);
    },
  };
};

let store: AnswerStore = memoryAnswerStore();
export const keepAnswersIn = (s: AnswerStore) => {
  store = s;
};

/** A store that is down only means that the AI is asked again. */
export const storedAnswer = async (key: string): Promise<unknown | undefined> => {
  try {
    return await store.get(key);
  } catch (e) {
    console.warn("[AI] the stored answers could not be read:", e instanceof Error ? e.message : e);
    return undefined;
  }
};
export const storeAnswer = async (key: string, answer: unknown): Promise<void> => {
  try {
    await store.set(key, answer);
  } catch (e) {
    console.warn("[AI] an answer was not stored:", e instanceof Error ? e.message : e);
  }
};
