import { PreferenceRequestError } from "@/lib/api/preferences";
import { preferenceDiff, type PreferencePatch, type PreferenceStatus, type UserPreferences } from "@/lib/preferences";

type Options = {
  save: (patch: PreferencePatch, signal: AbortSignal) => Promise<UserPreferences>;
  apply: (preferences: UserPreferences, saved: UserPreferences) => void;
  status: (status: PreferenceStatus, pending: PreferencePatch, error: string) => void;
  debounceMs?: number;
  minIntervalMs?: number;
};

/** One request at a time; edits made during a save are rebased onto its response. */
export class PreferenceAutosave {
  private desired: UserPreferences;
  private saved: UserPreferences;
  private timer?: ReturnType<typeof setTimeout>;
  private inFlight = false;
  private disposed = false;
  private attempts = 0;
  private lastAttempt = -Infinity;
  private notBefore = 0;
  private uncertain = new Set<keyof UserPreferences>();
  private controller = new AbortController();
  constructor(initial: UserPreferences, private options: Options) {
    this.saved = { ...initial };
    this.desired = { ...initial };
  }
  private pending(): PreferencePatch {
    return { ...preferenceDiff(this.saved, this.desired), ...Object.fromEntries([...this.uncertain].map((key) => [key, this.desired[key]])) };
  }
  private report(status: PreferenceStatus, error = "") { this.options.status(status, this.pending(), error); }
  change(next: UserPreferences) {
    if (this.disposed || !Object.keys(preferenceDiff(this.desired, next)).length) return;
    this.desired = { ...next };
    if (!this.inFlight) { this.attempts = 0; this.schedule(); }
    else this.report("saving");
  }
  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    if (this.disposed) return;
    if (!Object.keys(this.pending()).length) { this.report("saved"); return; }
    const now = Date.now();
    const delay = Math.max(this.options.debounceMs ?? 800, this.lastAttempt + (this.options.minIntervalMs ?? 2500) - now, this.notBefore - now);
    this.report(this.notBefore > now ? "retrying" : "pending");
    this.timer = setTimeout(() => { void this.flush(); }, delay);
  }
  private async flush() {
    if (this.disposed || this.inFlight) return;
    const patch = this.pending();
    if (!Object.keys(patch).length) { this.report("saved"); return; }
    const snapshot = { ...this.desired };
    this.inFlight = true;
    this.lastAttempt = Date.now();
    this.report("saving");
    let failed = false;
    try {
      const response = await this.options.save(patch, this.controller.signal);
      if (this.disposed) return;
      const newerEdits = preferenceDiff(snapshot, this.desired);
      this.saved = { ...response };
      this.uncertain.clear();
      this.desired = { ...response, ...newerEdits };
      this.attempts = 0;
      this.notBefore = 0;
      this.options.apply(this.desired, this.saved);
    } catch (error) {
      if (this.disposed) return;
      failed = true;
      const transient = error instanceof TypeError || error instanceof DOMException && error.name === "TimeoutError"
        || error instanceof PreferenceRequestError && (error.status === 429 || error.status >= 500);
      // A lost response can follow a committed write. Resend these fields even
      // if the user reverted them to their original values during the request.
      if (!(error instanceof PreferenceRequestError) || error.status >= 500) {
        for (const key of Object.keys(patch) as (keyof UserPreferences)[]) this.uncertain.add(key);
      }
      this.notBefore = Date.now() + Math.max(error instanceof PreferenceRequestError ? error.retryAfterMs : 0, Math.min(60_000, 2000 * 2 ** this.attempts));
      this.attempts++;
      if (transient && this.attempts <= 3) {
        this.report("retrying", "Your changes are kept on this device. Retrying the save shortly.");
        this.timer = setTimeout(() => { void this.flush(); }, Math.max(this.notBefore - Date.now(), this.options.minIntervalMs ?? 2500));
      } else this.report("error", error instanceof Error ? error.message : "Could not save preferences.");
    } finally {
      this.inFlight = false;
      if (!this.disposed && !failed) this.schedule();
    }
  }
  retry() { if (!this.disposed && !this.inFlight) { this.attempts = 0; this.schedule(); } }
  dispose() { this.disposed = true; if (this.timer) clearTimeout(this.timer); this.controller.abort(); }
}
