/* global window, document, NodeFilter, ResizeObserver, requestAnimationFrame, cancelAnimationFrame */
// Trusted frame controller. Runs in an opaque-origin sandbox with no app storage access.
(() => {
  "use strict";
  // Fail closed if sandbox configuration ever grants a normal app origin.
  if (window.origin !== "null") return;
  const root = document.getElementById("mv-document");
  if (!root) return;
  const paper = root.querySelector(".docx-wrapper");
  if (!paper) return;
  const naturalWidth = Math.max(320, ...Array.from(root.querySelectorAll("section.docx"), page => page.getBoundingClientRect().width));
  let port, mode = "auto", view = "page", manualZoom = 1, scale = 1;
  let query = "", groups = [], active = -1, capped = false, frame = 0, lastWidth = 0;

  function report() {
    port?.postMessage({ type: "reader-state", zoom: scale, count: groups.length, active, capped, view, mode });
  }
  function layout(preserve = true) {
    const y = window.scrollY / scale;
    const width = document.documentElement.clientWidth;
    const fit = Math.max(.1, Math.min(3, width / (naturalWidth + 32)));
    scale = view === "reading" ? 1 : mode === "fit" ? fit : mode === "manual" ? manualZoom : Math.min(1, fit);
    document.documentElement.classList.toggle("mv-reading", view === "reading");
    paper.style.zoom = String(scale);
    paper.style.minWidth = `${width / scale}px`;
    if (preserve) window.scrollTo({ top: y * scale, behavior: "instant" });
    report();
  }
  function selectMatch(index) {
    if (!groups.length) { active = -1; report(); return; }
    groups[active]?.forEach(mark => mark.classList.remove("mv-current-match"));
    active = (index + groups.length) % groups.length;
    groups[active].forEach(mark => mark.classList.add("mv-current-match"));
    groups[active][0].scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    report();
  }
  function search(value) {
    if (value === query) return;
    query = value;
    root.querySelectorAll("mark[data-mv-search]").forEach(mark => mark.replaceWith(...mark.childNodes));
    root.normalize();
    groups = []; active = -1; capped = false;
    if (!query) { report(); return; }

    // Index text across formatting runs, with paragraph boundaries preserved.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) { return node.parentElement?.closest("style,script") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; },
    });
    const nodes = []; let text = "", previousBlock = null, node;
    while ((node = walker.nextNode())) {
      const block = node.parentElement?.closest("p,td,th,li,h1,h2,h3,h4,h5,h6");
      if (previousBlock && block !== previousBlock) text += "\n";
      previousBlock = block;
      nodes.push({ node, start: text.length, end: text.length + node.textContent.length });
      text += node.textContent;
    }
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "giu");
    const matches = []; let match;
    while ((match = regex.exec(text))) {
      if (matches.length === 1000) { capped = true; break; }
      matches.push({ start: match.index, end: match.index + match[0].length });
      groups.push([]);
    }
    let first = 0;
    for (const entry of nodes) {
      while (first < matches.length && matches[first].end <= entry.start) first++;
      if (first >= matches.length) break;
      if (matches[first].start >= entry.end) continue;
      const fragment = document.createDocumentFragment();
      const original = entry.node.textContent; let offset = 0;
      for (let i = first; i < matches.length && matches[i].start < entry.end; i++) {
        const start = Math.max(0, matches[i].start - entry.start);
        const end = Math.min(original.length, matches[i].end - entry.start);
        if (start > offset) fragment.append(document.createTextNode(original.slice(offset, start)));
        const mark = document.createElement("mark");
        mark.dataset.mvSearch = String(i); mark.textContent = original.slice(start, end);
        fragment.append(mark); groups[i].push(mark); offset = end;
      }
      if (offset < original.length) fragment.append(document.createTextNode(original.slice(offset)));
      entry.node.replaceWith(fragment);
    }
    if (groups.length) selectMatch(0); else report();
  }
  function connect(event) {
    if (event.source !== window.parent || event.data?.type !== "mv-reader-init" || !event.ports[0] || port) return;
    port = event.ports[0];
    if (["page", "reading"].includes(event.data.view)) view = event.data.view;
    if (["auto", "fit", "manual"].includes(event.data.mode)) mode = event.data.mode;
    if (typeof event.data.zoom === "number" && Number.isFinite(event.data.zoom)) manualZoom = Math.max(.25, Math.min(3, event.data.zoom));
    window.removeEventListener("message", connect);
    port.onmessage = ({ data }) => {
      if (data?.type === "set") {
        if (["auto", "fit", "manual"].includes(data.mode)) mode = data.mode;
        if (["page", "reading"].includes(data.view)) view = data.view;
        if (typeof data.zoom === "number" && Number.isFinite(data.zoom)) manualZoom = Math.max(.25, Math.min(3, data.zoom));
        layout();
        if (typeof data.query === "string") search(data.query.slice(0, 200));
      } else if (data?.type === "next") selectMatch(active + 1);
      else if (data?.type === "previous") selectMatch(active - 1);
    };
    port.start(); layout(false);
  }
  window.addEventListener("message", connect);
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") port?.postMessage({ type: "reader-escape" });
  });
  const observer = new ResizeObserver(() => {
    const width = document.documentElement.clientWidth;
    if (width === lastWidth) return;
    lastWidth = width; cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => layout());
  });
  observer.observe(document.documentElement);
  window.addEventListener("pagehide", () => { observer.disconnect(); cancelAnimationFrame(frame); port?.close(); }, { once: true });
})();
