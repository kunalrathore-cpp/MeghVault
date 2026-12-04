
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudDownload, Save } from "lucide-react";
import { getAdminImportSettings, ImportSettingsApiError, importSettingsQueryKeys, saveAdminImportSettings, type AdminImportSettings } from "@/lib/api/import-settings";
import { useToastStore } from "@/stores/toast.store";
import styles from "./AdminImportControls.module.css";

const providers = [{ id: "google-drive", name: "Google Drive", description: "Import files and folders." }, { id: "google-photos", name: "Google Photos", description: "Import photos and videos." }, { id: "github", name: "GitHub", description: "Import repositories." }] as const;

export function AdminImportControls() {
  const query = useQuery({ queryKey: importSettingsQueryKeys.admin, queryFn: ({ signal }) => getAdminImportSettings(signal), staleTime: 15_000, refetchOnWindowFocus: false, retry: false });
  return <section className={styles.card} data-radius-surface="card" aria-labelledby="import-controls-title">
    <header className={styles.header}><span className={styles.icon}><CloudDownload aria-hidden="true" /></span><div><h2 id="import-controls-title">Import controls</h2><p>Manage cloud imports for everyone in MeghVault.</p></div></header>
    {query.isPending ? <p role="status">Loading import controls…</p> : query.isError ? <div role="alert"><p>{query.error.message}</p><button className={styles.secondary} type="button" onClick={() => void query.refetch()}>Try again</button></div> : query.data ? <ImportControlsForm key={query.data.revision} settings={query.data} /> : null}
  </section>;
}

function ImportControlsForm({ settings }: { settings: AdminImportSettings }) {
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const [enabled, setEnabled] = useState(settings.enabled);
  const [providerState, setProviderState] = useState(settings.providers);
  const [message, setMessage] = useState(settings.message);
  const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: saveAdminImportSettings });
  const importsAllowed = enabled && !settings.emergencyDisabled;
  const providersLocked = !importsAllowed || mutation.isPending;
  const dirty = enabled !== settings.enabled || message.trim() !== settings.message || providers.some(({ id }) => providerState[id] !== settings.providers[id]);
  function discard() {
    setEnabled(settings.enabled);
    setProviderState(settings.providers);
    setMessage(settings.message);
    setError("");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!dirty || mutation.isPending) return;
    setError("");
    try {
      const updated = await mutation.mutateAsync({ revision: settings.revision, enabled, providers: providerState, message: message.trim() });
      queryClient.setQueryData(importSettingsQueryKeys.admin, updated);
      void queryClient.invalidateQueries({ queryKey: importSettingsQueryKeys.availability });
      showSuccess({ title: "Import controls saved", message: "The updated rules now apply to new imports. Running imports can finish." });
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : "Could not save import controls.";
      if (cause instanceof ImportSettingsApiError && cause.status === 409) {
        useToastStore.getState().showError({ title: "Settings changed", message: text });
        void queryClient.invalidateQueries({ queryKey: importSettingsQueryKeys.admin });
      }
      setError(text);
    }
  }
  return <form className={styles.form} onSubmit={(event) => void save(event)}>
    {settings.emergencyDisabled ? <p className={styles.notice} role="status">Cloud imports are blocked by the server emergency override. Saved preferences take effect when that override is removed.</p> : null}
    <label className={styles.master}><div><strong>Allow cloud imports</strong><span>Control new imports from all providers.</span></div><input aria-label="Allow cloud imports" role="switch" type="checkbox" checked={importsAllowed} disabled={mutation.isPending || settings.emergencyDisabled} onChange={(event) => setEnabled(event.target.checked)} /></label>
    <div className={styles.providerGroup}>
      <div className={styles.providers} role="group" aria-label="Import providers" aria-describedby={!importsAllowed ? "import-provider-hint" : undefined}>
        {providers.map(({ id, name, description }) => {
          const providerEnabled = importsAllowed && providerState[id];
          return <label className={styles.provider} key={id} data-locked={providersLocked || undefined}>
            <div><strong>{name}</strong><span>{description}</span><small data-enabled={providerEnabled || undefined}>{providerEnabled ? "Enabled" : "Disabled"}</small></div>
            <input aria-label={`${name} imports`} role="switch" type="checkbox" checked={providerEnabled} disabled={providersLocked} onChange={(event) => setProviderState((current) => ({ ...current, [id]: event.target.checked }))} />
          </label>;
        })}
      </div>
      {!importsAllowed ? <p id="import-provider-hint" className={styles.hint} role="status">{settings.emergencyDisabled ? "Provider controls are disabled by the server override." : "Turn on Allow cloud imports to restore and manage your provider choices."}</p> : null}
    </div>
    <div className={styles.message}>
      <label htmlFor="import-maintenance-message">Disabled message <span>(optional)</span></label>
      <textarea id="import-maintenance-message" aria-describedby="import-message-help" maxLength={200} rows={1} value={message} disabled={mutation.isPending} onChange={(event) => setMessage(event.target.value)} placeholder="Imports are paused for maintenance." />
      <div className={styles.messageHelp}><small id="import-message-help">Shown to users when imports are disabled.</small><small>{message.length}/200</small></div>
    </div>
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    <footer className={styles.footer}>
      <div><p>Running imports can finish.</p><p className={styles.savedState} role="status">{dirty ? "Unsaved changes" : <>Last saved: <time dateTime={settings.updatedAt}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(settings.updatedAt))} IST</time></>}</p></div>
      <div className={styles.actions}><button className={styles.secondary} type="button" disabled={!dirty || mutation.isPending} onClick={discard}>Discard</button><button className={styles.save} type="submit" disabled={!dirty || mutation.isPending} aria-busy={mutation.isPending}><Save aria-hidden="true" />{mutation.isPending ? "Saving…" : "Save changes"}</button></div>
    </footer>
  </form>;
}
