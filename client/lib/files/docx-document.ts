import JSZip, { type JSZipObject } from "jszip";
import DOMPurify from "dompurify";
const expandedLimit = 32 * 1024 * 1024;
/** Bound actual decompressed chunks, not untrusted ZIP size metadata. */
function readEntry(entry: JSZipObject, remaining: {bytes:number}, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve,reject)=>{
    const chunks: Uint8Array[]=[]; let size=0, settled=false;
    // JSZip exposes this streaming API, but its bundled entry type omits it.
    const stream=(entry as JSZipObject & {internalStream(type:"uint8array"):JSZip.JSZipStreamHelper<Uint8Array>}).internalStream("uint8array");
    const stop=(error:unknown)=>{if(settled)return;settled=true;stream.pause();signal.removeEventListener("abort",abort);reject(error);};
    const abort=()=>stop(new DOMException("Preview closed","AbortError"));
    signal.addEventListener("abort",abort,{once:true});
    if(signal.aborted){abort();return;}
    stream.on("data",chunk=>{
      remaining.bytes-=chunk.length;
      if(remaining.bytes<0){stop(new Error("This document expands beyond the preview limit. Download it instead."));return;}
      chunks.push(chunk);size+=chunk.length;
    }).on("error",stop).on("end",()=>{
      if(settled)return;settled=true;signal.removeEventListener("abort",abort);
      const bytes=new Uint8Array(size);let offset=0;
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      resolve(bytes);
    });
    stream.resume();
  });
}
export async function prepareDocx(bytes: Uint8Array, signal: AbortSignal) {
  const zip=await JSZip.loadAsync(bytes);
  const entries=Object.values(zip.files);
  if(entries.length>2000 || !zip.file("word/document.xml")) throw new Error("This is not a supported DOCX document.");
  const cleaned=new JSZip(), remaining={bytes:expandedLimit};
  for(const entry of entries){
    signal.throwIfAborted();
    if(entry.dir)continue;
    const data=await readEntry(entry,remaining,signal);
    if(entry.name==="word/document.xml" && data.length>2*1024*1024)throw new Error("This document contains too much text for a mobile preview.");
    if(entry.name.endsWith(".rels")){
      const xml=new DOMParser().parseFromString(new TextDecoder().decode(data),"application/xml");
      if(xml.querySelector("parsererror"))throw new Error("The document contains invalid relationships.");
      for(const rel of Array.from(xml.getElementsByTagNameNS("*","Relationship"))){
        const target=rel.getAttribute("Target")||"";
        if(rel.getAttribute("TargetMode")?.toLowerCase()==="external" || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target))rel.remove();
      }
      cleaned.file(entry.name,new XMLSerializer().serializeToString(xml));
    }else cleaned.file(entry.name,data);
  }
  signal.throwIfAborted();
  return cleaned.generateAsync({type:"uint8array",compression:"STORE"});
}
export function docxPreviewHtml(body: HTMLElement, styles: HTMLElement, controllerPath: string) {
  const controller = new URL(controllerPath, window.location.href);
  if (controller.origin !== window.location.origin || !/\.(?:js|mjs)$/.test(controller.pathname)) throw new Error("Reader controller must be a same-origin JavaScript asset.");
  const asset = controller.href.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
  const html=DOMPurify.sanitize(body.innerHTML,{
    USE_PROFILES:{html:true},
    FORBID_TAGS:["style","iframe","object","embed","form","input","button","textarea","video","audio","link","meta"],
    FORBID_ATTR:["href","xlink:href","srcset","action","formaction"],
  });
  const css=Array.from(styles.querySelectorAll("style")).map(el=>el.textContent||"").join("\n").replace(/</g,"\\3c ");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${asset}; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'"><style>${css}
html{background:#e9edf2;color:#171719;scrollbar-color:#929ba7 #e9edf2}body{margin:0;font-family:Arial,sans-serif}
.docx-wrapper{display:flex!important;flex-direction:column;align-items:center;gap:16px;padding:16px!important;width:max-content;box-sizing:border-box;background:#e9edf2!important}
section.docx{max-width:none!important;box-sizing:border-box;flex:none;margin:0!important;box-shadow:0 2px 8px #17253f1a!important}
img{max-width:100%;height:auto}
.mv-reading .docx-wrapper{width:100%!important;min-width:0!important;padding:0!important;gap:0;zoom:1!important;background:white!important}
.mv-reading section.docx{width:100%!important;min-height:0!important;height:auto!important;padding:clamp(16px,4vw,40px)!important;box-shadow:none!important}
.mv-reading table{max-width:100%;display:block;overflow:auto}
mark[data-mv-search]{background:#fff0a6!important;color:#171719!important;font:inherit}
mark.mv-current-match{background:#ffc847!important;outline:2px solid #ad6500;outline-offset:1px}
</style><script src="${asset}" defer></script></head><body><div id="mv-document">${html}</div></body></html>`;
}
