"use client";

import { useQuery } from "@tanstack/react-query";
import { getCurrentUserProfile } from "@/lib/api/user-profile";
import { currentUserQueryKeys } from "@/lib/query-keys";

export function useCurrentUserProfile() {
  return useQuery({
    queryKey: currentUserQueryKeys.profile,
    queryFn: ({ signal }) => getCurrentUserProfile(signal),
    staleTime: 15_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    retry: false,
  });
}