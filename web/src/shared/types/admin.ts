import type { PagingInfo } from "./types";

/** As server/src/services/adminService.ts sends them. */
export interface AdminPerson {
  id: string;
  name: string;
  email: string;
}

export interface AdminProject {
  id: string;
  name: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
  workspace: { id: string; name: string } | null;
  owner: AdminPerson | null;
  lines: number;
  steelT: number | null;
  concreteM3: number | null;
}

export interface AdminWorkspace {
  id: string;
  name: string;
  createdAt: string | null;
  owner: AdminPerson | null;
  members: number;
  projects: number;
}

export interface DemoLink {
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

export interface DemoRun {
  id: string;
  kind: "pdf" | "cad" | "single";
  createdAt: string;
  files: number;
  types: string[];
  sheets: number;
  ms: number;
  usd: number;
  /** null: from before this was noted */
  failed: boolean | null;
  found: { steelT: number; partial: boolean; concreteM3: number } | null;
  calls: number;
  stored: number;
  /** calls whose price is not known */
  unpriced: number;
  tokensIn: number;
  tokensOut: number;
  links: DemoLink[];
}

export interface AiCall {
  pass: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  tokensThinking: number;
  usd: number;
  /** from the price list, not from the bill */
  listed?: boolean;
  ms: number;
  stored: boolean;
  ok: boolean;
}

export interface DemoRunDetail extends DemoRun {
  limitUsd: number | null;
  refused: Record<string, number>;
  escalated: number;
  list: AiCall[];
  /** the full result can still be opened */
  kept: boolean;
  visitsThatDay: number | null;
}

export interface DemoSummary {
  days: number;
  visits: number;
  takeoffs: number;
  links: number;
  views: number;
  calls: number;
  tokens: number;
  usd: number;
  countedSince: string | null;
}

export interface AdminPage<T> {
  results: T[];
  paging: PagingInfo;
  /** the name of what the list is narrowed to */
  of?: string | null;
}
