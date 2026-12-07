import { useEffect, useState } from "react";
import { fetchPreviewBytes } from "@/lib/files/preview-policy";
export function usePreviewBytes(url: string, limit: number, truncate = false) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof fetchPreviewBytes>> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(60_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    void fetchPreviewBytes(url, limit, signal, truncate).then(value => {
      if (!controller.signal.aborted) setResult(value);
    }).catch(error => {
      if (!controller.signal.aborted) setError(timeout.aborted ? "Preview timed out. Try again or download the file." : error instanceof Error ? error.message : "Unable to load preview.");
    });
    return () => controller.abort();
  }, [url, limit, truncate]);
  return { result, error };
}
