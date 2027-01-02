import i18n from "i18next";
import { useRef } from "react";
import axios from "src/application/shared/axiosConfig";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { type AggregatedBoqResult, DisciplineTrade, FileUploadStatus, type StagedFile } from "src/shared/types/bulkUpload";
import type { PdfTakeoffBlock, PdfTakeoffDraft, PdfTakeoffOptions, PdfTakeoffResponse, QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Correction, CorrectionInput } from "src/shared/types/steel";
import { trackEvent } from "src/shared/utils/ga4";
import { acceptFiles, byKind, isZip, kindOf } from "../uploadRules";
import type { FoundTakeoff, TakeoffConnection } from "./connection";
import { saveFile } from "src/shared/utils/saveFile";
import { missingOf } from "../resultFacts";
import { jobProgress, kindOfJob, resumeProgress, startProgress, type TakeoffKind, uploadProgress } from "./progress";
import type { TakeoffResult } from "./state";
import type { BulkUploadStore } from "./store";
import { errorText, refusalText, takeoffError } from "./takeoffError";

export interface BulkUploadManager {
  handleFilesSelected: (files: FileList | File[]) => void;
  /** Get the quantities of the staged files. PDF drawings and DWG files or models run side by side, each with a result of its own. */
  start: () => Promise<void>;
  /** On opening the page: start with files brought along, else show the takeoffs that are kept and follow those that run. */
  open: () => Promise<void>;
  /** Shows the other takeoff of this kind that is kept (see `other` in the state). */
  openOther: () => Promise<void>;
  /** One of the uploaded files of the takeoff on the screen; 1 is the first. */
  downloadOriginal: (place: number) => Promise<void>;
  /** The page is left: stop asking how far the takeoff is. It goes on, on the server. */
  stopFollowing: () => void;
  /** Clear everything for a new upload. */
  startOver: () => void;
  /** Record corrections and calculate again with them. True when it worked; otherwise nothing has changed. */
  correct: (changes: CorrectionInput[]) => Promise<boolean>;
  /** Calculate again when the steel rules are not the ones of this result any more (e.g. one was confirmed). */
  followSteelRules: () => Promise<void>;
  /** The bill of quantities as a PDF, or all quantities as one Excel file, the steel with live formulas. Throws when it failed (a toast says so). */
  download: (file: "pdf" | "excel") => Promise<void>;
  /** Puts a finished result on the page, from wherever it was kept. */
  showResult: (data: AggregatedBoqResult | PdfTakeoffResponse) => void;
  /** Show a sample: its takeoff was made in advance, so nothing is started. */
  openSample: (id: string) => Promise<void>;
  /** Save a result (the one shown, with its prices) to the project. False when it failed (a toast says why). */
  save: (result: AggregatedBoqResult) => Promise<boolean>;
  formatFileSize: (bytes: number) => string;
}

const MULTIPART = { headers: { "Content-Type": "multipart/form-data" } };
const POLL_MS = 3000;
const PROBLEMS_SHOWN = 3;

const stagedFrom = (file: File, status = FileUploadStatus.PENDING): StagedFile => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
  file,
  name: file.name,
  size: file.size,
  status,
});
const idsOf = (files: StagedFile[]) => files.map((f) => f.id);
const say = (content: string, type: ToastTypes) => Notify({ content, type });

