export type PdfZoomMode = "page" | "width" | "manual";
export const PDF_CSS_UNITS = 96 / 72;

/** A zoom of 1 means 100% at 96 CSS pixels per inch, independent of the viewport. */
export function pdfPreviewZoom(pageWidth: number, pageHeight: number, viewportWidth: number, viewportHeight: number, mode: PdfZoomMode, manualZoom: number) {
  if (![pageWidth, pageHeight, viewportWidth, viewportHeight, manualZoom].every(value => Number.isFinite(value) && value > 0)) throw new Error("Invalid PDF preview dimensions");
  if (mode === "manual") return Math.max(.25, Math.min(3, manualZoom));
  const widthZoom = Math.max(1, viewportWidth - 24) / pageWidth;
  if (mode === "width") return widthZoom;
  return Math.min(1, widthZoom, Math.max(1, viewportHeight - 24) / pageHeight);
}
