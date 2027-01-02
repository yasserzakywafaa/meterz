/**
 * The admin pages: every project, every workspace, every demo takeoff with what its AI calls cost, and the
 * links of demo visitors. Reading only. The routes are for admins (apiGuards.ts).
 */
import { demoTakeoffOf } from "./takeoffs";
import { ObjectId, type Document, type Filter } from "mongodb";
import { DBCollectionsEnum, database } from "../models/mongoDb";
import type { User } from "../models/types/user";
import type { AiCallRecord, AiRunRecord } from "./ai/run";
import { dayOf, type DemoDay } from "./demoDays";
import { DEMO_OWNER, type TakeoffShare } from "./takeoffShares";

export interface PageQuery {
  pageNumber: number;
  pageSize: number;
  /** part of a name */
  q: string;
  sort: string;
  ascending: boolean;
}
export interface Page<T> {
  results: T[];
  paging: { pageNumber: number; pageSize: number; totalCount: number; totalPagesCount: number };
}

const whole = (value: unknown, most: number, otherwise: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, most) : otherwise;
};
const text = (value: unknown, most = 100) => (typeof value === "string" ? value.trim().slice(0, most) : "");

/** A query string as a page: nothing of it reaches the database as an operator. */
export const readPage = (query: Record<string, unknown>, sorts: readonly string[]): PageQuery => ({
  pageNumber: whole(query.pageNumber, 1e6, 1),
  pageSize: whole(query.pageSize, 100, 10),
  q: text(query.q),
  sort: sorts.find((s) => s === query.sort) ?? sorts[0],
  ascending: query.order === "asc",
});
const contains = (q: string) => ({ $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" });

const col = <T extends Document>(name: DBCollectionsEnum) => database.collection<T>(name);

/** One page of a collection, with only the fields of `project`. */
const pageOf = async <T extends Document>(name: DBCollectionsEnum, match: Filter<Document>, page: PageQuery, project: Document): Promise<Page<T>> => {
  // some dates are kept as dates and some as text, which the database would sort apart
  const key = page.sort.endsWith("At") ? { $convert: { input: `$${page.sort}`, to: "date", onError: null, onNull: null } } : `$${page.sort}`;
  const [results, totalCount] = await Promise.all([
    col(name)
      .aggregate<T>([{ $match: match }, { $set: { sortKey: key } }, { $sort: { sortKey: page.ascending ? 1 : -1, _id: -1 } }, { $skip: (page.pageNumber - 1) * page.pageSize }, { $limit: page.pageSize }, { $project: project }], { collation: { locale: "en", strength: 2 } })
      .toArray(),
    col(name).countDocuments(match),
  ]);
  return { results, paging: { pageNumber: page.pageNumber, pageSize: page.pageSize, totalCount, totalPagesCount: Math.ceil(totalCount / page.pageSize) } };
};
const withRows = <T, R>({ results, paging }: Page<T>, row: (x: T) => R): Page<R> => ({ results: results.map(row), paging });

/** Ids are kept as text on projects and workspaces. */
const byId = async <T extends Document>(name: DBCollectionsEnum, ids: unknown[], projection: Document): Promise<Map<string, T>> => {
  const known = [...new Set(ids.map(String))].filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  const found = known.length ? await col(name).find({ _id: { $in: known } }, { projection }).toArray() : [];
  return new Map(found.map((x) => [String(x._id), x as unknown as T]));
};
/** How many documents each of these ids has in `field`. */
const countBy = async (name: DBCollectionsEnum, field: string, ids: string[]): Promise<Map<string, number>> => {
  const rows = ids.length ? await col(name).aggregate<{ _id: unknown; n: number }>([{ $match: { [field]: { $in: ids } } }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }]).toArray() : [];
  return new Map(rows.map((r) => [String(r._id), r.n]));
};

export interface Person {
  id: string;
  name: string;
  email: string;
}
const PERSON = { name: 1, email: 1 };
const personOf = (id: unknown, user?: Pick<User, "name" | "email">): Person | null =>
  id ? { id: String(id), name: [user?.name?.givenName, user?.name?.familyName].filter(Boolean).join(" "), email: user?.email ?? "" } : null;

// ---- projects --------------------------------------------------------------------------------------

export const PROJECT_SORTS = ["createdAt", "updatedAt", "name"] as const;
export interface AdminProject {
  id: string;
  name: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
  workspace: { id: string; name: string } | null;
  owner: Person | null;
  /** lines of the bill of quantities */
  lines: number;
  steelT: number | null;
  concreteM3: number | null;
}
interface ProjectRow {
  _id: ObjectId;
  name?: string;
  status?: string;
  createdAt?: string | Date;
  updatedAt?: string | Date;
  workspaceId?: string;
  userId?: string;
  lines: number;
  steelT?: number;
  concreteM3?: number;
}
const iso = (value: string | Date | undefined | null) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

export const listProjects = async (query: Record<string, unknown>): Promise<Page<AdminProject> & { of: string | null }> => {
  const page = readPage(query, PROJECT_SORTS);
  const workspaceId = text(query.workspaceId, 24);
  const userId = text(query.userId, 24);
  const rows = await pageOf<ProjectRow>(
    DBCollectionsEnum.projects,
    { ...(page.q ? { name: contains(page.q) } : {}), ...(workspaceId ? { workspaceId } : {}), ...(userId ? { userId } : {}) },
    page,
    {
      name: 1, status: 1, createdAt: 1, updatedAt: 1, workspaceId: 1, userId: 1,
      lines: { $size: { $cond: [{ $isArray: "$boq.items" }, "$boq.items", []] } },
      steelT: "$boq.qtoSummary.steel.weight_tonnes", concreteM3: "$boq.qtoSummary.concrete.volume_m3",
    },
  );
  const [workspaces, users] = await Promise.all([
    byId<{ name: string }>(DBCollectionsEnum.workspaces, [workspaceId, ...rows.results.map((p) => p.workspaceId)], { name: 1 }),
    byId<User>(DBCollectionsEnum.users, [userId, ...rows.results.map((p) => p.userId)], PERSON),
  ]);
  return {
    ...withRows(rows, (p) => ({
      id: String(p._id), name: p.name ?? "", status: p.status ?? "", createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt),
      workspace: p.workspaceId ? { id: String(p.workspaceId), name: workspaces.get(String(p.workspaceId))?.name ?? "" } : null,
      owner: personOf(p.userId, users.get(String(p.userId))),
      lines: p.lines, steelT: p.steelT ?? null, concreteM3: p.concreteM3 ?? null,
    })),
    of: workspaceId ? workspaces.get(workspaceId)?.name ?? "" : userId ? personOf(userId, users.get(userId))!.name : null,
  };
};

