import { Agenda } from "agenda";
import { MongoBackend } from "@agendajs/mongo-backend";
import { MongoClient } from "mongodb";
import { getDatabaseName, getMongoDbUri } from "../../models/mongoDb";
import testScheduleJob from "./jobs/testSchedule";
import CONFIG from "../../config";
import { cleanStorage } from "../storageCleanup";
import { marketPrices } from "../marketPrices/MarketPriceService";

// import cron from "node-cron";

// CRON EXPRESSIONS VISUALIZATION
// * * * * * *
// ┬ ┬ ┬ ┬ ┬ ┬
// │ │ │ │ │ │
// │ │ │ │ │ └─ Day of Week (0 - 7) (Sunday=0 or 7)
// │ │ │ │ └─ Month (1 - 12)
// │ │ │ └─ Day of Month (1 - 31)
// │ │ └─ Hour (0 - 23)
// │ └─ Minute (0 - 59)
// └─ Second (0 - 59) (Optional)

export enum AgendaJobsEnum {
  Test = "test",
  MarketPrices = "market-prices-daily",
  StorageCleanup = "storage-cleanup-daily",
}

let agenda: Agenda | undefined;

const agendaInit = async (): Promise<void> => {
  if (!agenda) {
    try {
      // A connection of our own: Agenda would close one it opened itself when it stops, and a
      // failed one would crash the server instead of landing in the catch below.
      const client = await MongoClient.connect(getMongoDbUri());
      // By name: the connection string has none, and the driver would then use "test", which
      // development and production on the same cluster would share.
      const backend = new MongoBackend({ mongo: client.db(getDatabaseName()), collection: "agenda_jobs" });
      await backend.connect();
      agenda = new Agenda({
        backend,
        processEvery: "10 seconds",
      });
      agenda.on("error", (error) => console.error("❌  Agenda error:", error));

      agenda.define(AgendaJobsEnum.Test, testScheduleJob);

      // Twelve countries, two at a time, a minute or two each: longer than the default 10 min lock
      agenda.define(AgendaJobsEnum.MarketPrices, async () => {
        const results = await marketPrices().refreshAll();
        console.log("💹 Market prices:", results.map((r) => `${r.country} ${r.status} ${r.quotes}`).join(", "));
        const failed = results.filter((r) => r.status === "failed");
        if (failed.length) {
          const reasons = [...new Set(failed.map((r) => r.error))].join(" | ");
          console.error(
            `❌ Market prices: ${failed.length} of ${results.length} countries failed (${failed.map((r) => r.country).join(", ")}), next try in 4 h. ${reasons}`,
          );
        }
      }, { lockLifetime: 60 * 60_000 });

      agenda.define(AgendaJobsEnum.StorageCleanup, async () => void (await cleanStorage()), { lockLifetime: 60 * 60_000 });

      await agenda.start();
      await agenda.every("17 2 * * *", AgendaJobsEnum.StorageCleanup, {}, { timezone: "UTC" });

      if (CONFIG.MARKET_PRICES_DAILY && CONFIG.OPENROUTER_API_KEY) {
        // From 03:00 UTC every 4 h (one stored job, whatever the number of server instances). A country
        // is fetched once a day; the later runs only fetch those that failed or were cut off.
        await agenda.every("0 3,7,11,15,19,23 * * *", AgendaJobsEnum.MarketPrices, {}, { timezone: "UTC" });
      }
      console.log("✅  Agenda has been initialized!");
    } catch (error) {
      console.error("❌  Error initializing Agenda:", error);
    }
  } else {
    console.log("✅  Agenda has already been initialized!", { agenda });
  }
};

const testScheduleHandler = async (data?: any): Promise<void> => {
  if (!agenda) {
    throw new Error("❌ Agenda is not initialized. Call agendaInit() first.");
  }
  await agenda.every("2 minutes", AgendaJobsEnum.Test, data, {});
};

const cancelJob = async (jobId: string): Promise<void> => {
  try {
    if (!agenda) {
      throw new Error("❌ Agenda is not initialized. Call agendaInit() first.");
    }
    await agenda.cancel({ id: jobId });
    console.log(`Job with ID ${jobId} canceled.`);
  } catch (error) {
    console.error("Error canceling job:", error);
  }
};

const cancelJobs = async (jobIds: string[]): Promise<void> => {
  try {
    if (!agenda) {
      throw new Error("❌ Agenda is not initialized. Call agendaInit() first.");
    }
    for (const jobId of jobIds) {
      await agenda.cancel({ id: jobId });
    }
    console.log(`🗑️  Canceled ${jobIds.length} jobs.`);
  } catch (error) {
    console.error("Error canceling jobs:", error);
  }
};

const stopAgenda = async (): Promise<void> => {
  if (!agenda) {
    throw new Error("❌ Agenda is not initialized. Call agendaInit() first.");
  }
  try {
    await agenda.stop();
    console.log("Agenda stopped manually.");
  } catch (error) {
    console.error("Error stopping Agenda:", error);
  }
};

export {
  agenda,
  agendaInit,
  cancelJob,
  cancelJobs,
  stopAgenda,
  testScheduleHandler,
};
