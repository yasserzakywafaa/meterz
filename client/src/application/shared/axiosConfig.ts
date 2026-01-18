import END_POINTS from "src/application/shared/endpoints";
import axios from "axios";
import { removeLocalStorageAuthItems } from "src/shared/utils/localstorage";

let isRefreshing = false;
let refreshQueue: Array<() => void> = [];

const processQueue = () => {
  refreshQueue.forEach((cb) => cb());
  refreshQueue = [];
};

// Add interceptor to the default axios instance
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const message = error.response?.data?.message;

    // Check for 401 error with specific messages indicating access token issues
    const isAuthError =
      status === 401 &&
      (message === "Invalid access token" ||
        message === "No access token provided");

    // If it's not an auth error or we've already tried to retry, reject
    if (!isAuthError || originalRequest._retry) {
      return Promise.reject(error);
    }

    // If a refresh is already in progress, queue this request
    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        refreshQueue.push(() => {
          axios(originalRequest).then(resolve).catch(reject);
        });
      });
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      await axios.post(
        END_POINTS.AUTH.REFRESH_TOKEN,
        {},
        { withCredentials: true }
      );

      processQueue();
      return axios(originalRequest);
    } catch (refreshError) {
      refreshQueue = [];

      removeLocalStorageAuthItems();
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);

export default axios;