// ---- workspaces ------------------------------------------------------------------------------------

export const WORKSPACE_SORTS = ["createdAt", "name"] as const;
/** Without the code that lets people join: it is the workspace's own. */
export interface AdminWorkspace {
  id: string;
  name: string;
  createdAt: string | null;
  owner: Person | null;
  members: number;
  projects: number;
}

export const listWorkspaces = async (query: Record<string, unknown>): Promise<Page<AdminWorkspace>> => {
  const page = readPage(query, WORKSPACE_SORTS);
  const rows = await pageOf<{ _id: ObjectId; name?: string; createdAt?: Date; ownerId?: string }>(DBCollectionsEnum.workspaces, page.q ? { name: contains(page.q) } : {}, page, { name: 1, createdAt: 1, ownerId: 1 });
  const ids = rows.results.map((w) => String(w._id));
  const [members, projects, owners] = await Promise.all([
    countBy(DBCollectionsEnum.users, "workspaceId", ids),
    countBy(DBCollectionsEnum.projects, "workspaceId", ids),
    byId<User>(DBCollectionsEnum.users, rows.results.map((w) => w.ownerId), PERSON),
  ]);
  return withRows(rows, (w) => {
    const id = String(w._id);
    return { id, name: w.name ?? "", createdAt: iso(w.createdAt), owner: personOf(w.ownerId, owners.get(String(w.ownerId))), members: members.get(id) ?? 0, projects: projects.get(id) ?? 0 };
  });
};

