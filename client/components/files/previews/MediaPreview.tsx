import { useLayoutEffect, useRef, useState } from "react";
import { PreviewSkeleton } from "./PreviewSkeleton";
import styles from "./Preview.module.css";

export function MediaPreview({ url, name, kind }: { url: string; name: string; kind: "image" | "video" | "audio" }) {
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  const [imageFit, setImageFit] = useState<"contain" | "width">("contain");
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (kind !== "image" || !content.current) return;
    content.current.scrollTop = 0;
    content.current.scrollLeft = 0;
  }, [imageFit, kind]);
  const loaded = () => setReady(true);
  const fail = () => setFailed(true);
  if (failed) return <p role="alert">Unable to load this preview. Download the file or open it in your browser.</p>;
  return <div className={styles.mediaStage} data-preview-media={kind} data-ready={ready} data-image-fit={kind === "image" ? imageFit : undefined}>
    {kind === "image" ? <div className={`${styles.toolbar} ${styles.imageToolbar}`} role="group" aria-label="Image sizing">
      <button type="button" aria-pressed={imageFit === "contain"} disabled={!ready} onClick={() => setImageFit("contain")}>Fit image</button>
      <button type="button" aria-pressed={imageFit === "width"} disabled={!ready} onClick={() => setImageFit("width")}>Fit width</button>
    </div> : null}
    <div ref={content} className={styles.mediaContent} role={kind === "image" ? "region" : undefined} aria-label={kind === "image" ? `${name} image preview` : undefined} tabIndex={kind === "image" ? 0 : undefined} aria-busy={!ready} style={{ visibility: ready ? "visible" : "hidden" }}>
      {/* Preserve intrinsic image dimensions and private URLs; metadata is enough to reveal native media controls. */}
      {kind === "image" ? <img src={url} alt={name} decoding="async" onLoad={loaded} onError={fail}/> : kind === "video" ?
        <video src={url} aria-label={name} controls preload="metadata" onLoadedMetadata={loaded} onError={fail}/> :
        <audio src={url} aria-label={name} controls preload="metadata" onLoadedMetadata={loaded} onError={fail}/>}
    </div>
    {!ready ? <div className={styles.loadingOverlay}><PreviewSkeleton variant="media"/></div> : null}
  </div>;
}
