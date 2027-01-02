/**
 * How much the demo is used, per day (UTC): visits of the page, links made, views of links. Counts only:
 * nothing about who it was. Links are deleted when their time is over; these counts stay.
 */
import { DBCollectionsEnum, database } from "../models/mongoDb";

export type DemoCount = "visits" | "links" | "views";
export type DemoDay = { _id: string } & Partial<Record<DemoCount, number>>;

export const dayOf = (date = new Date()) => date.toISOString().slice(0, 10);

let count: (what: DemoCount, day: string) => Promise<unknown> = async (what, day) =>
  database?.collection<DemoDay>(DBCollectionsEnum.demoDays).updateOne({ _id: day }, { $inc: { [what]: 1 } }, { upsert: true });
/** Tests swap the store. */
export const countDemoWith = (fn: typeof count) => {
  count = fn;
};

/** Never in the way of what it counts. */
export const countDemo = (what: DemoCount): void => void count(what, dayOf()).catch((e) => console.warn("[Demo] not counted:", e instanceof Error ? e.message : e));