// ---- demos -----------------------------------------------------------------------------------------

export interface DemoLink {
  /** the secret part of the link */
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  /** null: made before views were counted */
  views: number | null;
  lastViewedAt: string | null;
  runId: string | null;
  steelT: number;
  partial: boolean;
  concreteM3: number;
}
const LINK = { label: 1, createdAt: 1, expiresAt: 1, views: 1, lastViewedAt: 1, "demo.run": 1, "result.steelT": 1, "result.partial": 1, "result.concreteM3": 1 };
const linkOf = (s: TakeoffShare): DemoLink => ({
  id: s._id, label: s.label, createdAt: s.createdAt.toISOString(), expiresAt: s.expiresAt.toISOString(), views: s.views ?? null, lastViewedAt: iso(s.lastViewedAt),
  runId: s.demo?.run ?? null, steelT: s.result.steelT, partial: s.result.partial, concreteM3: s.result.concreteM3,
});
/** The database deletes a link up to a minute after its time. */
const liveLinks = (more: Document = {}) => ({ userId: DEMO_OWNER, expiresAt: { $gt: new Date() }, ...more });
const linksOfRuns = async (ids: string[]): Promise<DemoLink[]> =>
  (await col<TakeoffShare>(DBCollectionsEnum.takeoffShares).find(liveLinks({ "demo.run": { $in: ids } }), { projection: LINK }).sort({ createdAt: -1 }).toArray()).map((s) => linkOf(s as TakeoffShare));

export interface DemoRun extends Pick<AiRunRecord, "kind" | "files" | "sheets" | "ms" | "usd"> {
  id: string;
  createdAt: string;
  types: string[];
  /** null: the record is from before this was noted */
  failed: boolean | null;
  found: AiRunRecord["found"] | null;
  /** AI calls made, and how many of them were answered from the store */
  calls: number;
  stored: number;
  tokensIn: number;
  tokensOut: number;
  /** calls with tokens but without a price */
  unpriced: number;
  links: DemoLink[];
}
const priced = { $or: ["$$c.stored", { $gt: ["$$c.usd", 0] }, { $eq: [{ $add: ["$$c.tokensIn", "$$c.tokensOut"] }, 0] }] };
const RUN = {
  kind: 1, files: 1, sheets: 1, ms: 1, usd: 1, createdAt: 1, types: 1, failed: 1, found: 1, tokensIn: { $sum: "$calls.tokensIn" }, tokensOut: { $sum: "$calls.tokensOut" }, calls: { $size: "$calls" },
  stored: { $size: { $filter: { input: "$calls", as: "c", cond: "$$c.stored" } } }, unpriced: { $size: { $filter: { input: "$calls", as: "c", cond: { $not: priced } } } },
};
type RunRow = Omit<DemoRun, "id" | "createdAt" | "links"> & { _id: string; createdAt: Date };
const runOf = ({ _id, createdAt, ...r }: RunRow, links: DemoLink[]): DemoRun => ({
  ...r, id: _id, createdAt: createdAt.toISOString(), types: r.types ?? [], failed: r.failed ?? null, found: r.found ?? null, links: links.filter((l) => l.runId === _id),
});

export const RUN_SORTS = ["createdAt", "usd", "ms"] as const;
export const listDemoRuns = async (query: Record<string, unknown>): Promise<Page<DemoRun>> => {
  const rows = await pageOf<RunRow>(DBCollectionsEnum.aiRuns, { surface: "demo" }, readPage(query, RUN_SORTS), RUN);
  const links = await linksOfRuns(rows.results.map((r) => r._id));
  return withRows(rows, (r) => runOf(r, links));
};

