import { useEffect, useState } from "react";
import axios from "src/application/shared/axiosConfig";

/** A picture that only a signed-in reader may see: fetched like other data, then shown from memory. */
export const usePrivateImage = (url?: string): string | undefined => {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    if (!url) return;
    let shown: string | undefined;
    let here = true;
    axios.get<Blob>(url, { responseType: "blob" }).then(
      ({ data }) => {
        if (here) setSrc((shown = URL.createObjectURL(data)));
      },
      () => undefined, // the first letter of the name stands in its place
    );
    return () => {
      here = false;
      if (shown) URL.revokeObjectURL(shown);
      setSrc(undefined);
    };
  }, [url]);
  return src;
};
