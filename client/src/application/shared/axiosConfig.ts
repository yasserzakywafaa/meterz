import APP_CONSTANTS from "./app_constants";
import END_POINTS from "src/application/shared/endpoints";
import axios from "axios";
import { routes } from "../routes";

let isRefreshing = false;
let refreshQueue: Array<() => void> = [];

const processQueue = () => {
  refreshQueue.forEach((cb) => cb());
  refreshQueue = [];
};

const clearAuthAndRedirect = () => {
  localStorage.setItem(APP_CONSTANTS.LOCAL_STORAGE.AUTHENTICATED, "false");
  localStorage.setItem(APP_CONSTANTS.LOCAL_STORAGE.USER, "null");
  window.location.replace(routes.auth.login);
};

// Add interceptor to the default axios instance
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Don't intercept refresh token or logout calls
    if (
      originalRequest.url === END_POINTS.AUTH.REFRESH_TOKEN ||
      originalRequest.url === END_POINTS.AUTH.LOGOUT
    ) {
      return Promise.reject(error);
    }

    // Only handle 401 errors
    if (error.response?.status !== 401) {
      return Promise.reject(error);
    }

    // Already tried refreshing
    if (originalRequest._retry) {
      return Promise.reject(error);
    }

    // If already refreshing, queue this request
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
      // Try to refresh the token
      await axios.post(
        END_POINTS.AUTH.REFRESH_TOKEN,
        {},
        { withCredentials: true },
      );

      // Success - process queued requests
      isRefreshing = false;
      processQueue();
      return axios(originalRequest);
    } catch (refreshError) {
      // Refresh failed - clear everything and redirect
      isRefreshing = false;
      refreshQueue = [];
      clearAuthAndRedirect();
      return Promise.reject(refreshError);
    }
  },
);

export default axios;
