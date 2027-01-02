/** How far a takeoff is, PDF drawings and DWG files or models each for themselves. Pure functions, no React. */

import type { QtoJobView, SteelPreview } from "src/shared/types/pdfTakeoff";

/** PDF drawings are read in these stages; drawings and models only know "sent" and "being measured". */
export const STAGES = {
  pdf: ["upload", "extract", "sheets", "links", "views", "review", "compute"],
  cad: ["upload", "measure"],
} as const;
export type TakeoffKind = keyof typeof STAGES;
export type TakeoffStage = (typeof STAGES)[TakeoffKind][number];

export interface TakeoffProgress {
  kind: TakeoffKind;
  stage: TakeoffStage;
  /** 0-99; null when the server cannot say how far it is */
  percent: number | null;
  /** sheets done in this stage, and how many there are */
  step?: { done: number; total: number };
  /** the steel, once it is known: it is ready before the concrete */
  steel?: SteelPreview;
  /** when it started, on this computer's clock */
  startedAt: number;
}

/** Part of the bar used by sending the files. */
const UPLOAD_SHARE = 5;

export const startProgress = (kind: TakeoffKind, now: number): TakeoffProgress => ({ kind, stage: "upload", percent: 0, startedAt: now });

/** `sent` from 0 to 1. Once everything is sent, the server is at work. */
export const uploadProgress = (p: TakeoffProgress, sent: number): TakeoffProgress => {
  if (p.stage !== "upload") return p;
  if (p.kind === "cad") return sent >= 1 ? { ...p, stage: "measure", percent: null } : { ...p, percent: Math.round(100 * sent) };
  return { ...p, percent: Math.round(UPLOAD_SHARE * sent) };
};

/** What the server reports about a takeoff. The bar and the stages only move forward. */
export const jobProgress = (p: TakeoffProgress, job: Pick<QtoJobView, "progress">): TakeoffProgress => {
  // nobody knows how long a drawing or a model takes to measure
  if (p.kind === "cad") return { ...p, stage: "measure", percent: null };
  const order: readonly string[] = STAGES.pdf;
  const { stage: reported, percent, step, steel = p.steel } = job.progress;
  const stage = reported === "queued" ? "extract" : reported === "done" ? "compute" : order.includes(reported) ? (reported as TakeoffStage) : p.stage;
  const next = order.indexOf(stage) >= order.indexOf(p.stage) ? stage : p.stage;
  return {
    ...p,
    stage: next,
    percent: Math.max(p.percent ?? 0, Math.min(99, Math.round(UPLOAD_SHARE + ((100 - UPLOAD_SHARE) * percent) / 100))),
    step: next === reported && step && step.total > 0 ? step : undefined,
    steel,
  };
};

export const kindOfJob = (job: Pick<QtoJobView, "kind">): TakeoffKind => (job.kind === "cad-takeoff" ? "cad" : "pdf");

/** Followed again after a reload: it started when the job did, never in the future (clocks differ). */
export const resumeProgress = (job: Pick<QtoJobView, "kind" | "createdAt" | "progress">, now: number): TakeoffProgress =>
  jobProgress({ ...startProgress(kindOfJob(job), Math.min(now, Date.parse(job.createdAt) || now)), stage: "extract" }, job);

export const elapsed = (startedAt: number, now: number): { minutes: number; seconds: number } => {
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  return { minutes: Math.floor(s / 60), seconds: s % 60 };
};
