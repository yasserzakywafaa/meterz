import axios from "src/application/shared/axiosConfig";
import type { QtoJobView } from "src/shared/types/pdfTakeoff";

/**
 * Remembers the PDF takeoff started in this browser, so that it is found again when the page is opened again,
 * also when it finished in the meantime.
 */
export const jobMemory = (key: string, jobUrl: (jobId: string) => string) => {
  const remember = (jobId: string | null) => {
    try {
      if (jobId) localStorage.setItem(key, jobId);
      else localStorage.removeItem(key);
    } catch {
      /* storage blocked: no resume after a reload */
    }
  };
  const remembered = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };

  /** Throws when the server cannot be asked; only a job that failed or is gone is forgotten. */
  const find = async (): Promise<QtoJobView | null> => {
    const jobId = remembered();
    if (!jobId) return null;
    try {
      const { data } = await axios.get<{ job: QtoJobView }>(jobUrl(jobId));
      if (data.job.status !== "failed") return data.job;
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
    }
    remember(null);
    return null;
  };

  return { remember, find };
};
