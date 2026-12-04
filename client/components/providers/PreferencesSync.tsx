
import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCurrentUserProfile } from "@/lib/hooks/use-current-user-profile";
import { getPreferences, savePreferences } from "@/lib/api/preferences";
import { PreferenceAutosave } from "@/lib/preference-autosave";
import { pickPreferences, preferenceDiff, type PreferencePatch } from "@/lib/preferences";
import { useSettingsStore } from "@/stores/settings.store";
import { currentUserQueryKeys } from "@/lib/query-keys";

export function PreferencesSync() {
  const { data: profile, error, refetch } = useCurrentUserProfile();
  useEffect(() => {
    if (error && !profile) useSettingsStore.setState({ preferencesReady: false, preferencesStatus: "error", preferencesError: error.message });
  }, [error, profile]);
  useEffect(() => useSettingsStore.subscribe((next, previous) => {
    if (next.preferencesRetry !== previous.preferencesRetry && !profile) void refetch();
  }), [profile, refetch]);
  return profile?.id ? <PreferenceSession key={profile.id} userId={profile.id} /> : null;
}

function PreferenceSession({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const hasHydrated = useSettingsStore((state) => state.hasHydrated);
  const retry = useSettingsStore((state) => state.preferencesRetry);
  const queryKey = currentUserQueryKeys.preferences(userId);
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getPreferences(signal), enabled: hasHydrated,
    staleTime: Infinity, refetchOnWindowFocus: false, retry: false });
  const { refetch } = query;
  const { mutateAsync } = useMutation({ networkMode: "always", mutationFn: ({ patch, signal }: { patch: PreferencePatch; signal: AbortSignal }) => savePreferences(patch, signal) });
  const engine = useRef<PreferenceAutosave | null>(null);
  const unsubscribe = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!hasHydrated || !query.data || engine.current) return;
    const state = useSettingsStore.getState();
    const pending = state.preferencesOwnerId === userId ? state.pendingPreferences : {};
    const desired = { ...query.data, ...pending };
    useSettingsStore.setState({ ...desired, preferencesOwnerId: userId, preferencesReady: true, pendingPreferences: preferenceDiff(query.data, desired), preferencesStatus: "saved", preferencesError: "" });
    const saver = new PreferenceAutosave(query.data, {
      save: (patch, signal) => mutateAsync({ patch, signal }),
      apply: (preferences, saved) => {
        queryClient.setQueryData(currentUserQueryKeys.preferences(userId), saved);
        useSettingsStore.setState({ ...preferences, pendingPreferences: preferenceDiff(saved, preferences) });
      },
      status: (preferencesStatus, pendingPreferences, preferencesError) => useSettingsStore.setState({ preferencesStatus, pendingPreferences, preferencesError }),
    });
    engine.current = saver;
    unsubscribe.current = useSettingsStore.subscribe((next, previous) => {
      if (next.preferencesRetry !== previous.preferencesRetry) saver.retry();
      else saver.change(pickPreferences(next));
    });
    saver.change(desired);
  }, [hasHydrated, query.data, userId, mutateAsync, queryClient]);

  useEffect(() => {
    if (engine.current) return;
    if (query.isFetching) useSettingsStore.setState({ preferencesStatus: "loading", preferencesError: "" });
    else if (query.error) useSettingsStore.setState({ preferencesStatus: "error", preferencesError: query.error.message });
  }, [query.error, query.isFetching]);

  useEffect(() => {
    if (retry && !engine.current) void refetch();
  }, [retry, refetch]);

  useEffect(() => {
    const online = () => { if (engine.current) engine.current.retry(); else void queryClient.invalidateQueries({ queryKey: currentUserQueryKeys.preferences(userId) }); };
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      unsubscribe.current?.();
      engine.current?.dispose();
      engine.current = null;
    };
  }, [queryClient, userId]);
  return null;
}
