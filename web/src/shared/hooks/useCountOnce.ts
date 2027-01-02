import { useEffect } from "react";

import axios from "src/application/shared/axiosConfig";
import { useApplicationContext } from "src/application/store/Provider";
import { hasAdminRights } from "src/shared/utils/getUserRoles";

const counted = new Set<string>();

/**
 * Tells the server that a page was opened, once for each time it is loaded; another language or a second
 * visit within the app does not count again. Admins do not count. Nothing about the visitor is sent or kept.
 */
export const useCountOnce = (url: string, when = true) => {
  const { user } = useApplicationContext().store.state.auth;
  const admin = hasAdminRights(user);
  useEffect(() => {
    if (!when || admin || counted.has(url)) return;
    counted.add(url);
    // a page that could not be counted is no problem of the reader
    axios.post(url).catch(() => undefined);
  }, [url, when, admin]);
};
