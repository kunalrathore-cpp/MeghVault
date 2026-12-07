import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { documentPreviewKind,decodePreviewText,fetchPreviewBytes } from "../../../lib/files/preview-policy";
import { prepareDocx } from "../../../lib/files/docx-document";
test("preview classification supports source/text and modern documents without claiming binary formats",()=>{
  for(const name of ["Projects.ts","main.JS","view.tsx","README",".gitignore","data.json","template.html","app.py",".env"])assert.equal(documentPreviewKind(name),"text");
  assert.equal(documentPreviewKind("report.docx"),"docx");assert.equal(documentPreviewKind("report.PDF"),"pdf");
  for(const name of ["old.doc","slides.pptx","archive.zip","app.exe","photo.png"])assert.equal(documentPreviewKind(name),null);
});
test("text decoding preserves code as text and rejects binary or invalid encodings",()=>{
  assert.equal(decodePreviewText(new TextEncoder().encode('<script>alert("hello")</script>')),'<script>alert("hello")</script>');
  assert.equal(decodePreviewText(new Uint8Array([255,254,65,0,66,0])),"AB");
  assert.throws(()=>decodePreviewText(new Uint8Array([65,0,66])),/binary/);
  assert.throws(()=>decodePreviewText(new Uint8Array([255,255])),/encoding/);
});
test("text previews cap streamed bytes even when the server ignores Range and closes its reader",async t=>{
  let cancelled=false;
  t.mock.method(globalThis,"fetch",async(_url:unknown,init?:RequestInit)=>{
    assert.equal(init?.credentials,"include");assert.equal(init?.cache,"no-store");assert.equal((init?.headers as Record<string,string>).Range,"bytes=0-4");
    return new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array([65,66,67]));c.enqueue(new Uint8Array([68,69,70]));},cancel(){cancelled=true;}}));
  });
  const result=await fetchPreviewBytes("https://api.example/file",4,new AbortController().signal,true);
  assert.equal(decodePreviewText(result.bytes),"ABCD");assert.equal(result.truncated,true);assert.equal(cancelled,true);
});
test("documents reject declared and streamed oversize content, and expired sessions",async t=>{
  let response=new Response("data",{headers:{"Content-Length":"100"}});
  t.mock.method(globalThis,"fetch",async()=>response);
  await assert.rejects(fetchPreviewBytes("/file",3,new AbortController().signal),/too large/);
  response=new Response("data");await assert.rejects(fetchPreviewBytes("/file",3,new AbortController().signal),/too large/);
  response=new Response("",{status:401});await assert.rejects(fetchPreviewBytes("/file",3,new AbortController().signal),/session expired/);
});
test("empty text files recover from an unsatisfiable range without dropping credentials",async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async(_url:unknown,init?:RequestInit)=>{
    assert.equal(init?.credentials,"include");
    return ++calls===1?new Response(null,{status:416}):new Response("");
  });
  const result=await fetchPreviewBytes("/empty",1024,new AbortController().signal,true);
  assert.equal(result.bytes.length,0);assert.equal(result.truncated,false);assert.equal(calls,2);
});
test("DOCX validates archive structure, caps real decompressed output and respects cancellation",async()=>{
  const empty=await new JSZip().file("other.txt","not a document").generateAsync({type:"uint8array"});
  await assert.rejects(prepareDocx(empty,new AbortController().signal),/not a supported/);
  const huge=await new JSZip().file("word/document.xml","x".repeat(33*1024*1024)).generateAsync({type:"uint8array",compression:"DEFLATE"});
  await assert.rejects(prepareDocx(huge,new AbortController().signal),/expands beyond/);
  const valid=await new JSZip().file("word/document.xml","<test/>").generateAsync({type:"uint8array"});
  const controller=new AbortController();controller.abort();await assert.rejects(prepareDocx(valid,controller.signal),{name:"AbortError"});
});
