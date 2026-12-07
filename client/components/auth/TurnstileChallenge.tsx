import { useEffect, useRef, useState } from "react";
import { getPublicEnv } from "@/lib/env";
type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
let loading: Promise<TurnstileApi> | undefined;
function loadTurnstile() {
  const api = (window as Window & { turnstile?: TurnstileApi }).turnstile;
  if (api) return Promise.resolve(api);
  return (loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.id = "auth-turnstile";
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      const ready = (window as Window & { turnstile?: TurnstileApi }).turnstile;
      if (ready) resolve(ready);
      else {
        loading = undefined;
        script.remove();
        reject(new Error("Security verification unavailable"));
      }
    };
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Security verification unavailable"));
    };
    document.head.append(script);
  }));
}
export function TurnstileChallenge({
  onToken,
}: {
  onToken: (token: string | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let widget: string | undefined;
    let loaded: TurnstileApi | undefined;
    void loadTurnstile()
      .then((api) => {
        if (disposed || !container.current) return;
        loaded = api;
        widget = api.render(container.current, {
          sitekey: getPublicEnv("TURNSTILE_SITE_KEY"),
          action: "auth-otp",
          theme: "auto",
          size: "flexible",
          callback: (token: string) => {
            setFailed(false);
            onToken(token);
          },
          "expired-callback": () => onToken(null),
          "error-callback": () => {
            onToken(null);
            setFailed(true);
          },
        });
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      if (widget !== undefined) loaded?.remove(widget);
      onToken(null);
    };
  }, [onToken]);
  return (
    <div role="group" aria-label="Security verification">
      <div ref={container} />
      {failed ? (
        <p role="alert">
          Security verification could not load. Check your connection and reload
          this page.
        </p>
      ) : null}
    </div>
  );
}
