import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parseDocxReaderState } from "../../../lib/files/docx-reader-state";

// The existing client test command runs from server, which already owns jsdom.
const { JSDOM } = createRequire(new URL("../../../../server/package.json", import.meta.url))("jsdom");
type FrameState = { type: string; zoom: number; count: number; active: number; capped: boolean };
async function controllerHarness(content: string) {
  const dom = new JSDOM(`<div id="mv-document"><div class="docx-wrapper"><section class="docx">${content}</section></div></div>`, { runScripts: "outside-only", url: "https://app.example" });
  dom.window.origin = "null";
  const states: FrameState[] = [];
  const port = { onmessage: null as ((event: {data:unknown})=>void) | null, postMessage(data: FrameState) { states.push(data); }, start() {}, close() {} };
  let connect: ((event:{source:unknown;data:unknown;ports:unknown[]})=>void) | undefined;
  dom.window.addEventListener = (type: string, callback: typeof connect) => { if (type === "message") connect = callback; };
  dom.window.ResizeObserver = class { observe() {} disconnect() {} };
  dom.window.requestAnimationFrame = () => 0;
  dom.window.cancelAnimationFrame = () => {};
  dom.window.scrollTo = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  Object.defineProperty(dom.window.document.documentElement,"clientWidth",{value:1000,configurable:true});
  dom.window.document.querySelector("section").getBoundingClientRect = () => ({width:800});
  const source = await readFile(new URL("../../../components/files/previews/docx-reader-controller.js",import.meta.url),"utf8");
  dom.window.eval(source);
  connect!({source:{},data:{type:"mv-reader-init"},ports:[port]});
  assert.equal(port.onmessage,null,"other windows must not acquire the reader port");
  connect!({source:dom.window.parent,data:{type:"mv-reader-init"},ports:[port]});
  return { dom, states, send(data: unknown) { port.onmessage!({data}); }, close() { dom.window.close(); } };
}

test("reader state rejects invalid or unbounded frame messages",()=>{
  const valid={type:"reader-state",zoom:1,count:2,active:0,capped:false};
  assert.deepEqual(parseDocxReaderState(valid),{zoom:1,count:2,active:0,capped:false});
  for(const value of [null,{}, {...valid,zoom:Infinity},{...valid,zoom:4},{...valid,count:1001},{...valid,active:2},{...valid,count:0,active:0},{...valid,active:-1},{...valid,capped:"false"}])assert.equal(parseDocxReaderState(value),null);
});
test("DOCX search crosses formatting runs, highlights literal matches and navigates without replacing the document",async()=>{
  const h=await controllerHarness('<p>Operating <b>Systems</b> first.</p><p>Operating Systems second. Literal .* text.</p>');
  try {
    const original=h.dom.window.document.getElementById("mv-document").textContent;
    h.send({type:"set",query:"operating systems"});
    assert.equal(h.states.at(-1)!.count,2);
    assert.equal(h.states.at(-1)!.active,0);
    assert.equal(h.dom.window.document.querySelectorAll("mark.mv-current-match").length,2,"one match can span multiple formatting runs");
    h.send({type:"next"});assert.equal(h.states.at(-1)!.active,1);
    h.send({type:"next"});assert.equal(h.states.at(-1)!.active,0);
    h.send({type:"previous"});assert.equal(h.states.at(-1)!.active,1);
    h.send({type:"set",query:".*"});assert.equal(h.states.at(-1)!.count,1);
    h.send({type:"set",query:""});assert.equal(h.states.at(-1)!.count,0);
    assert.equal(h.dom.window.document.querySelectorAll("mark").length,0);
    assert.equal(h.dom.window.document.getElementById("mv-document").textContent,original);
  } finally { h.close(); }
});
test("DOCX fit uses available width, caps large searches and does not accept invalid zoom",async()=>{
  const h=await controllerHarness(`<p>${"match ".repeat(1200)}</p>`);
  try {
    h.send({type:"set",mode:"fit",query:"match"});
    assert.ok(Math.abs(h.states.at(-1)!.zoom-1000/832)<.001);
    assert.equal(h.states.at(-1)!.count,1000);assert.equal(h.states.at(-1)!.capped,true);
    h.send({type:"set",mode:"manual",zoom:100});assert.equal(h.states.at(-1)!.zoom,3);
    h.send({type:"set",mode:"manual",zoom:NaN});assert.equal(h.states.at(-1)!.zoom,3);
    h.send({type:"set",view:"reading"});assert.equal(h.states.at(-1)!.zoom,1);
  } finally { h.close(); }
});
test("DOCX HTML keeps only the exact trusted controller and strips document scripts and links",async t=>{
  const dom=new JSDOM("",{url:"https://app.example"});
  const previous=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{value:dom.window,configurable:true});
  t.after(()=>{if(previous)Object.defineProperty(globalThis,"window",previous);else Reflect.deleteProperty(globalThis,"window");dom.window.close();});
  const {docxPreviewHtml}=await import("../../../lib/files/docx-document");
  const body=dom.window.document.createElement("div"),styles=dom.window.document.createElement("div");
  body.innerHTML='<p onclick="alert(1)">Safe text</p><script>alert(1)</script><a href="javascript:alert(1)">Link</a><iframe src="https://evil.example"></iframe>';
  styles.innerHTML='<style>.docx{color:red}</style>';
  const output=docxPreviewHtml(body,styles,"/assets/reader.js");
  const rendered=new JSDOM(output);
  assert.equal(rendered.window.document.querySelectorAll("script").length,1);
  assert.equal(rendered.window.document.querySelector("script").getAttribute("src"),"https://app.example/assets/reader.js");
  assert.ok(!rendered.window.document.querySelector("[onclick],a[href],iframe"));
  assert.match(output,/script-src https:\/\/app.example\/assets\/reader.js;/);
  assert.match(output,/connect-src 'none'/);
  assert.throws(()=>docxPreviewHtml(body,styles,"https://evil.example/controller.js"),/same-origin/);
  rendered.window.close();
});
