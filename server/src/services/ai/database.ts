/** The cost records and the stored answers in MongoDB. Both expire on their own. */

import CONFIG from "../../config";
import { database, DBCollectionsEnum } from "../../models/mongoDb";
import { keepAnswersIn } from "./answers";
import { saveAiRunsWith, type AiRunRecord } from "./run";

const DAY_S = 24 * 60 * 60;

interface StoredAnswer {
  _id: string;
  /** JSON text: an answer may have keys MongoDB does not take */
  answer: string;
  createdAt: Date;
}

export const keepAiRecords = async (): Promise<void> => {
  const runs = database.collection<AiRunRecord>(DBCollectionsEnum.aiRuns);
  const answers = database.collection<StoredAnswer>(DBCollectionsEnum.aiAnswers);
  saveAiRunsWith(async (record) => {
    await runs.insertOne(record);
  });
  keepAnswersIn({
    async get(key) {
      const found = await answers.findOne({ _id: key });
      return found ? JSON.parse(found.answer) : undefined;
    },
    async set(key, answer) {
      await answers.updateOne({ _id: key }, { $set: { answer: JSON.stringify(answer), createdAt: new Date() } }, { upsert: true });
    },
  });
  await runs.createIndex({ createdAt: 1 }, { expireAfterSeconds: CONFIG.AI.KEEP_COSTS_DAYS * DAY_S });
  await answers.createIndex({ createdAt: 1 }, { expireAfterSeconds: CONFIG.AI.KEEP_ANSWERS_DAYS * DAY_S });
};
