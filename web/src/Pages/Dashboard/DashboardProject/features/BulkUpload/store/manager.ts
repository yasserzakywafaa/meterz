import i18n from "i18next";
import { useRef } from "react";
import axios from "src/application/shared/axiosConfig";
import { Notify, ToastTypes } from "src/components/shared/Notification/Notification";
import { type AggregatedBoqResult, DisciplineTrade, FileUploadStatus, type StagedFile } from "src/shared/types/bulkUpload";
import type { PdfTakeoffBlock, PdfTakeoffDraft, PdfTakeoffOptions, PdfTakeoffResponse, QtoJobView } from "src/shared/types/pdfTakeoff";
import type { Correction, CorrectionInput } from "src/shared/types/steel";
import { trackEvent } from "src/shared/utils/ga4";
import { acceptFiles, byKind, isZip, kindOf } from "../uploadRules";
import type { TakeoffConnection } from "./connection";
import { saveFile } from "src/shared/utils/saveFile";
import { missingOf } from "../resultFacts";
import { jobProgress, resumeProgress, startProgress, type TakeoffKind, uploadProgress } from "./progress";
import type { TakeoffResult } from "./state";
import type { BulkUploadStore } from "./store";
import { errorText, takeoffError } from "./takeoffError";

export interface BulkUploadManager {
  handleFilesSelected: (files: FileList | File[]) => void;
  /** Get the quantities of the staged files. PDF drawings and DWG files or models run side by side, each with a result of its own. */
  start: () => Promise<void>;
  /** On opening the page: start with files brought along, else go on with the PDF takeoff that is running or just finished. */
  open: () => Promise<void>;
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
  const pollToken = useRef(0);
  /** The PDF takeoff on the screen, so that the server can keep its corrections with it. */
  const shownJob = useRef<string | null>(null);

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

  /** DWG files, models and rebar schedules, or a ZIP of them: one request that answers when it is done. */
  const runCad = async (files: StagedFile[]): Promise<void> => {
    const mine = run.current;
    begin("cad", files);
    const body = withTender(new FormData());
    const zip = files.find((f) => isZip(f.name));
    if (zip) body.append("zipFile", zip.file);
    else {
      files.forEach((f) => body.append("dwgFiles", f.file));
      body.append("overrides", JSON.stringify({ ...uplift(), enableTextMining: true }));
    }
    try {
      const { data } = await axios.post<AggregatedBoqResult>(zip ? api.PROCESS_ZIP : api.BULK_UPLOAD, body, { ...MULTIPART, onUploadProgress: showUpload("cad", files) });
      if (mine === run.current) {
        const { drawings = [], ...aggregatedResult } = data;
        finish("cad", { aggregatedResult, pdfTakeoff: null, drawings });
      }
    } catch (error) {
      console.error("CAD takeoff error:", error);
      if (mine === run.current) fail("cad", files, takeoffError(error, "cadFailed"));
    }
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

  /** PDF drawings are a job on the server: a set takes minutes, longer than the hosting proxy keeps a request open. */
  const runPdf = async (files: StagedFile[]): Promise<void> => {
    const mine = run.current;
    begin("pdf", files);
    const body = withTender(new FormData());
    files.forEach((f) => body.append("pdfFiles", f.file));
    body.append("options", JSON.stringify(uplift()));
    if (project) body.append("projectId", project.id);
    try {
      const { data } = await axios.post<{ job: QtoJobView }>(api.PDF_TAKEOFF, body, { ...MULTIPART, onUploadProgress: showUpload("pdf", files) });
      if (mine !== run.current) return;
      connection.rememberJob(data.job.jobId);
      store.setFileStatus(idsOf(files), FileUploadStatus.PARSING);
      store.setProgress("pdf", (p) => jobProgress(p, data.job));
      await poll(data.job.jobId, files);
    } catch (error) {
      if (mine !== run.current) return;
      // a takeoff is already running for this account: follow that one
      const running = axios.isAxiosError(error) && error.response?.status === 409 ? (error.response.data?.job as QtoJobView | undefined) : undefined;
      if (running) {
        say(takeoffError(error, "takeoffRunning"), ToastTypes.Info);
        return follow(running, files);
      }
      console.error("PDF takeoff error:", error);
      fail("pdf", files, takeoffError(error, "pdfFailed"));
    }
  };

  const poll = async (jobId: string, files: StagedFile[]): Promise<void> => {
    const token = ++pollToken.current;
    /** `forget`: the job is over. Otherwise a reload finds it again. */
    const give = (why: string, forget: boolean) => {
      if (forget) connection.rememberJob(null);
      fail("pdf", files, why);
    };
    let networkErrors = 0;
    while (token === pollToken.current) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (token !== pollToken.current) return;
      let job: QtoJobView;
      try {
        job = (await axios.get<{ job: QtoJobView }>(api.JOB(jobId))).data.job;
        networkErrors = 0;
      } catch (error) {
        if (token !== pollToken.current) return;
        if (axios.isAxiosError(error) && error.response?.status === 404) return give(errorText("jobGone"), true);
        if (++networkErrors >= 5) return give(errorText("lostContact"), false);
        continue; // try again on the next tick
      }
      if (token !== pollToken.current) return;
      if (job.status === "failed") {
        console.error("PDF takeoff failed:", job.error);
        return give(errorText("jobFailed"), true);
      }
      store.setProgress("pdf", (p) => jobProgress(p, job));
      if (job.status !== "done") continue;

      try {
        const { data } = await axios.get<PdfTakeoffResponse>(api.JOB_RESULT(jobId));
        if (!data.fileResults.some((f) => f.qtoResult.success)) {
          if (token === pollToken.current) give(errorText("pdfUnreadable"), true);
          return;
        }
        shownJob.current = jobId;
        // opened again after a reload: what was corrected since is applied again
        const again = job.corrections?.length ? await recalculate(data.pdfTakeoff, job.corrections) : null;
        if (token === pollToken.current) finish("pdf", again ? pdfResult(again, data) : pdfResult(data));
      } catch (error) {
        // kept: a reload tries again, and nothing that was corrected is lost
        if (token === pollToken.current) give(takeoffError(error, "resultFailed"), false);
      }
      return;
    }
  };