const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return "0 B";
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${sizes[i]}`;
};

export const useBulkUploadManager = (store: BulkUploadStore, connection: TakeoffConnection): BulkUploadManager => {
  const { endpoints: api, limits, project } = connection;
  /** Goes up with every start and every clearing: an answer to an earlier one is not wanted any more. */
  const run = useRef(0);
  /** Goes up when the page is left: nothing is followed any more. */
  const pollToken = useRef(0);

  const handleFilesSelected = (files: FileList | File[]) => {
    const { added, problems } = acceptFiles(store.state.stagedFiles, Array.from(files), limits);
    if (added.length) store.addFiles(added.map((f) => stagedFrom(f)));
    if (!problems.length) return;
    const more = problems.length - PROBLEMS_SHOWN;
    say(
      [...problems.slice(0, PROBLEMS_SHOWN).map((p) => errorText(p.code, p.params)), ...(more > 0 ? [errorText("more", { count: more })] : [])].join("\n"),
      added.length ? ToastTypes.Warning : ToastTypes.Error,
    );
  };

  // ── What goes with every request ───────────────────────────────────────

  const withTender = (body: FormData) => {
    const { referenceId, submissionDeadline, discipline = DisciplineTrade.ALL } = project?.tenderInfo ?? {};
    if (referenceId) body.append("tenderReferenceId", referenceId);
    if (submissionDeadline) body.append("submissionDeadline", submissionDeadline);
    body.append("discipline", discipline);
    return body;
  };

  /** Steel uplift of the project: percent in the settings, a share here. */
  const uplift = (): PdfTakeoffOptions => {
    const set = Object.entries(project?.steelUpliftFactors ?? {}).filter(([, v]) => v != null);
    return set.length ? { upliftMap: Object.fromEntries(set.map(([k, v]) => [k, (v as number) / 100])) } : {};
  };

  // ── One takeoff, of PDF drawings or of DWG files and models ────────────

  const showUpload = (kind: TakeoffKind, files: StagedFile[]) => (e: { loaded: number; total?: number }) => {
    const sent = e.total ? e.loaded / e.total : 0;
    if (sent >= 1) store.setFileStatus(idsOf(files), FileUploadStatus.PARSING);
    store.setProgress(kind, (p) => uploadProgress(p, sent));
  };

  const finish = (kind: TakeoffKind, result: TakeoffResult) => {
    store.setResult(kind, result);
    store.setProgress(kind, null);
    const { fileResults, mergedBoq } = result.aggregatedResult;
    const done = fileResults.filter((f) => f.qtoResult.success).length;
    trackEvent("qto_upload", { source: "bulk_upload", files_total: fileResults.length, files_success: done, files_failed: fileResults.length - done, boq_items: mergedBoq?.items?.length ?? 0 });
  };

  const fail = (kind: TakeoffKind, files: StagedFile[], why: string) => {
    store.setFileStatus(idsOf(files), FileUploadStatus.ERROR, why);
    store.setFailed(kind, why);
    store.setProgress(kind, null);
    say(why, ToastTypes.Error);
  };

  const begin = (kind: TakeoffKind, files: StagedFile[]) => {
    store.setFileStatus(idsOf(files), FileUploadStatus.UPLOADING);
    store.setProgress(kind, startProgress(kind, Date.now()));
  };

  /** `first` is the first result of the takeoff: only it has the pictures, what the AI linked, what it did not read and where its answers came from. */
  const pdfResult = ({ pdfTakeoff, drawings, ...aggregated }: PdfTakeoffResponse, first?: Pick<PdfTakeoffResponse, "steel" | "drawings" | "limited" | "aiAnswers" | "runId" | "sample">): TakeoffResult => ({
    aggregatedResult: {
      ...aggregated,
      ...(aggregated.steel && first ? { steel: { ...aggregated.steel, ai: first.steel?.ai ?? null } } : {}),
      ...(first?.limited ? { limited: first.limited } : {}),
      ...(first?.aiAnswers ? { aiAnswers: first.aiAnswers } : {}),
      ...(first?.runId ? { runId: first.runId } : {}),
      ...(first?.sample ? { sample: first.sample } : {}),
    },
    pdfTakeoff: pdfTakeoff ? { ...pdfTakeoff, files: (pdfTakeoff.files || []).map((f) => ({ ...f, draft: withoutPictures(f.draft) })) } : null,
    drawings: first?.drawings ?? drawings ?? [],
  });

  const cadBody = (files: StagedFile[]): { url: string; body: FormData } => {
    const body = withTender(new FormData());
    body.append("background", "1");
    const zip = files.find((f) => isZip(f.name));
    if (zip) body.append("zipFile", zip.file);
    else {
      files.forEach((f) => body.append("dwgFiles", f.file));
      body.append("overrides", JSON.stringify({ ...uplift(), enableTextMining: true }));
    }
    return { url: zip ? api.PROCESS_ZIP : api.BULK_UPLOAD, body };
  };
  const pdfBody = (files: StagedFile[]): { url: string; body: FormData } => {
    const body = withTender(new FormData());
    files.forEach((f) => body.append("pdfFiles", f.file));
    body.append("options", JSON.stringify(uplift()));
    return { url: api.PDF_TAKEOFF, body };
  };

  /** A takeoff is a job on the server: it takes minutes, and goes on when the page is closed. */
  const runTakeoff = async (kind: TakeoffKind, files: StagedFile[]): Promise<void> => {
    const mine = run.current;
    begin(kind, files);
    const { url, body } = (kind === "pdf" ? pdfBody : cadBody)(files);
    if (project) body.append("projectId", project.id);
    try {
      const { data } = await axios.post<{ job: QtoJobView }>(url, body, { ...MULTIPART, onUploadProgress: showUpload(kind, files) });
      if (mine !== run.current) return;
      connection.rememberJob?.(kind, data.job.jobId);
      store.setFileStatus(idsOf(files), FileUploadStatus.PARSING);
      store.setProgress(kind, (p) => jobProgress(p, data.job));
      await poll(data.job, files);
    } catch (error) {
      if (mine !== run.current) return;
      // one is already running for this account: follow that one, if it belongs here
      const running = axios.isAxiosError(error) && error.response?.status === 409 ? (error.response.data?.job as QtoJobView | undefined) : undefined;
      if (running && (running.projectId ?? null) === (project?.id ?? null)) {
        say(takeoffError(error, "takeoffRunning"), ToastTypes.Info);
        return follow(running, files);
      }
      console.error("Takeoff error:", error);
      fail(kind, files, running ? errorText("takeoffElsewhere") : takeoffError(error, `${kind}Failed`));
    }
  };

  /** The result of a finished takeoff. Null when nothing could be read from its PDF drawings. */
  const resultOf = async (job: QtoJobView): Promise<TakeoffResult | null> => {
    const { data } = await axios.get<PdfTakeoffResponse>(api.JOB_RESULT(job.jobId));
    if (kindOfJob(job) === "cad") return { ...pdfResult(data), job };
    if (!data.fileResults.some((f) => f.qtoResult.success)) return null;
    // opened again after a reload: what was corrected since is applied again
    const again = job.corrections?.length ? await recalculate(data.pdfTakeoff, job.corrections, [], job.jobId) : null;
    return { ...(again ? pdfResult(again, data) : pdfResult(data)), job };
  };

  const poll = async (started: QtoJobView, files: StagedFile[]): Promise<void> => {
    const kind = kindOfJob(started);
    const token = pollToken.current;
    /** `forget`: the job is over. Otherwise a reload finds it again. */
    const give = (why: string, forget: boolean) => {
      if (forget) connection.rememberJob?.(kind, null);
      fail(kind, files, why);
    };
    let job = started;
    let networkErrors = 0;
    while (job.status !== "done") {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (token !== pollToken.current) return;
      try {
        job = (await axios.get<{ job: QtoJobView }>(api.JOB(started.jobId))).data.job;
        networkErrors = 0;
      } catch (error) {
        if (token !== pollToken.current) return;
        if (axios.isAxiosError(error) && error.response?.status === 404) return give(errorText("jobGone"), true);
        if (++networkErrors >= 5) return give(errorText("lostContact"), false);
        continue; // try again on the next tick
      }
      if (token !== pollToken.current) return;
      if (job.status === "failed") {
        console.error("Takeoff failed:", job.error);
        return give(refusalText(job, "jobFailed"), true);
      }
      store.setProgress(kind, (p) => jobProgress(p, job));
    }
    try {
      const result = await resultOf(job);
      if (token !== pollToken.current) return;
      if (result) finish(kind, result);
      else give(errorText("pdfUnreadable"), true);
    } catch (error) {
      // kept: a reload tries again, and nothing that was corrected is lost
      if (token === pollToken.current) give(takeoffError(error, "resultFailed"), false);
    }
  };

  /** Files of a takeoff that was not started on this page. */
  const filesOf = (job: QtoJobView) => job.fileNames.map((name) => stagedFrom(new File([], name), FileUploadStatus.PARSING));

  /** Follow a takeoff that runs already: after a reload, or when the account started it elsewhere. `instead` of the files of this page. */
  const follow = async (job: QtoJobView, instead: StagedFile[] = []): Promise<void> => {
    const kind = kindOfJob(job);
    const same = instead.length > 0 && job.fileNames.every((n) => instead.some((f) => f.name === n));
    const files = same ? instead : filesOf(job);
    if (!same) store.setStagedFiles((staged) => [...staged.filter((f) => kindOf(f.name) !== kind), ...files]);
    store.setProgress(kind, resumeProgress(job, Date.now()));
    await poll(job, files);
  };

  // ── Start, go on, clear ────────────────────────────────────────────────

  const startWith = async (files: StagedFile[]): Promise<void> => {
    run.current++;
    store.clearResults();
    await Promise.all(byKind(files).map((g) => runTakeoff(g.kind, g.files)));
  };

  const start = async (): Promise<void> => {
    const files = store.state.stagedFiles;
    if (!files.length) return;
    if (!connection.startElsewhere) return startWith(files);
    store.setIsProcessing(true);
    try {
      await connection.startElsewhere(files.map((f) => f.file));
    } catch (error) {
      say(takeoffError(error, "projectFailed"), ToastTypes.Error);
    } finally {
      store.setIsProcessing(false);
    }
  };

  const open = async (): Promise<void> => {
    const brought = connection.incoming?.();
    if (brought?.length) {
      const files = brought.map((f) => stagedFrom(f));
      store.setStagedFiles(files);
      return startWith(files);
    }
    const token = pollToken.current;
    const left = () => token !== pollToken.current;
    store.setOpening(true);
    let running: QtoJobView[] = [];
    try {
      const found = await connection.findJobs();
      if (left()) return;
      running = found.map((f) => f.job).filter((job) => job.status !== "done");
      // one after the other: what was saved, else the newest, is the one on the screen
      const rank = ({ job }: FoundTakeoff) => (job.saved ? "1" : "0") + job.createdAt;
      for (const { job, saved } of found.filter((f) => f.job.status === "done").sort((a, b) => rank(b).localeCompare(rank(a)))) {
        const result = await resultOf(job);
        if (left()) return;
        if (!result) continue;
        store.setResult(kindOfJob(job), result);
        if (saved) store.setOther(kindOfJob(job), { job: saved, newer: false });
      }
    } catch (error) {
      console.error("Opening the takeoff:", error);
      if (!left()) say(errorText("findJobFailed"), ToastTypes.Error);
    } finally {
      if (!left()) store.setOpening(false);
    }
    await Promise.all(running.map((job) => follow(job)));
  };

  const openOther = async (): Promise<void> => {
    const { shown, other, results } = store.state;
    const wanted = shown && other[shown];
    const now = shown && results[shown]?.job;
    if (!wanted || !now) return;
    const mine = run.current;
    store.setIsProcessing(true);
    try {
      // asked again: it may have been corrected since
      const { job } = (await axios.get<{ job: QtoJobView }>(api.JOB(wanted.job.jobId))).data;
      const result = await resultOf(job);
      if (mine !== run.current || !result) return;
      store.setResult(shown, result);
      store.setOther(shown, { job: now, newer: !wanted.newer });
    } catch (error) {
      console.error("Opening the other takeoff:", error);
      say(takeoffError(error, "resultFailed"), ToastTypes.Error);
    } finally {
      store.setIsProcessing(false);
    }
  };

  const downloadOriginal = async (place: number): Promise<void> => {
    const { shown, results } = store.state;
    const job = shown && results[shown]?.job;
    const file = job?.files?.[place - 1];
    if (!file) return;
    try {
      saveFile((await axios.get<Blob>(api.JOB_FILE(job.jobId, place), { responseType: "blob" })).data, file.name);
    } catch (error) {
      console.error("Original file:", error);
      say(errorText("originalGone"), ToastTypes.Error);
    }
  };

  const showResult = (data: AggregatedBoqResult | PdfTakeoffResponse) => store.setResult("pdfTakeoff" in data && data.pdfTakeoff ? "pdf" : "cad", pdfResult(data as PdfTakeoffResponse));

  const openSample = async (id: string): Promise<void> => {
    const mine = ++run.current;
    store.setIsProcessing(true);
    try {
      const data = await connection.samples!.open(id);
      if (mine !== run.current) return;
      trackEvent("demo_sample", { sample: id });
      showResult(data);
    } catch (error) {
      console.error("Sample:", error);
      if (mine === run.current) say(takeoffError(error, "sampleGone"), ToastTypes.Error);
    } finally {
      store.setIsProcessing(false);
    }
  };

  const stopFollowing = () => {
    pollToken.current++;
  };

  const startOver = () => {
    run.current++;
    stopFollowing();
    for (const kind of ["pdf", "cad"] as const) connection.rememberJob?.(kind, null);
    store.reset();
  };

  // ── With a result on the screen ────────────────────────────────────────

  const draftsBody = (block: PdfTakeoffBlock, corrections: Correction[] = []): FormData => {
    const body = withTender(new FormData());
    body.append("drafts", JSON.stringify(block.files.map((f) => withoutPictures(f.draft))));
    body.append("corrections", JSON.stringify(corrections));
    body.append("options", JSON.stringify(uplift()));
    return body;
  };

  const download = async (file: "pdf" | "excel"): Promise<void> => {
    const { pdfTakeoff, aggregatedResult } = store.state;
    if (!aggregatedResult) return;
    // PDF drawings are calculated again from the drafts, so that the steel keeps its formulas
    const body = pdfTakeoff ? draftsBody(pdfTakeoff, aggregatedResult.corrections) : withTender(new FormData());
    if (!pdfTakeoff) {
      body.append("items", JSON.stringify(aggregatedResult.mergedBoq.items));
      body.append("files", JSON.stringify([...new Set(aggregatedResult.fileResults.map((f) => f.fileName))]));
    }
    body.append("missing", JSON.stringify(missingOf(aggregatedResult, pdfTakeoff)));
    if (project?.name) body.append("projectName", project.name);
    body.append("country", store.state.country);
    try {
      const { data } = await axios.post<Blob>(file === "pdf" ? api.BOQ_PDF : api.WORKBOOK, body, { ...MULTIPART, responseType: "blob" });
      saveFile(data, file === "pdf" ? "meterz-quantities.pdf" : "meterz-quantities.xlsx");
    } catch (error) {
      console.error("Download error:", error);
      say(i18n.t("dashboard:bulkUpload.quantities.fileFailed"), ToastTypes.Error);
      throw error;
    }
  };

  /** The quantities from the drafts, the corrections so far and new ones (no AI call). */
  const recalculate = async (block: PdfTakeoffBlock, corrections?: Correction[], changes: CorrectionInput[] = [], jobId?: string): Promise<PdfTakeoffResponse> => {
    const body = draftsBody(block, corrections);
    body.append("changes", JSON.stringify(changes));
    // the server keeps the corrections with the takeoff
    if (jobId) body.append("jobId", jobId);
    return (await axios.post<PdfTakeoffResponse>(api.PDF_TAKEOFF_RECOMPUTE, body, MULTIPART)).data;
  };

  const correct = async (changes: CorrectionInput[]): Promise<boolean> => {
    const { pdfTakeoff, aggregatedResult, drawings, results } = store.state;
    if (!pdfTakeoff) return false;
    const job = results.pdf?.job;
    const mine = run.current;
    store.setIsProcessing(true);
    try {
      const data = await recalculate(pdfTakeoff, aggregatedResult?.corrections, changes, job?.jobId);
      if (mine === run.current) store.setResult("pdf", { ...pdfResult(data, { steel: aggregatedResult?.steel ?? null, drawings, limited: aggregatedResult?.limited, aiAnswers: aggregatedResult?.aiAnswers, runId: aggregatedResult?.runId, sample: aggregatedResult?.sample }), job });
      return true;
    } catch (error) {
      console.error("PDF takeoff recompute error:", error);
      say(takeoffError(error, "recalculateFailed"), ToastTypes.Error);
      return false;
    } finally {
      store.setIsProcessing(false);
    }
  };

  const followSteelRules = async (): Promise<void> => {
    const version = store.state.aggregatedResult?.steel?.rulesVersion;
    if (!version || store.state.isProcessing) return;
    try {
      const { data } = await axios.get<{ version: string }>(api.STEEL_RULES_VERSION);
      if (data.version === version) return;
    } catch {
      return; // asked again when the page is next looked at
    }
    if (await correct([])) say(i18n.t("dashboard:bulkUpload.steel.rulesChanged"), ToastTypes.Info);
  };

  const save = async (result: AggregatedBoqResult): Promise<boolean> => {
    const { shown, results } = store.state;
    if (!connection.save) return false;
    const saved = await connection.save(result, (shown && results[shown]?.job?.jobId) ?? undefined);
    if (saved && shown) store.setOther(shown, null);
    return saved;
  };

  return { handleFilesSelected, start, open, openOther, downloadOriginal, openSample, showResult, stopFollowing, startOver, correct, followSteelRules, download, save, formatFileSize };
};

/** The preview images are not sent back with every calculation. */
const withoutPictures = (draft: PdfTakeoffDraft): PdfTakeoffDraft => ({ ...draft, pages: draft.pages.map(({ previewImage, ...rest }) => rest) });
