import { useEffect, useMemo, useRef, useState } from "react";
import { Light as Highlighter } from "react-syntax-highlighter";
import javascript from "react-syntax-highlighter/dist/esm/languages/hljs/javascript";
import typescript from "react-syntax-highlighter/dist/esm/languages/hljs/typescript";
import python from "react-syntax-highlighter/dist/esm/languages/hljs/python";
import json from "react-syntax-highlighter/dist/esm/languages/hljs/json";
import xml from "react-syntax-highlighter/dist/esm/languages/hljs/xml";
import css from "react-syntax-highlighter/dist/esm/languages/hljs/css";
import bash from "react-syntax-highlighter/dist/esm/languages/hljs/bash";
import { decodePreviewText, TEXT_PREVIEW_LIMIT } from "@/lib/files/preview-policy";
import { usePreviewBytes } from "./usePreviewBytes";
import { PreviewSkeleton } from "./PreviewSkeleton";
import styles from "./Preview.module.css";
for (const [name, language] of Object.entries({ javascript, typescript, python, json, xml, css, bash })) Highlighter.registerLanguage(name, language);
const languages: Record<string, string> = {js:"javascript",jsx:"javascript",mjs:"javascript",cjs:"javascript",ts:"typescript",tsx:"typescript",mts:"typescript",cts:"typescript",py:"python",json:"json",jsonc:"json",xml:"xml",html:"xml",htm:"xml",css:"css",sh:"bash",bash:"bash"};
const pageSize = 200;
export default function TextPreview({url,name}:{url:string;name:string}) {
  const {result,error} = usePreviewBytes(url,TEXT_PREVIEW_LIMIT,true);
  const [page,setPage] = useState(0), [wrap,setWrap] = useState(true), [query,setQuery] = useState("");
  const [match,setMatch] = useState(-1), [notice,setNotice] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const decoded = useMemo(() => {
    if (!result) return {text:"",error:""};
    // Ignore only an incomplete final UTF-8 character at the deliberate truncation boundary.
    const bytes = result.bytes;
    if (result.truncated) {
      for (let cut=0;cut<=3;cut++) {
        try { return {text:decodePreviewText(bytes.subarray(0,bytes.length-cut)),error:""}; } catch { /* try a shorter boundary */ }
      }
    }
    try { return {text:decodePreviewText(bytes),error:""}; } catch (e) { return {text:"",error:(e as Error).message}; }
  },[result]);
  const lines = useMemo(()=>decoded.text.split("\n"),[decoded.text]);
  const pages = Math.ceil(lines.length/pageSize);
  const matchLine=match<0?null:decoded.text.slice(0,match).split("\n").length;
  useEffect(()=>{
    const container=scroll.current;if(!container)return;
    container.scrollTop=0;
    const line=matchLine===null?null:container.querySelector(`[data-line="${matchLine}"]`);
    if(line)container.scrollTop=Math.max(0,line.getBoundingClientRect().top-container.getBoundingClientRect().top-container.clientHeight/2);
  },[page,matchLine]);
  if (error || decoded.error) return <p role="alert">{error || decoded.error}</p>;
  if (!result) return <PreviewSkeleton label="Loading text…" variant="code"/>;
  const code = lines.slice(page*pageSize,(page+1)*pageSize).join("\n");
  const language = languages[name.toLowerCase().split(".").pop()!];
  const search = () => {
    if (!query) return;
    const lower = decoded.text.toLowerCase(), needle = query.toLowerCase();
    let found = lower.indexOf(needle,match+1);
    if (found<0) found=lower.indexOf(needle);
    setMatch(found);
    if(found<0) setNotice("No matches in the loaded text.");
    else { const line=decoded.text.slice(0,found).split("\n").length; setPage(Math.floor((line-1)/pageSize)); setNotice(`Match on line ${line}.`); }
  };
  return <section className={styles.viewer} aria-label="Text file preview">
    <div className={styles.toolbar}>
      <label>Find<input value={query} onChange={e=>{setQuery(e.target.value);setMatch(-1);}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();search();}}} /></label>
      <button type="button" onClick={search} disabled={!query}>Find next</button>
      <button type="button" aria-pressed={wrap} onClick={()=>setWrap(v=>!v)}>Wrap: {wrap?"On":"Off"}</button>
      <button type="button" onClick={()=>{if(!navigator.clipboard){setNotice("Copy unavailable. Select and copy the text instead.");return;}void navigator.clipboard.writeText(decoded.text).then(()=>setNotice("Loaded text copied.")).catch(()=>setNotice("Copy unavailable. Select and copy the text instead."));}}>Copy text</button>
      <button type="button" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button>
      <span>Lines {page*pageSize+1}–{Math.min((page+1)*pageSize,lines.length)} / {lines.length}</span>
      <button type="button" disabled={page+1>=pages} onClick={()=>setPage(p=>p+1)}>Next</button>
    </div>
    {result.truncated?<p className={styles.notice}>Showing the first 1 MiB. Download for the complete file.</p>:null}
    <p className={styles.notice} role="status">{notice}</p>
    <div ref={scroll} className={styles.scroll} tabIndex={0} aria-label="File content">
      {decoded.text && language && code.length<=50_000 ? <Highlighter language={language} showLineNumbers startingLineNumber={page*pageSize+1} wrapLines lineProps={line=>({"data-line":line,style:{display:"block",background:line===matchLine?"var(--mv-accent-soft)":undefined}})} codeTagProps={{style:{whiteSpace:wrap?"pre-wrap":"pre"}}} useInlineStyles={false} className={`${styles.code} ${wrap?styles.wrap:""}`} lineNumberStyle={{color:"inherit",opacity:.65}}>{code}</Highlighter> : <pre className={`${styles.code} ${wrap?styles.wrap:""}`}>{code || "Empty file"}</pre>}
    </div>
  </section>;
}
