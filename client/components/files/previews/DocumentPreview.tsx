import { Component, lazy, Suspense, type ReactNode } from "react";
import { documentPreviewKind } from "@/lib/files/preview-policy";
import { PreviewSkeleton } from "./PreviewSkeleton";
const TextPreview = lazy(() => import("./TextPreview"));
const DocxPreview = lazy(() => import("./DocxPreview"));
const PdfPreview = lazy(() => import("./PdfPreview"));
class ViewerBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<p role="alert">The viewer could not load. Close and reopen the preview, or download the file.</p>:this.props.children;}
}
export function DocumentPreview({ url, name }: { url: string; name: string }) {
  const kind = documentPreviewKind(name);
  const Viewer = kind === "text" ? TextPreview : kind === "docx" ? DocxPreview : PdfPreview;
  return <ViewerBoundary key={`${url}:${name}`}><Suspense fallback={<PreviewSkeleton label="Loading viewer…" variant={kind==="text"?"code":"document"}/>}><Viewer url={url} name={name} /></Suspense></ViewerBoundary>;
}
