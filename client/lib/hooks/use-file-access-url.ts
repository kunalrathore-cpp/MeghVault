"use client";

import { useQuery } from "@tanstack/react-query";
import { getFileAccessUrl } from "@/lib/api/files";
import { fileQueryKeys } from "@/lib/query-keys";

export function useFileAccessUrl(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: fileQueryKeys.accessUrl.item(id),
    queryFn: ({ signal }) => getFileAccessUrl(id!, signal),
    enabled: Boolean(id) && enabled,
    staleTime: 60_000,
    gcTime: 120_000,
    // Do not rotate media src on a timer: it would restart video/audio playback.
    refetchOnWindowFocus: false,
    retry: 1,
  });
}
