import { getPublicEnv } from "@/lib/env";
import type { GoogleDriveFile } from "@/lib/api/integrations/google-drive/google-drive";
import { z } from "zod";

const pickerDocumentSchema = z.object({
  id: z.string().min(1).max(1024),
  name: z.string().min(1).max(255),
  mimeType: z.string().max(255).optional(),
  sizeBytes: z.union([z.number().int().nonnegative().safe(), z.string().max(32).regex(/^\d+$/)]).optional(),
});

type PickerResponse = Record<string, unknown>;

type PickerDocsView = {
  setIncludeFolders: (include: boolean) => PickerDocsView;
  setSelectFolderEnabled: (enabled: boolean) => PickerDocsView;
};

type PickerBuilder = {
  setTitle: (title: string) => PickerBuilder;
  addView: (view: PickerDocsView) => PickerBuilder;
  enableFeature: (feature: string | number) => PickerBuilder;
  setOAuthToken: (token: string) => PickerBuilder;
  setDeveloperKey: (key: string) => PickerBuilder;
  setOrigin: (origin: string) => PickerBuilder;
  setAppId: (appId: string) => PickerBuilder;
  setCallback: (callback: (response: PickerResponse) => void) => PickerBuilder;
  build: () => { setVisible: (visible: boolean) => void };
};

type PickerSdk = {
  DocsView: new () => PickerDocsView;
  PickerBuilder: new () => PickerBuilder;
  Feature: { MULTISELECT_ENABLED: string | number; SUPPORT_DRIVES: string | number };
  Action: { PICKED: string; CANCEL: string };
  Response: { ACTION: string; DOCUMENTS: string };
};

type PickerWindow = Window & {
  gapi?: {
    load: (module: string, options: {
      callback: () => void;
      onerror: () => void;
      ontimeout: () => void;
      timeout: number;
    }) => void;
  };
  google?: { picker?: PickerSdk };
};

let pickerApiPromise: Promise<PickerSdk> | null = null;

function loadGooglePickerApi(): Promise<PickerSdk> {
  const pickerWindow = window as PickerWindow;
  if (pickerWindow.google?.picker) return Promise.resolve(pickerWindow.google.picker);
  if (pickerApiPromise) return pickerApiPromise;

  pickerApiPromise = new Promise<PickerSdk>((resolve, reject) => {
    const rejectLoad = (message: string) => {
      pickerApiPromise = null;
      if (!pickerWindow.gapi) document.getElementById("meghvault-google-picker-api")?.remove();
      reject(new Error(message));
    };

    const initializePicker = () => {
      const gapi = pickerWindow.gapi;
      if (!gapi) {
        rejectLoad("Google’s API loader did not initialize.");
        return;
      }

      gapi.load("picker", {
        callback: () => {
          const picker = pickerWindow.google?.picker;
          if (picker) resolve(picker);
          else rejectLoad("Google’s Picker library did not initialize.");
        },
        onerror: () => rejectLoad("Google’s Picker could not be loaded."),
        ontimeout: () => rejectLoad("Google’s Picker took too long to load."),
        timeout: 12000,
      });
    };

    const existingScript = document.getElementById("meghvault-google-picker-api") as HTMLScriptElement | null;
    if (pickerWindow.gapi) {
      initializePicker();
      return;
    }

    if (existingScript) {
      existingScript.addEventListener("load", initializePicker, { once: true });
      existingScript.addEventListener("error", () => rejectLoad("Google’s API loader could not be loaded."), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = "meghvault-google-picker-api";
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.defer = true;
    script.onload = initializePicker;
    script.onerror = () => rejectLoad("Google’s API loader could not be loaded.");
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    pickerApiPromise = null;
    throw error;
  });

  return pickerApiPromise;
}

function toDriveFile(input: unknown): GoogleDriveFile | null {
  const parsed = pickerDocumentSchema.safeParse(input);
  if (!parsed.success) return null;
  const document = parsed.data;

  const size = typeof document.sizeBytes === "number" && Number.isFinite(document.sizeBytes) && document.sizeBytes >= 0
    ? String(Math.trunc(document.sizeBytes))
    : typeof document.sizeBytes === "string" && /^\d+$/.test(document.sizeBytes)
      ? document.sizeBytes
      : undefined;

  return {
    id: document.id,
    name: document.name,
    mimeType: document.mimeType,
    size,
  };
}

export async function openNativeGooglePicker({
  accessToken,
  onPicked,
  onCancel,
}: {
  accessToken: string;
  onPicked: (items: GoogleDriveFile[]) => void;
  onCancel?: () => void;
}) {
  const apiKey = getPublicEnv("GOOGLE_API_KEY")?.trim();
  const appId = getPublicEnv("GOOGLE_APP_ID")?.trim();
  if (!apiKey) throw new Error("The official Google Picker needs NEXT_PUBLIC_GOOGLE_API_KEY configured.");
  if (!appId || !/^\d+$/.test(appId)) throw new Error("The official Google Picker needs NEXT_PUBLIC_GOOGLE_APP_ID set to your Google Cloud project number.");
  if (!accessToken) throw new Error("Google Drive authorization expired. Reconnect and try again.");

  const pickerSdk = await loadGooglePickerApi();
  const folderView = new pickerSdk.DocsView()
    .setIncludeFolders(true)
    .setSelectFolderEnabled(true);

  const builder = new pickerSdk.PickerBuilder()
    .setTitle("Select from Google Drive")
    .addView(folderView)
    .enableFeature(pickerSdk.Feature.MULTISELECT_ENABLED)
    .enableFeature(pickerSdk.Feature.SUPPORT_DRIVES)
    .setOAuthToken(accessToken)
    .setDeveloperKey(apiKey)
    .setOrigin(window.location.protocol + "//" + window.location.host)
    .setCallback((response) => {
      const action = response[pickerSdk.Response.ACTION];
      if (action === pickerSdk.Action.CANCEL) {
        onCancel?.();
        return;
      }
      if (action !== pickerSdk.Action.PICKED) return;

      const documents = response[pickerSdk.Response.DOCUMENTS];
      if (!Array.isArray(documents)) {
        onPicked([]);
        return;
      }
      onPicked(documents.map(toDriveFile).filter((item): item is GoogleDriveFile => item !== null));
    });

  builder.setAppId(appId);
  builder.build().setVisible(true);
}
