/** The cost records and the stored answers in MongoDB. Both expire on their own. */

import CONFIG from "../../config";
import { database, DBCollectionsEnum } from "../../models/mongoDb";
import { keepAnswersIn } from "./answers";
import { readDemoCostWith, saveAiRunsWith, type AiRunRecord } from "./run";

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
  readDemoCostWith(async () => {
    const since = new Date(Date.now() - DAY_S * 1000);
    const [sum] = await runs.aggregate<{ usd: number }>([{ $match: { createdAt: { $gte: since }, surface: "demo" } }, { $group: { _id: null, usd: { $sum: "$usd" } } }]).toArray();
    return sum?.usd ?? 0;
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
  await runs.createIndex({ surface: 1, createdAt: -1 });
  await answers.createIndex({ createdAt: 1 }, { expireAfterSeconds: CONFIG.AI.KEEP_ANSWERS_DAYS * DAY_S });
};
