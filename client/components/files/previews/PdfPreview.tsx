import { useEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions, version, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDF_PREVIEW_LIMIT } from "@/lib/files/preview-policy";
import { PDF_CSS_UNITS, pdfPreviewZoom, type PdfZoomMode } from "@/lib/files/pdf-preview-layout";
import { usePreviewBytes } from "./usePreviewBytes";
import { PreviewSkeleton } from "./PreviewSkeleton";
import styles from "./Preview.module.css";
GlobalWorkerOptions.workerSrc=workerUrl;
export default function PdfPreview({url,name}:{url:string;name:string}) {
  const {result,error}=usePreviewBytes(url,PDF_PREVIEW_LIMIT);
  const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[failure,setFailure]=useState("");
  const [page,setPage]=useState(1),[zoom,setZoom]=useState(1),[mode,setMode]=useState<PdfZoomMode>("page"),[renderedZoom,setRenderedZoom]=useState<number|null>(null);
  const [size,setSize]=useState({width:0,height:0}),[rendering,setRendering]=useState(true);
  const [textView,setTextView]=useState(false),[pageText,setPageText]=useState("");
  const scroll=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if(!result)return;
    let disposed=false;
    const task=getDocument({data:result.bytes.slice(),enableXfa:false,useWasm:false,disableFontFace:true,maxImageSize:16_000_000,
      cMapUrl:new URL(`/assets/pdfjs/${version}/cmaps/`,document.baseURI).href,cMapPacked:true,
      standardFontDataUrl:new URL(`/assets/pdfjs/${version}/standard_fonts/`,document.baseURI).href,
      canvasMaxAreaInBytes:16*1024*1024});
    void task.promise.then(doc=>{if(!disposed)setPdf(doc);}).catch(e=>{
      if(!disposed)setFailure(e?.name==="PasswordException"?"This PDF is password protected. Download it to open it.":"Unable to read this PDF. Download it to open it.");
    });
    return ()=>{disposed=true;void task.destroy().catch(()=>{});};
  },[result]);
  useEffect(()=>{
    const el=scroll.current;if(!el)return;
    let previousWidth=-1,previousHeight=-1;
    const observer=new ResizeObserver(entries=>{
      const nextWidth=Math.floor(entries[0].contentRect.width);
      const nextHeight=Math.floor(entries[0].contentRect.height);
      if(nextWidth!==previousWidth||nextHeight!==previousHeight){previousWidth=nextWidth;previousHeight=nextHeight;setRendering(true);setSize({width:nextWidth,height:nextHeight});}
    });
    observer.observe(el);return ()=>observer.disconnect();
  },[pdf]);
  useEffect(()=>{
    const target=canvas.current;if(!pdf||!target||size.width<=0||size.height<=0)return;
    let disposed=false,task:ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>|undefined;
    setRendering(true);target.style.visibility="hidden";
    void pdf.getPage(page).then(async current=>{
      if(disposed)return;
      const text=await current.getTextContent();
      if(disposed)return;
      setPageText(text.items.map(item=>"str" in item?item.str+(item.hasEOL?"\n":" "):"").join(""));
      const natural=current.getViewport({scale:PDF_CSS_UNITS});
      const actualZoom=pdfPreviewZoom(natural.width,natural.height,size.width,size.height,mode,zoom);
      const viewport=current.getViewport({scale:PDF_CSS_UNITS*actualZoom});
      setRenderedZoom(actualZoom);
      if(!Number.isFinite(viewport.width+viewport.height)||viewport.width>16_000||viewport.height>16_000)throw new Error("PDF page dimensions exceed preview limits");
      const ratio=Math.min(window.devicePixelRatio||1,2,Math.sqrt(4_000_000/(viewport.width*viewport.height)));
      target.width=Math.floor(viewport.width*ratio);target.height=Math.floor(viewport.height*ratio);
      target.style.width=`${viewport.width}px`;target.style.height=`${viewport.height}px`;
      task=current.render({canvas:target,viewport,transform:[ratio,0,0,ratio,0,0]});
      await task.promise;
      current.cleanup();
      if(!disposed){target.style.visibility="visible";setRendering(false);}
    }).catch(e=>{if(!disposed&&e?.name!=="RenderingCancelledException")setFailure("This page could not be rendered. Download the PDF instead.");});
    return ()=>{disposed=true;task?.cancel();};
  },[pdf,page,zoom,mode,size]);
  function resetScroll(){if(scroll.current){scroll.current.scrollTop=0;scroll.current.scrollLeft=0;}}
  function changePage(next:number){if(next!==page){resetScroll();setRendering(true);setPage(next);}}
  function changeZoom(next:number){const bounded=Math.max(.25,Math.min(3,next));if(mode!=="manual"||bounded!==zoom){resetScroll();setRendering(true);setMode("manual");setZoom(bounded);}}
  function changeMode(next:PdfZoomMode){if(mode!==next){resetScroll();setRendering(true);setMode(next);}}
  const controlZoom=mode==="manual"?zoom:renderedZoom??1;
  if(error||failure)return <p role="alert">{error||failure}</p>;
  if(!pdf)return <PreviewSkeleton label="Loading PDF…"/>;
  return <section className={styles.viewer} aria-label="PDF preview">
      <div className={`${styles.toolbar} ${styles.pdfToolbar}`} role="group" aria-label="PDF controls">
        <button type="button" disabled={page<=1} onClick={()=>changePage(page-1)}>Previous page</button>
        <label>Page<input className={styles.pageInput} type="number" min={1} max={pdf.numPages} value={page} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=pdf.numPages)changePage(n);}}/> / {pdf.numPages}</label>
        <button type="button" disabled={page>=pdf.numPages} onClick={()=>changePage(page+1)}>Next page</button>
        <button type="button" aria-label="Zoom out" disabled={textView||controlZoom<=.25} onClick={()=>changeZoom(Math.max(.25,controlZoom-.25))}>−</button>
        <output aria-label="Zoom level">{renderedZoom===null?"—":`${Math.round(renderedZoom*100)}%`}</output>
        <button type="button" aria-label="Zoom in" disabled={textView||controlZoom>=3} onClick={()=>changeZoom(Math.min(3,controlZoom+.25))}>+</button>
        <button type="button" disabled={textView} aria-pressed={mode==="page"} onClick={()=>changeMode("page")}>Fit page</button>
        <button type="button" disabled={textView} aria-pressed={mode==="width"} onClick={()=>changeMode("width")}>Fit width</button>
        <button type="button" disabled={textView} aria-pressed={mode==="manual"&&zoom===1} onClick={()=>changeZoom(1)}>100%</button>
        <button type="button" aria-pressed={textView} onClick={()=>setTextView(value=>!value)}>Text view</button>
      </div>
      <p className={styles.notice}>Read-only PDF preview</p>
    <div className={styles.pageStage}>
    <div ref={scroll} className={`${styles.scroll} ${styles.pdfScroll}`} aria-busy={rendering} tabIndex={0} aria-label={`${name}, page ${page}`}>
      <canvas ref={canvas} className={styles.pdfCanvas} style={{display:textView?"none":undefined}} role="img" aria-label={`Page ${page}. Use Text view to read extracted text.`}/>
      {textView?<pre className={`${styles.code} ${styles.wrap}`}>{rendering?"":pageText||"No extractable text on this page. It may contain scanned images."}</pre>:null}
    </div>
    {rendering?<div className={styles.loadingOverlay}><PreviewSkeleton label="Rendering page…"/></div>:null}
    </div>
  </section>;
}
