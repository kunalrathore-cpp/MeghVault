import { useEffect, useRef, useState } from "react";
import { renderAsync } from "docx-preview";
import { ChevronDown, ChevronUp, Info, Search } from "lucide-react";
import { DOCX_PREVIEW_LIMIT } from "@/lib/files/preview-policy";
import { prepareDocx, docxPreviewHtml } from "@/lib/files/docx-document";
import { parseDocxReaderState, type DocxReaderState, type ReaderView, type ReaderZoomMode } from "@/lib/files/docx-reader-state";
import { usePreviewBytes } from "./usePreviewBytes";
import { PREVIEW_ESCAPE_EVENT } from "./usePreviewFullscreen";
import { PreviewSkeleton } from "./PreviewSkeleton";
import controllerUrl from "./docx-reader-controller.js?url&no-inline";
import styles from "./Preview.module.css";
export default function DocxPreview({url,name}:{url:string;name:string}) {
  const {result,error}=usePreviewBytes(url,DOCX_PREVIEW_LIMIT);
  const [html,setHtml]=useState(""),[renderError,setRenderError]=useState("");
  const root = useRef<HTMLElement>(null), iframe = useRef<HTMLIFrameElement>(null), input = useRef<HTMLInputElement>(null);
  const port = useRef<MessagePort | null>(null), deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ready,setReady] = useState(false), [controlsError,setControlsError] = useState("");
  const [state,setState] = useState<DocxReaderState>({zoom:1,count:0,active:-1,capped:false});
  const [mode,setMode] = useState<ReaderZoomMode>("auto");
  const [view,setView] = useState<ReaderView>(()=>typeof window!=="undefined"&&window.matchMedia("(max-width: 600px)").matches?"reading":"page");
  const [zoom,setZoom] = useState(1);
  const [searchOpen,setSearchOpen] = useState(false), [infoOpen,setInfoOpen] = useState(false), [query,setQuery] = useState(""), [search,setSearch] = useState("");
  useEffect(()=>{
    if(!result)return;
    const controller=new AbortController();
    void (async()=>{
      const data=await prepareDocx(result.bytes,controller.signal);
      const body=document.createElement("div"),css=document.createElement("div");
      await renderAsync(data,body,css,{ignoreFonts:true,useBase64URL:true,renderAltChunks:false,ignoreWidth:false,experimental:false});
      if(body.querySelectorAll("section.docx").length>100)throw new Error("Document page limit exceeded");
      if(!controller.signal.aborted)setHtml(docxPreviewHtml(body,css,controllerUrl));
      body.replaceChildren();css.replaceChildren();
    })().catch(()=>{if(!controller.signal.aborted)setRenderError("Unable to render this DOCX. It may be damaged, protected or exceed the document limits. Download it instead.");});
    return ()=>controller.abort();
  },[result]);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 250);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (ready) port.current?.postMessage({type:"set",mode,view,zoom,query:search});
  }, [ready,mode,view,zoom,search]);
  useEffect(() => { if (searchOpen) input.current?.focus(); }, [searchOpen]);
  useEffect(() => () => {
    if (port.current) port.current.onmessage = null;
    port.current?.close();
    if (deadline.current) clearTimeout(deadline.current);
  }, []);
  function connect() {
    if (port.current) port.current.onmessage = null;
    port.current?.close();
    if (deadline.current) clearTimeout(deadline.current);
    setReady(false); setControlsError("");
    const channel = new MessageChannel();
    port.current = channel.port1;
    channel.port1.onmessage = event => {
      if (event.data?.type === "reader-escape") {
        root.current?.dispatchEvent(new Event(PREVIEW_ESCAPE_EVENT, { bubbles: true }));
        return;
      }
      const next = parseDocxReaderState(event.data);
      if (!next) return;
      if (deadline.current) clearTimeout(deadline.current);
      setState(next); setReady(true);
    };
    channel.port1.start();
    // Opaque sandbox origins require '*'; the transferred port is the private reply channel.
    iframe.current?.contentWindow?.postMessage({type:"mv-reader-init",view,mode,zoom}, "*", [channel.port2]);
    deadline.current = setTimeout(() => setControlsError("Reader controls could not load. Reopen the preview or download the document."), 10_000);
  }
  function changeZoom(delta: number) { setMode("manual"); setZoom(Math.max(.25,Math.min(3,state.zoom + delta))); }
  function toggleSearch() { setSearchOpen(value => !value); if (searchOpen) setQuery(""); }
  if(error||renderError)return <p role="alert">{error||renderError}</p>;
  if(!html)return <PreviewSkeleton label="Preparing document…"/>;
  return <section ref={root} className={`${styles.viewer} ${styles.docxViewer}`} aria-label="Word document preview">
    <div className={`${styles.toolbar} ${styles.readerToolbar}`} role="group" aria-label="Document controls">
      <button type="button" aria-label="Zoom out" disabled={!ready||view==="reading"||state.zoom<=.25} onClick={()=>changeZoom(-.1)}>−</button>
      <output aria-label="Zoom level">{Math.round(state.zoom*100)}%</output>
      <button type="button" aria-label="Zoom in" disabled={!ready||view==="reading"||state.zoom>=3} onClick={()=>changeZoom(.1)}>+</button>
      <button type="button" aria-pressed={mode==="fit"} disabled={!ready||view==="reading"} onClick={()=>setMode("fit")}>Fit width</button>
      <button type="button" aria-pressed={view==="reading"} disabled={!ready} onClick={()=>setView(value=>value==="page"?"reading":"page")}>Reading view</button>
      <button type="button" aria-label="Find in document" aria-expanded={searchOpen} disabled={!ready} onClick={toggleSearch}><Search aria-hidden="true"/></button>
      <button type="button" aria-label="Preview info" aria-expanded={infoOpen} onClick={()=>setInfoOpen(value=>!value)}><Info aria-hidden="true"/></button>
    </div>
    {searchOpen?<form className={`${styles.toolbar} ${styles.readerSearch}`} onSubmit={event=>{event.preventDefault();port.current?.postMessage({type:"next"});}}>
      <label>Find<input ref={input} value={query} maxLength={200} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setSearchOpen(false);setQuery("");}}}/></label>
      <button type="button" aria-label="Previous match" disabled={!ready||!state.count} onClick={()=>port.current?.postMessage({type:"previous"})}><ChevronUp aria-hidden="true"/></button>
      <button type="submit" aria-label="Next match" disabled={!ready||!state.count}><ChevronDown aria-hidden="true"/></button>
      <span className={styles.matchCount} role="status">{search?state.count?`${state.active+1} of ${state.count}${state.capped?"+":""}`:"No matches":"Search document text"}</span>
    </form>:null}
    {infoOpen?<p className={styles.notice}>Read-only preview. Complex formatting may differ from Word. External document links are disabled. Search shows up to 1,000 matches.</p>:null}
    {controlsError?<p role="alert" className={styles.notice}>{controlsError}</p>:null}
    <div className={styles.pageStage}>
      <iframe ref={iframe} onLoad={connect} className={styles.frame} aria-busy={!ready&&!controlsError} style={{visibility:ready||controlsError?"visible":"hidden"}} title={`${name} document preview`} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={html}/>
      {!ready&&!controlsError?<div className={styles.loadingOverlay}><PreviewSkeleton label="Preparing reader…"/></div>:null}
    </div>
  </section>;
}