export interface DemoRunDetail extends DemoRun {
  limitUsd: number | null;
  refused: AiRunRecord["refused"];
  escalated: number;
  list: AiCallRecord[];
  /** the full result can still be opened */
  kept: boolean;
  /** visits to the demo page on that day, by anyone; null: not counted then */
  visitsThatDay: number | null;
}
export const readDemoRun = async (id: string): Promise<DemoRunDetail | null> => {
  const [row] = await col(DBCollectionsEnum.aiRuns)
    .aggregate<RunRow & Pick<DemoRunDetail, "limitUsd" | "refused" | "list"> & { escalated: unknown[] }>([{ $match: { _id: id as unknown as ObjectId, surface: "demo" } }, { $project: { ...RUN, limitUsd: 1, refused: 1, escalated: 1, list: "$calls" } }])
    .toArray();
  if (!row) return null;
  const { limitUsd, refused, escalated, list, ...rest } = row;
  const [links, takeoff, day] = await Promise.all([linksOfRuns([id]), demoTakeoffOf(id), col<DemoDay>(DBCollectionsEnum.demoDays).findOne({ _id: dayOf(rest.createdAt) })]);
  return { ...runOf(rest, links), limitUsd, refused, escalated: escalated?.length ?? 0, list, kept: !!takeoff?.resultKey, visitsThatDay: day?.visits ?? null };
};

export const LINK_SORTS = ["createdAt", "views", "expiresAt"] as const;
export const listDemoLinks = async (query: Record<string, unknown>): Promise<Page<DemoLink>> => {
  const page = readPage(query, LINK_SORTS);
  return withRows(await pageOf<TakeoffShare>(DBCollectionsEnum.takeoffShares, liveLinks(page.q ? { label: contains(page.q) } : {}), page, LINK), linkOf);
};

export interface DemoSummary {
  days: number;
  visits: number;
  takeoffs: number;
  links: number;
  views: number;
  calls: number;
  tokens: number;
  usd: number;
  /** the first day visits, links and views were counted; null: nothing counted yet */
  countedSince: string | null;
}
export const demoSummary = async (days = 30): Promise<DemoSummary> => {
  const since = new Date(Date.now() - (days - 1) * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const counts = col<DemoDay>(DBCollectionsEnum.demoDays);
  const [[runs], [counted], [first]] = await Promise.all([
    col(DBCollectionsEnum.aiRuns)
      .aggregate<{ takeoffs: number; calls: number; tokens: number; usd: number }>([
        { $match: { surface: "demo", createdAt: { $gte: since } } },
        { $group: { _id: null, takeoffs: { $sum: 1 }, calls: { $sum: { $size: "$calls" } }, tokens: { $sum: { $add: [{ $sum: "$calls.tokensIn" }, { $sum: "$calls.tokensOut" }] } }, usd: { $sum: "$usd" } } },
        { $project: { _id: 0 } },
      ])
      .toArray(),
    counts.aggregate<Pick<DemoSummary, "visits" | "links" | "views">>([{ $match: { _id: { $gte: dayOf(since) } } }, { $group: { _id: null, visits: { $sum: "$visits" }, links: { $sum: "$links" }, views: { $sum: "$views" } } }, { $project: { _id: 0 } }]).toArray(),
    counts.find().sort({ _id: 1 }).limit(1).toArray(),
  ]);
  return {
    days, takeoffs: runs?.takeoffs ?? 0, calls: runs?.calls ?? 0, tokens: runs?.tokens ?? 0, usd: runs?.usd ?? 0,
    visits: counted?.visits ?? 0, links: counted?.links ?? 0, views: counted?.views ?? 0, countedSince: first?._id ?? null,
  };
};
