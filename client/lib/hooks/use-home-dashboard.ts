"use client";

import { useQuery } from "@tanstack/react-query";
import { getHomeDashboardSummary } from "@/lib/api/home-dashboard";
import { homeQueryKeys } from "@/lib/query-keys";

export function useHomeDashboard() {
  return useQuery({
    queryKey: homeQueryKeys.summary,
    queryFn: ({ signal }) => getHomeDashboardSummary(signal),
    staleTime: 30_000,
    retry: 1,
  });
}
