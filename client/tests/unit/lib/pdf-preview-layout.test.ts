import assert from "node:assert/strict";
import { test } from "node:test";
import { PDF_CSS_UNITS, pdfPreviewZoom } from "../../../lib/files/pdf-preview-layout";

test("PDF defaults fit the whole page in desktop, mobile and landscape viewports without enlarging small pages",()=>{
  const width=612*PDF_CSS_UNITS,height=792*PDF_CSS_UNITS;
  for(const [viewportWidth,viewportHeight] of [[1880,760],[340,500],[780,140]]){
    const scale=pdfPreviewZoom(width,height,viewportWidth,viewportHeight,"page",1);
    assert.ok(width*scale<=viewportWidth-24+.001);
    assert.ok(height*scale<=viewportHeight-24+.001);
    assert.ok(scale<=1);
  }
  assert.equal(pdfPreviewZoom(100,100,1880,760,"page",1),1);
});
test("PDF 100 percent stays the same size when expanded; explicit Fit width reports the real enlargement",()=>{
  for(const width of [340,1100,1880])assert.equal(pdfPreviewZoom(816,1056,width,760,"manual",1),1);
  const fitted=pdfPreviewZoom(816,1056,1880,760,"width",1);
  assert.ok(fitted>2);
  assert.equal(816*fitted,1856);
  assert.equal(pdfPreviewZoom(816,1056,1100,760,"manual",9),3);
  assert.equal(pdfPreviewZoom(816,1056,1100,760,"manual",.01),.25);
  assert.throws(()=>pdfPreviewZoom(0,1056,1100,760,"page",1));
});