  /** Follow a job that runs already: after a reload, or when the account started it elsewhere. `instead` of the files of this page. */
  const follow = async (job: QtoJobView, instead: StagedFile[] = []): Promise<void> => {
    const same = instead.length > 0 && job.fileNames.every((n) => instead.some((f) => f.name === n));
    const files = same ? instead : job.fileNames.map((name) => stagedFrom(new File([], name, { type: "application/pdf" }), FileUploadStatus.PARSING));
    if (!same) store.setStagedFiles((staged) => [...staged.filter((f) => kindOf(f.name) !== "pdf"), ...files]);
    store.setProgress("pdf", resumeProgress(job, Date.now()));
    await poll(job.jobId, files);
  };

  // ── Start, go on, clear ────────────────────────────────────────────────

  const startWith = async (files: StagedFile[]): Promise<void> => {
    run.current++;
    store.clearResults();
    await Promise.all(byKind(files).map((g) => (g.kind === "pdf" ? runPdf(g.files) : runCad(g.files))));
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
    try {
      const job = await connection.findJob();
      if (job) await follow(job);
    } catch {
      say(errorText("findJobFailed"), ToastTypes.Error);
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
    connection.rememberJob(null);
    shownJob.current = null;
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
  const recalculate = async (block: PdfTakeoffBlock, corrections?: Correction[], changes: CorrectionInput[] = []): Promise<PdfTakeoffResponse> => {
    const body = draftsBody(block, corrections);
    body.append("changes", JSON.stringify(changes));
    if (shownJob.current) body.append("jobId", shownJob.current);
    return (await axios.post<PdfTakeoffResponse>(api.PDF_TAKEOFF_RECOMPUTE, body, MULTIPART)).data;
  };

  const correct = async (changes: CorrectionInput[]): Promise<boolean> => {
    const { pdfTakeoff, aggregatedResult, drawings } = store.state;
    if (!pdfTakeoff) return false;
    const mine = run.current;
    store.setIsProcessing(true);
    try {
      const data = await recalculate(pdfTakeoff, aggregatedResult?.corrections, changes);
      if (mine === run.current) store.setResult("pdf", pdfResult(data, { steel: aggregatedResult?.steel ?? null, drawings, limited: aggregatedResult?.limited, aiAnswers: aggregatedResult?.aiAnswers, runId: aggregatedResult?.runId, sample: aggregatedResult?.sample }));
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
    const { shown } = store.state;
    if (!connection.save) return false;
    const saved = await connection.save(result);
    // a saved PDF takeoff is not picked up again; one that was not saved still is
    if (saved && shown === "pdf") connection.rememberJob(null);
    return saved;
  };

  return { handleFilesSelected, start, open, openSample, showResult, stopFollowing, startOver, correct, followSteelRules, download, save, formatFileSize };
};

/** The preview images are not sent back with every calculation. */
const withoutPictures = (draft: PdfTakeoffDraft): PdfTakeoffDraft => ({ ...draft, pages: draft.pages.map(({ previewImage, ...rest }) => rest) });
