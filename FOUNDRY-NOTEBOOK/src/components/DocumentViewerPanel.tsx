import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FilePlus2,
  Files,
  FolderUp,
  Link2,
  Maximize2,
  Minimize2,
  PanelLeft,
  Search,
  Volume2,
  X,
} from "lucide-react";
import type { KBFile } from "@/lib/knowledgeBase";
import { getKbBinary } from "@/lib/kbBinaryStore";
import {
  clampViewerWidth,
  docxText,
  exportFileCopy,
  loadPdfJs,
  safeExternalUrl,
} from "@/lib/axistratumViewer";
import type { ActiveSpeechRange } from "@/lib/speechEngine";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type PdfDocProxy = import("pdfjs-dist").PDFDocumentProxy;

type PdfLinkHit = {
  page: number;
  url: string;
};

type PdfMatchRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type PdfLinkRect = {
  url: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

type PdfTextSpan = {
  str: string;
  left: number;
  top: number;
  fontSize: number;
};

export type ReadableDocumentInfo = {
  kbFileId: string;
  fileName: string;
  paragraphs: string[];
};

function splitReadableParagraphs(raw: string): string[] {
  const clean = raw.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const blocks = clean
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, " ").trim())
    .filter(Boolean);
  if (blocks.length > 0) return blocks;
  return clean
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/* -------------------- Ported axRenderPDF Component -------------------- */
function AxPdfRenderer({
  file,
  onChangePdfPage,
  onExtractedParagraphs,
  commonToolbarButtons,
}: {
  file: KBFile;
  onChangePdfPage: (fileId: string, page: number) => void;
  onExtractedParagraphs?: (paragraphs: string[]) => void;
  commonToolbarButtons: React.ReactNode;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const thumbsHostRef = useRef<HTMLDivElement | null>(null);
  const seqRef = useRef(0);
  const thumbBuiltRef = useRef<string | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PdfDocProxy | null>(null);
  const [page, setPage] = useState<number>(
    file.lastPdfPage && file.lastPdfPage >= 1 ? file.lastPdfPage : 1,
  );
  const [numPages, setNumPages] = useState<number>(0);
  const [scale, setScale] = useState<number>(1);
  const [fitToWidth, setFitToWidth] = useState<boolean>(true);
  const [showThumbs, setShowThumbs] = useState<boolean>(false);
  const [showLinks, setShowLinks] = useState<boolean>(false);
  const [pdfLinks, setPdfLinks] = useState<PdfLinkHit[]>([]);
  const [linksLoading, setLinksLoading] = useState<boolean>(false);
  const [searchInput, setSearchInput] = useState<string>("");
  const [activeMatch, setActiveMatch] = useState<string>("");
  const [statusText, setStatusText] = useState<string>("Loading PDF engine…");
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number }>({ w: 612, h: 792 });
  const [linkOverlays, setLinkOverlays] = useState<PdfLinkRect[]>([]);
  const [matchOverlays, setMatchOverlays] = useState<PdfMatchRect[]>([]);
  const [textSpans, setTextSpans] = useState<PdfTextSpan[]>([]);
  const [stageWidthTick, setStageWidthTick] = useState(0);

  // Sync page when switching files
  useEffect(() => {
    setPage(file.lastPdfPage && file.lastPdfPage >= 1 ? file.lastPdfPage : 1);
    setActiveMatch("");
    setSearchInput("");
    setShowLinks(false);
    setPdfLinks([]);
    thumbBuiltRef.current = null;
  }, [file.id]);

  // Load PDF binary from IndexedDB + pdfjs-dist
  useEffect(() => {
    let cancelled = false;
    let docInstance: PdfDocProxy | null = null;
    let objectUrl: string | null = null;

    setPdfDoc(null);
    setFallbackUrl(null);
    setNumPages(0);
    setStatusText("Loading PDF document…");

    (async () => {
      const blob = await getKbBinary(file.id);
      if (cancelled) return;
      if (!blob) {
        setStatusText("PDF binary not found in local storage.");
        return;
      }

      try {
        const pdfjs = await loadPdfJs();
        if (cancelled) return;
        const buf = await blob.arrayBuffer();
        if (cancelled) return;
        const task = pdfjs.getDocument({ data: new Uint8Array(buf) });
        docInstance = await task.promise;
        if (cancelled) {
          await (docInstance as { destroy?: () => Promise<void> }).destroy?.();
          return;
        }
        setPdfDoc(docInstance);
        setNumPages(docInstance.numPages);
        const clampedPage = Math.max(1, Math.min(docInstance.numPages, file.lastPdfPage || 1));
        setPage(clampedPage);
        setStatusText(
          `Loaded ${docInstance.numPages} page${docInstance.numPages === 1 ? "" : "s"}`,
        );
      } catch (err) {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setFallbackUrl(objectUrl);
        setStatusText(
          `Using browser PDF fallback (${err instanceof Error ? err.message : "engine unavailable"})`,
        );
      }
    })();

    return () => {
      cancelled = true;
      if (docInstance) {
        void (docInstance as { destroy?: () => Promise<void> }).destroy?.();
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [file.id]);

  // ResizeObserver for Fit-to-Width matching AXISTRATUM's observer.observe(stage)
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(() => {
      setStageWidthTick((t) => t + 1);
    });
    obs.observe(stage);
    return () => obs.disconnect();
  }, []);

  // Render active page to canvas
  useEffect(() => {
    if (!pdfDoc || !stageRef.current || !canvasHostRef.current) return;
    const seq = ++seqRef.current;
    let cancelled = false;

    (async () => {
      try {
        const pg = await pdfDoc.getPage(page);
        if (cancelled || seq !== seqRef.current) return;

        const base = pg.getViewport({ scale: 1 });
        const stageW = stageRef.current?.clientWidth ?? 560;
        const computedScale = fitToWidth ? Math.max(0.25, (stageW - 32) / base.width) : scale;
        if (fitToWidth && Math.abs(computedScale - scale) > 0.005) {
          setScale(computedScale);
        }

        const vp = pg.getViewport({ scale: computedScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(vp.width * dpr);
        canvas.height = Math.ceil(vp.height * dpr);
        canvas.style.width = `${vp.width}px`;
        canvas.style.height = `${vp.height}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        await pg.render({
          canvas,
          canvasContext: ctx,
          viewport: vp,
          transform: [dpr, 0, 0, dpr, 0, 0],
        }).promise;
        if (cancelled || seq !== seqRef.current) return;

        canvasHostRef.current?.replaceChildren(canvas);
        setPageSize({ w: vp.width, h: vp.height });
        onChangePdfPage(file.id, page);
        setStatusText(
          `Page ${page} of ${pdfDoc.numPages} · ${fitToWidth ? "Fit to width" : "Manual zoom"}`,
        );

        // Link annotations
        const anns = await pg.getAnnotations();
        if (cancelled || seq !== seqRef.current) return;
        const nextLinks: PdfLinkRect[] = [];
        for (const a of anns as Array<{ url?: string; rect?: number[] }>) {
          if (!a.url || !safeExternalUrl(a.url) || !a.rect || a.rect.length < 4) continue;
          const p1 = vp.convertToViewportPoint(a.rect[0]!, a.rect[1]!);
          const p2 = vp.convertToViewportPoint(a.rect[2]!, a.rect[3]!);
          nextLinks.push({
            url: a.url,
            left: Math.min(p1[0]!, p2[0]!),
            top: Math.min(p1[1]!, p2[1]!),
            width: Math.abs(p2[0]! - p1[0]!),
            height: Math.abs(p2[1]! - p1[1]!),
          });
        }
        setLinkOverlays(nextLinks);

        // Extract text layer spans & readable paragraphs (+ search highlights)
        const pdfjs = await loadPdfJs();
        const textContent = await pg.getTextContent();
        if (cancelled || seq !== seqRef.current) return;

        const nextSpans: PdfTextSpan[] = [];
        const nextMatches: PdfMatchRect[] = [];
        const rawLines: string[] = [];
        let currentLine = "";
        let lastY: number | null = null;

        for (const item of textContent.items as Array<{
          str?: string;
          transform?: number[];
          width?: number;
          hasEOL?: boolean;
        }>) {
          if (!item.str || !item.transform) continue;
          const t = pdfjs.Util.transform(vp.transform, item.transform);
          const fontSize = Math.max(8, Math.abs(t[3]!) || Math.abs(t[0]!) || 12);
          const topPx = t[5]! - fontSize * 0.85;
          const leftPx = t[4]!;

          if (item.str.trim()) {
            nextSpans.push({
              str: item.str,
              left: leftPx,
              top: topPx,
              fontSize,
            });
          }

          if (lastY !== null && Math.abs(t[5]! - lastY) > fontSize * 1.4 && currentLine.trim()) {
            rawLines.push(currentLine.trim());
            currentLine = "";
          }
          currentLine += (currentLine ? " " : "") + item.str;
          lastY = t[5]!;
          if (item.hasEOL && currentLine.trim()) {
            rawLines.push(currentLine.trim());
            currentLine = "";
          }

          if (activeMatch && item.str.toLowerCase().includes(activeMatch)) {
            nextMatches.push({
              left: leftPx,
              top: t[5]! - Math.abs(t[3]!),
              width: (item.width ?? 24) * computedScale,
              height: Math.max(8, Math.abs(t[3]!)),
            });
          }
        }
        if (currentLine.trim()) rawLines.push(currentLine.trim());
        setTextSpans(nextSpans);
        setMatchOverlays(nextMatches);
        onExtractedParagraphs?.(rawLines);
      } catch (err) {
        if (!cancelled && seq === seqRef.current) {
          setStatusText(
            `Page rendering failed: ${err instanceof Error ? err.message : "unknown error"}`,
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, page, scale, fitToWidth, activeMatch, stageWidthTick, file.id]);

  // Build thumbnails lazily when Pages sidebar is opened
  useEffect(() => {
    if (!showThumbs || !pdfDoc || !thumbsHostRef.current) return;
    const key = `${file.id}-${pdfDoc.numPages}`;
    if (thumbBuiltRef.current === key) return;
    thumbBuiltRef.current = key;

    let cancelled = false;
    const host = thumbsHostRef.current;
    host.replaceChildren();

    (async () => {
      for (let i = 1; i <= pdfDoc.numPages && !cancelled; i++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset["page"] = String(i);
        btn.className = `w-full mb-2 p-1 rounded border text-[10px] text-center transition-colors ${
          i === page
            ? "border-primary bg-primary/20 text-foreground"
            : "border-border/70 bg-background/50 text-muted-foreground hover:border-foreground/40"
        }`;
        btn.onclick = () => goToPage(i);
        const label = document.createElement("div");
        label.textContent = String(i);
        label.className = "mt-1 font-mono tabular-nums";
        btn.append(label);
        host.append(btn);

        try {
          const p = await pdfDoc.getPage(i);
          if (cancelled) return;
          const v = p.getViewport({ scale: 1 });
          const vp = p.getViewport({ scale: 68 / v.width });
          const c = document.createElement("canvas");
          c.width = Math.ceil(vp.width);
          c.height = Math.ceil(vp.height);
          c.className = "w-full h-auto block rounded-sm bg-white";
          const ctx = c.getContext("2d");
          if (ctx) {
            await p.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
            btn.prepend(c);
          }
        } catch {
          // Ignore single thumbnail error
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [showThumbs, pdfDoc, file.id]);

  // Sync active thumbnail highlight on page change
  useEffect(() => {
    if (!thumbsHostRef.current) return;
    const buttons = thumbsHostRef.current.querySelectorAll("button[data-page]");
    buttons.forEach((b) => {
      const pNum = Number((b as HTMLButtonElement).dataset["page"]);
      b.classList.toggle("border-primary", pNum === page);
      b.classList.toggle("bg-primary/20", pNum === page);
      b.classList.toggle("text-foreground", pNum === page);
    });
  }, [page]);

  const goToPage = (target: number) => {
    if (!pdfDoc) return;
    const clamped = Math.max(1, Math.min(pdfDoc.numPages, target));
    setPage(clamped);
    if (stageRef.current) stageRef.current.scrollTop = 0;
  };

  const scanPdfLinks = async () => {
    const next = !showLinks;
    setShowLinks(next);
    if (!next || !pdfDoc) return;
    setLinksLoading(true);
    const hits: PdfLinkHit[] = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const pg = await pdfDoc.getPage(i);
      const anns = await pg.getAnnotations();
      for (const a of anns as Array<{ url?: string }>) {
        if (a.url && safeExternalUrl(a.url)) {
          hits.push({ page: i, url: a.url });
        }
      }
    }
    setPdfLinks(hits);
    setLinksLoading(false);
  };

  const findInPdf = async () => {
    const needle = searchInput.trim().toLowerCase();
    setActiveMatch(needle);
    if (!needle || !pdfDoc) return;
    setStatusText("Searching PDF…");
    for (let j = 0; j < pdfDoc.numPages; j++) {
      const idx = ((page - 1 + j) % pdfDoc.numPages) + 1;
      const pg = await pdfDoc.getPage(idx);
      const text = await pg.getTextContent();
      const joined = (text.items as Array<{ str?: string }>)
        .map((x) => x.str ?? "")
        .join(" ")
        .toLowerCase();
      if (joined.includes(needle)) {
        goToPage(idx);
        return;
      }
    }
    setStatusText("No text match found. Scanned PDFs may require OCR.");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#151619] text-neutral-100">
      {/* Ported .pdf-tools toolbar */}
      <div className="mx-1.5 mt-1.5 mb-2 flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-neutral-600/70 bg-gradient-to-b from-[#3b3d42] to-[#24262b] px-2 py-1.5 text-[11px] shadow">
        {commonToolbarButtons}

        <div className="mx-0.5 h-4 w-px shrink-0 bg-neutral-600" />

        <button
          type="button"
          disabled={!pdfDoc}
          onClick={() => setShowThumbs((v) => !v)}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 disabled:opacity-40 ${
            showThumbs
              ? "border-primary bg-primary/25 text-white"
              : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
          }`}
          title="Toggle page thumbnails"
        >
          <PanelLeft className="h-3 w-3" />
          <span>Pages</span>
        </button>

        <button
          type="button"
          disabled={!pdfDoc || page <= 1}
          onClick={() => goToPage(page - 1)}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-1.5 py-1 hover:bg-neutral-600 disabled:opacity-40"
          title="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="px-1 font-mono tabular-nums text-neutral-200">
          {numPages > 0 ? `${page} / ${numPages}` : "— / —"}
        </span>
        <button
          type="button"
          disabled={!pdfDoc || page >= numPages}
          onClick={() => goToPage(page + 1)}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-1.5 py-1 hover:bg-neutral-600 disabled:opacity-40"
          title="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={!pdfDoc}
          onClick={() => {
            setFitToWidth(false);
            setScale((s) => Math.max(0.2, s / 1.2));
          }}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 font-mono hover:bg-neutral-600 disabled:opacity-40"
          title="Zoom out"
        >
          −
        </button>
        <span className="min-w-[40px] text-center font-mono tabular-nums text-neutral-200">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          disabled={!pdfDoc}
          onClick={() => {
            setFitToWidth(false);
            setScale((s) => Math.min(5, s * 1.2));
          }}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 font-mono hover:bg-neutral-600 disabled:opacity-40"
          title="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          disabled={!pdfDoc}
          onClick={() => setFitToWidth(true)}
          className={`rounded-md border px-2 py-1 disabled:opacity-40 ${
            fitToWidth
              ? "border-primary bg-primary/25 text-white"
              : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
          }`}
        >
          Fit
        </button>

        <button
          type="button"
          disabled={!pdfDoc}
          onClick={() => void scanPdfLinks()}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 disabled:opacity-40 ${
            showLinks
              ? "border-primary bg-primary/25 text-white"
              : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
          }`}
        >
          <Link2 className="h-3 w-3" />
          <span>PDF Links</span>
        </button>

        <div className="flex items-center gap-1 rounded-md border border-neutral-600 bg-[#292b30] px-2 py-0.5">
          <Search className="h-3 w-3 text-neutral-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void findInPdf();
            }}
            placeholder="Find text…"
            aria-label="Find text in PDF"
            className="w-24 bg-transparent text-[11px] text-neutral-100 outline-none placeholder:text-neutral-400"
          />
        </div>
        <button
          type="button"
          disabled={!pdfDoc}
          onClick={() => void findInPdf()}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 hover:bg-neutral-600 disabled:opacity-40"
        >
          Find
        </button>
      </div>

      {/* Main PDF stage + thumbnails + links drawer */}
      <div className="relative flex min-h-0 min-w-0 flex-1">
        {showThumbs && (
          <nav
            ref={thumbsHostRef}
            aria-label="PDF page thumbnails"
            className="w-24 shrink-0 overflow-y-auto border-r border-neutral-700 bg-[#202227] p-2"
          />
        )}

        <div
          ref={stageRef}
          className="min-w-0 flex-1 overflow-auto bg-[#151619] px-3 pt-2 pb-8 text-center"
        >
          {fallbackUrl ? (
            <iframe
              title={file.name}
              src={`${fallbackUrl}#view=FitH`}
              className="h-full min-h-[400px] w-full border-0 bg-white"
            />
          ) : (
            <div
              style={{ width: `${pageSize.w}px`, height: `${pageSize.h}px` }}
              className="relative inline-block bg-white align-top shadow-2xl"
            >
              <div ref={canvasHostRef} />
              {/* Selectable & accessible PDF text layer */}
              <div
                data-doc-viewer-text="true"
                data-kb-file-id={file.id}
                data-kb-file-name={file.name}
                aria-label="Selectable PDF page text"
                className="pointer-events-auto absolute inset-0 overflow-hidden text-left select-text"
              >
                {textSpans.map((sp, idx) => (
                  <span
                    key={`tx-${idx}`}
                    style={{
                      left: `${sp.left}px`,
                      top: `${sp.top}px`,
                      fontSize: `${sp.fontSize}px`,
                      lineHeight: 1,
                    }}
                    className="absolute whitespace-pre font-sans text-transparent selection:bg-sky-400/35"
                  >
                    {sp.str}
                  </span>
                ))}
              </div>
              {linkOverlays.map((lnk, idx) => (
                <a
                  key={`link-${idx}`}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={lnk.url}
                  style={{
                    left: `${lnk.left}px`,
                    top: `${lnk.top}px`,
                    width: `${lnk.width}px`,
                    height: `${lnk.height}px`,
                  }}
                  className="absolute border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20"
                />
              ))}
              {matchOverlays.map((m, idx) => (
                <span
                  key={`match-${idx}`}
                  style={{
                    left: `${m.left}px`,
                    top: `${m.top}px`,
                    width: `${m.width}px`,
                    height: `${m.height}px`,
                  }}
                  className="pointer-events-none absolute bg-amber-300/45"
                />
              ))}
            </div>
          )}
        </div>

        {showLinks && (
          <aside className="absolute top-0 right-0 bottom-0 z-10 w-72 overflow-y-auto border-l border-neutral-700 bg-[#202227] p-3 text-left text-xs shadow-2xl">
            <div className="mb-2 flex items-center justify-between border-b border-neutral-700 pb-2">
              <span className="font-semibold text-neutral-100">Detected PDF Links</span>
              <button
                type="button"
                onClick={() => setShowLinks(false)}
                className="rounded p-0.5 text-neutral-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {linksLoading ? (
              <p className="text-neutral-400">Scanning PDF annotations…</p>
            ) : pdfLinks.length === 0 ? (
              <p className="text-neutral-400">No external link annotations found.</p>
            ) : (
              <div className="space-y-3">
                {pdfLinks.map((hit, i) => (
                  <div key={`${hit.url}-${i}`} className="border-b border-neutral-700/70 pb-2.5">
                    <a
                      href={hit.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-1 break-all text-blue-400 underline hover:text-blue-300"
                    >
                      <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>
                        Page {hit.page} · {hit.url}
                      </span>
                    </a>
                    <button
                      type="button"
                      onClick={() => goToPage(hit.page)}
                      className="mt-1.5 rounded border border-neutral-600 bg-neutral-700/60 px-2 py-0.5 text-[11px] text-neutral-200 hover:bg-neutral-600"
                    >
                      Go to page {hit.page}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Ported .pdf-status bar */}
      <div
        role="status"
        className="shrink-0 border-t border-neutral-800 bg-[#202125] px-3 py-1.5 text-[11px] text-neutral-400"
      >
        {statusText}
      </div>
    </div>
  );
}

/* -------------------- Image Viewer Extension -------------------- */
function AxImageViewer({
  file,
  commonToolbarButtons,
}: {
  file: KBFile;
  commonToolbarButtons: React.ReactNode;
}) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(100);
  const [fit, setFit] = useState<boolean>(true);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    void getKbBinary(file.id).then((blob) => {
      if (!active || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setImgUrl(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [file.id, file.updatedAt]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#151619] text-neutral-100">
      <div className="mx-1.5 mt-1.5 mb-2 flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-neutral-600/70 bg-gradient-to-b from-[#3b3d42] to-[#24262b] px-2 py-1.5 text-[11px] shadow">
        {commonToolbarButtons}
        <div className="mx-0.5 h-4 w-px shrink-0 bg-neutral-600" />
        <button
          type="button"
          onClick={() => {
            setFit(false);
            setZoom((z) => Math.max(20, z - 20));
          }}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 font-mono hover:bg-neutral-600"
        >
          −
        </button>
        <span className="min-w-[42px] text-center font-mono tabular-nums">
          {fit ? "Fit" : `${zoom}%`}
        </span>
        <button
          type="button"
          onClick={() => {
            setFit(false);
            setZoom((z) => Math.min(400, z + 20));
          }}
          className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 font-mono hover:bg-neutral-600"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => {
            setFit(true);
            setZoom(100);
          }}
          className={`rounded-md border px-2 py-1 ${
            fit
              ? "border-primary bg-primary/25 text-white"
              : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
          }`}
        >
          Fit
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6">
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={file.name}
            onLoad={(e) =>
              setDims({
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              })
            }
            style={fit ? undefined : { width: `${zoom}%`, maxWidth: "none" }}
            className={
              fit
                ? "max-h-full max-w-full rounded border border-neutral-700 object-contain"
                : "rounded border border-neutral-700"
            }
          />
        ) : (
          <p className="text-xs text-neutral-400">Loading image asset…</p>
        )}
      </div>

      <div className="shrink-0 border-t border-neutral-800 bg-[#202125] px-3 py-1.5 text-[11px] text-neutral-400 tabular-nums">
        Image viewer · {file.ext} · {file.sizeLabel}
        {dims ? ` · ${dims.w} × ${dims.h}px` : ""}
      </div>
    </div>
  );
}

/* -------------------- Main Ported AXISTRATUM Split Viewer -------------------- */
export function DocumentViewerPanel({
  open,
  width,
  maximized,
  files,
  openFileIds,
  activeFileId,
  onResizeWidth,
  onToggleMaximize,
  onCloseViewer,
  onSelectOpenFile,
  onCloseOpenFile,
  onUploadFiles,
  onCreateTextNote,
  onSaveTextEdits,
  onChangePdfPage,
  onReadableDocumentChange,
  onReadDocumentAloud,
  activeSpeechRange,
}: {
  open: boolean;
  width: number;
  maximized: boolean;
  files: KBFile[];
  openFileIds: string[];
  activeFileId: string | null;
  onResizeWidth: (nextWidth: number) => void;
  onToggleMaximize: () => void;
  onCloseViewer: () => void;
  onSelectOpenFile: (fileId: string) => void;
  onCloseOpenFile: (fileId: string) => void;
  onUploadFiles: (fileList: File[]) => void;
  onCreateTextNote: (fileName: string) => void;
  onSaveTextEdits: (fileId: string, nextText: string, commitToMain?: boolean) => void;
  onChangePdfPage: (fileId: string, page: number) => void;
  onReadableDocumentChange?: (doc: ReadableDocumentInfo | null) => void;
  onReadDocumentAloud?: () => void;
  activeSpeechRange?: ActiveSpeechRange | null;
}) {
  const [libraryDrawerOpen, setLibraryDrawerOpen] = useState(false);
  const [newNoteMode, setNewNoteMode] = useState(false);
  const [newNoteName, setNewNoteName] = useState("study-note.md");
  const [textViewMode, setTextViewMode] = useState<"edit" | "rendered" | "raw">("rendered");
  const [docxExtracted, setDocxExtracted] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string>("");
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const openFiles = openFileIds
    .map((id) => files.find((f) => f.id === id))
    .filter((f): f is KBFile => Boolean(f));
  const activeFile = files.find((f) => f.id === activeFileId) ?? openFiles[0] ?? null;

  // Set sensible default mode when switching files
  useEffect(() => {
    if (!activeFile) return;
    if (activeFile.kind === "markdown") {
      setTextViewMode("rendered");
    } else if (activeFile.kind === "text") {
      setTextViewMode("edit");
    }
    setDocxExtracted(null);
    setStatusNotice("");
    if (activeFile.kind === "docx") {
      if (activeFile.textContent !== undefined) {
        setDocxExtracted(activeFile.textContent);
      } else {
        void getKbBinary(activeFile.id).then(async (blob) => {
          if (!blob) {
            setDocxExtracted("DOCX file binary unavailable.");
            return;
          }
          try {
            const text = await docxText(blob);
            setDocxExtracted(text || "(Empty DOCX document)");
          } catch (err) {
            setDocxExtracted(
              `DOCX preview unavailable: ${err instanceof Error ? err.message : "parse error"}`,
            );
          }
        });
      }
    }
  }, [activeFile?.id]);

  // Publish extracted readable paragraphs for Speech Synthesis when DOCX, Markdown, or Text is active
  const currentActiveText = activeFile
    ? (activeFile.editedTextContent ?? activeFile.textContent ?? "")
    : "";

  useEffect(() => {
    if (!open || !activeFile) {
      onReadableDocumentChange?.(null);
      return;
    }
    if (activeFile.kind === "pdf" || activeFile.kind === "image") {
      return;
    }
    if (activeFile.kind === "docx") {
      const paras = docxExtracted ? splitReadableParagraphs(docxExtracted) : [];
      onReadableDocumentChange?.({
        kbFileId: activeFile.id,
        fileName: activeFile.name,
        paragraphs: paras,
      });
      return;
    }
    onReadableDocumentChange?.({
      kbFileId: activeFile.id,
      fileName: activeFile.name,
      paragraphs: splitReadableParagraphs(currentActiveText),
    });
  }, [open, activeFile?.id, activeFile?.kind, activeFile?.name, docxExtracted, currentActiveText]);

  // Escape key closes viewer when open (ported from AXISTRATUM)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && maximized) {
        onToggleMaximize();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, maximized, onToggleMaximize]);

  const startDividerResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);

      const onMove = (ev: PointerEvent) => {
        const nextW = clampViewerWidth(window.innerWidth - ev.clientX, window.innerWidth);
        onResizeWidth(nextW);
      };

      const onUp = (ev: PointerEvent) => {
        if (target.hasPointerCapture(ev.pointerId)) {
          target.releasePointerCapture(ev.pointerId);
        }
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [onResizeWidth],
  );

  const handleSaveCopy = async () => {
    if (!activeFile) return;
    if (activeFile.kind === "markdown" || activeFile.kind === "text") {
      const content = activeFile.editedTextContent ?? activeFile.textContent ?? "";
      const copyName =
        activeFile.editedTextContent !== undefined &&
        activeFile.editedTextContent !== activeFile.textContent
          ? activeFile.name.replace(/(\.[^.]+)$/, "-edited$1")
          : activeFile.name;
      exportFileCopy(copyName, content, activeFile.mimeType || "text/plain;charset=utf-8");
      setStatusNotice("Exported edited copy. Original record retained.");
      return;
    }

    const blob = await getKbBinary(activeFile.id);
    if (blob) {
      exportFileCopy(activeFile.name, blob, activeFile.mimeType);
      setStatusNotice("Original document copy downloaded.");
    } else if (activeFile.textContent) {
      exportFileCopy(`${activeFile.name}.txt`, activeFile.textContent);
      setStatusNotice("Extracted text copy downloaded.");
    }
  };

  if (!open) return null;

  const isDirty = Boolean(
    activeFile &&
    activeFile.editedTextContent !== undefined &&
    activeFile.editedTextContent !== (activeFile.textContent ?? ""),
  );

  const commonToolbarButtons = (
    <>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex items-center gap-1 rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 hover:bg-neutral-600"
        title="Open local files"
      >
        <FolderUp className="h-3 w-3" />
        <span>Open</span>
      </button>
      <button
        type="button"
        onClick={() => setLibraryDrawerOpen((v) => !v)}
        className={`flex items-center gap-1 rounded-md border px-2 py-1 ${
          libraryDrawerOpen
            ? "border-primary bg-primary/25 text-white"
            : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
        }`}
        title="Open files tray"
      >
        <Files className="h-3 w-3" />
        <span>Files ({openFiles.length})</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setLibraryDrawerOpen(true);
          setNewNoteMode(true);
        }}
        className="flex items-center gap-1 rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 hover:bg-neutral-600"
        title="New Markdown or text note"
      >
        <FilePlus2 className="h-3 w-3" />
        <span>New text</span>
      </button>
      {onReadDocumentAloud && activeFile && activeFile.kind !== "image" && (
        <button
          type="button"
          onClick={onReadDocumentAloud}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 ${
            activeSpeechRange?.kbFileId === activeFile.id
              ? "border-sky-400/70 bg-sky-500/20 text-sky-200"
              : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
          }`}
          title="Read document aloud"
        >
          <Volume2 className="h-3 w-3 text-sky-400" />
          <span>Read aloud</span>
        </button>
      )}
    </>
  );

  const currentTextValue = activeFile
    ? (activeFile.editedTextContent ?? activeFile.textContent ?? "")
    : "";

  return (
    <>
      {/* Ported #axDivider */}
      {!maximized && (
        <div
          id="axDivider"
          role="separator"
          aria-label="Resize document viewer"
          aria-orientation="vertical"
          tabIndex={0}
          onPointerDown={startDividerResize}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
              e.preventDefault();
              const next = clampViewerWidth(
                width + (e.key === "ArrowLeft" ? 30 : -30),
                window.innerWidth,
              );
              onResizeWidth(next);
            }
          }}
          className="hidden w-1.5 shrink-0 cursor-col-resize touch-none bg-border/80 transition-colors hover:bg-primary focus:bg-primary focus:outline-none md:block"
          title="Drag to resize document viewer"
        />
      )}

      {/* Ported #axViewer */}
      <section
        id="axViewer"
        aria-label="Document viewer"
        style={maximized ? undefined : { width: `${width}px` }}
        className={
          maximized
            ? "fixed inset-0 z-40 flex flex-col bg-[#151619] text-neutral-100"
            : "fixed inset-0 z-40 flex shrink-0 flex-col border-l border-neutral-700 bg-[#151619] text-neutral-100 md:static md:z-auto"
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.doc,.docx,.md,.markdown,.txt,.text,image/*"
          className="hidden"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length) onUploadFiles(picked);
            e.target.value = "";
          }}
        />

        {/* Ported .viewer-bar */}
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-neutral-700/80 bg-[#18191c] px-3 text-xs text-neutral-100">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="text-neutral-400">▤</span>
            <strong className="truncate font-semibold">
              {activeFile ? `${activeFile.name}${isDirty ? " *" : ""}` : "Document viewer"}
            </strong>
            {activeFile && (
              <span className="hidden shrink-0 font-mono text-[10px] text-neutral-400 sm:inline">
                {activeFile.ext} · {activeFile.sizeLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!activeFile}
            onClick={() => void handleSaveCopy()}
            title="Save copy"
            aria-label="Save copy"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-300 hover:bg-neutral-700 hover:text-white disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleMaximize}
            title={maximized ? "Restore split view" : "Maximize viewer"}
            aria-label={maximized ? "Restore split view" : "Maximize viewer"}
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-300 hover:bg-neutral-700 hover:text-white"
          >
            {maximized ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseViewer}
            title="Close viewer"
            aria-label="Close viewer"
            className="flex h-7 w-7 items-center justify-center rounded text-neutral-300 hover:bg-neutral-700 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Ported #axFilePane */}
        <div id="axFilePane" className="flex min-h-0 flex-1 flex-col">
          {/* Open documents strip */}
          {openFiles.length > 0 && (
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-neutral-800 bg-[#1c1d21] px-2 py-1.5 text-[11px]">
              {openFiles.map((of) => {
                const isActive = activeFile?.id === of.id;
                const ofDirty =
                  of.editedTextContent !== undefined &&
                  of.editedTextContent !== (of.textContent ?? "");
                return (
                  <div
                    key={of.id}
                    onClick={() => onSelectOpenFile(of.id)}
                    className={`flex max-w-[190px] shrink-0 cursor-pointer items-center gap-1.5 rounded border px-2 py-1 transition-colors ${
                      isActive
                        ? "border-primary/70 bg-[#2a2c32] text-white"
                        : "border-neutral-700/70 bg-[#222429] text-neutral-300 hover:bg-[#2a2c32]"
                    }`}
                  >
                    <span className="truncate">
                      {of.name}
                      {ofDirty ? " *" : ""}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (ofDirty) {
                          setConfirmCloseId(of.id);
                        } else {
                          onCloseOpenFile(of.id);
                        }
                      }}
                      className="rounded p-0.5 text-neutral-400 hover:bg-neutral-600 hover:text-white"
                      aria-label={`Close ${of.name}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Dirty close confirmation banner (replaces window.confirm) */}
          {confirmCloseId && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
              <span>This document has unsaved edits. Close anyway?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onCloseOpenFile(confirmCloseId);
                    setConfirmCloseId(null);
                  }}
                  className="rounded bg-amber-600 px-2.5 py-0.5 font-medium text-white hover:bg-amber-500"
                >
                  Discard & Close
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCloseId(null)}
                  className="rounded border border-neutral-600 px-2 py-0.5 text-neutral-200 hover:bg-neutral-700"
                >
                  Keep editing
                </button>
              </div>
            </div>
          )}

          {/* Ported #axLibrary collapsible file drawer */}
          {libraryDrawerOpen && (
            <div
              id="axLibrary"
              className="shrink-0 space-y-2 border-b border-neutral-700 bg-[#25262a] p-3 text-xs text-neutral-200"
            >
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) {
                    onUploadFiles(Array.from(e.dataTransfer.files));
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded border border-dashed border-neutral-500 bg-[#1e1f23] px-3 py-2 text-center text-neutral-300 hover:border-primary"
              >
                Drop PDF, DOC, DOCX, MD, TXT, or Image files here — or click to browse
              </div>

              {newNoteMode && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newNoteName.trim()) return;
                    onCreateTextNote(newNoteName.trim());
                    setNewNoteMode(false);
                    setLibraryDrawerOpen(false);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    autoFocus
                    value={newNoteName}
                    onChange={(e) => setNewNoteName(e.target.value)}
                    placeholder="research-note.md"
                    className="min-w-0 flex-1 rounded border border-neutral-600 bg-[#151619] px-2 py-1 text-xs text-neutral-100 outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewNoteMode(false)}
                    className="rounded border border-neutral-600 px-2 py-1 text-neutral-300"
                  >
                    Cancel
                  </button>
                </form>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
                <span>Files are stored in your Knowledge Base & IndexedDB.</span>
                <button
                  type="button"
                  onClick={() => setLibraryDrawerOpen(false)}
                  className="rounded border border-neutral-600 px-2 py-0.5 text-neutral-200 hover:bg-neutral-700"
                >
                  Hide drawer
                </button>
              </div>
            </div>
          )}

          {/* Ported #axPreview */}
          <div id="axPreview" className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {!activeFile ? (
              /* Ported axBlank */
              <div className="flex min-h-0 flex-1 flex-col bg-[#151619]">
                <div className="mx-1.5 mt-1.5 mb-2 flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-neutral-600/70 bg-gradient-to-b from-[#3b3d42] to-[#24262b] px-2 py-1.5 text-[11px] shadow">
                  {commonToolbarButtons}
                </div>
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                  <div className="flex aspect-[612/792] w-full max-w-[340px] flex-col items-center justify-center rounded border border-neutral-700 bg-[#1b1c20] p-6 text-neutral-400 shadow-lg">
                    <p className="text-sm font-medium text-neutral-200">No document open</p>
                    <p className="mt-1.5 text-xs text-neutral-400">
                      Click any file in the Knowledge Base tree or Library to preview PDF, DOCX,
                      Markdown, Text, or Images.
                    </p>
                  </div>
                </div>
                <div className="shrink-0 border-t border-neutral-800 bg-[#202125] px-3 py-1.5 text-[11px] text-neutral-400">
                  No file open
                </div>
              </div>
            ) : activeFile.kind === "pdf" ? (
              <AxPdfRenderer
                file={activeFile}
                onChangePdfPage={onChangePdfPage}
                onExtractedParagraphs={(paras) =>
                  onReadableDocumentChange?.({
                    kbFileId: activeFile.id,
                    fileName: activeFile.name,
                    paragraphs: paras,
                  })
                }
                commonToolbarButtons={commonToolbarButtons}
              />
            ) : activeFile.kind === "image" ? (
              <AxImageViewer file={activeFile} commonToolbarButtons={commonToolbarButtons} />
            ) : activeFile.kind === "docx" || activeFile.kind === "doc" ? (
              <div className="flex min-h-0 flex-1 flex-col bg-[#151619]">
                <div className="mx-1.5 mt-1.5 mb-2 flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-neutral-600/70 bg-gradient-to-b from-[#3b3d42] to-[#24262b] px-2 py-1.5 text-[11px] shadow">
                  {commonToolbarButtons}
                  <div className="mx-0.5 h-4 w-px shrink-0 bg-neutral-600" />
                  <button
                    type="button"
                    onClick={() => void handleSaveCopy()}
                    className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 hover:bg-neutral-600"
                  >
                    Save original copy
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-6">
                  <pre
                    data-doc-viewer-text="true"
                    data-kb-file-id={activeFile.id}
                    data-kb-file-name={activeFile.name}
                    className="mx-auto max-w-3xl whitespace-pre-wrap break-words rounded border border-neutral-700/80 bg-[#1b1c21] p-6 font-sans text-sm leading-7 text-neutral-200 select-text"
                  >
                    {activeFile.kind === "doc"
                      ? "Legacy DOC binary preview is limited. Save copy to open in Word."
                      : (docxExtracted ?? "Extracting DOCX text…")}
                  </pre>
                </div>
                <div className="shrink-0 border-t border-neutral-800 bg-[#202125] px-3 py-1.5 text-[11px] text-neutral-400">
                  {statusNotice ||
                    "DOCX text preview — formatting and images are not preserved. Save copy exports the original document."}
                </div>
              </div>
            ) : (
              /* Text & Markdown Editor + Native Rendered Markdown Preview */
              <div className="flex min-h-0 flex-1 flex-col bg-[#151619]">
                <div className="mx-1.5 mt-1.5 mb-2 flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap rounded-xl border border-neutral-600/70 bg-gradient-to-b from-[#3b3d42] to-[#24262b] px-2 py-1.5 text-[11px] shadow">
                  {commonToolbarButtons}
                  <div className="mx-0.5 h-4 w-px shrink-0 bg-neutral-600" />

                  <button
                    type="button"
                    onClick={() => setTextViewMode("edit")}
                    className={`rounded-md border px-2 py-1 ${
                      textViewMode === "edit"
                        ? "border-primary bg-primary/25 text-white"
                        : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
                    }`}
                  >
                    Edit
                  </button>
                  {activeFile.kind === "markdown" && (
                    <button
                      type="button"
                      onClick={() => setTextViewMode("rendered")}
                      className={`rounded-md border px-2 py-1 ${
                        textViewMode === "rendered"
                          ? "border-primary bg-primary/25 text-white"
                          : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
                      }`}
                    >
                      Markdown Preview
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTextViewMode("raw")}
                    className={`rounded-md border px-2 py-1 ${
                      textViewMode === "raw"
                        ? "border-primary bg-primary/25 text-white"
                        : "border-neutral-600 bg-neutral-700/60 hover:bg-neutral-600"
                    }`}
                  >
                    Raw Text
                  </button>

                  {isDirty && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onSaveTextEdits(activeFile.id, currentTextValue, true);
                          setStatusNotice("Edits saved to Knowledge Base.");
                        }}
                        className="rounded-md border border-emerald-500/60 bg-emerald-700/50 px-2 py-1 text-emerald-100 hover:bg-emerald-700"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveCopy()}
                        className="rounded-md border border-neutral-600 bg-neutral-700/60 px-2 py-1 hover:bg-neutral-600"
                      >
                        Export copy
                      </button>
                    </>
                  )}
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                  {textViewMode === "edit" ? (
                    <textarea
                      aria-label="Document text editor"
                      value={currentTextValue}
                      onChange={(e) => onSaveTextEdits(activeFile.id, e.target.value, false)}
                      className="h-full w-full resize-none bg-[#18191d] p-6 font-mono text-xs leading-6 text-neutral-100 outline-none"
                    />
                  ) : textViewMode === "rendered" && activeFile.kind === "markdown" ? (
                    <div
                      data-doc-viewer-text="true"
                      data-kb-file-id={activeFile.id}
                      data-kb-file-name={activeFile.name}
                      className="mx-auto max-w-3xl p-6 select-text"
                    >
                      <MarkdownRenderer markdown={currentTextValue} />
                    </div>
                  ) : (
                    <pre
                      data-doc-viewer-text="true"
                      data-kb-file-id={activeFile.id}
                      data-kb-file-name={activeFile.name}
                      className="mx-auto max-w-3xl whitespace-pre-wrap break-words p-6 font-mono text-xs leading-6 text-neutral-200 select-text"
                    >
                      {currentTextValue}
                    </pre>
                  )}
                </div>

                <div className="shrink-0 border-t border-neutral-800 bg-[#202125] px-3 py-1.5 text-[11px] text-neutral-400">
                  {statusNotice ||
                    (isDirty
                      ? "Unsaved edits — Save to update record or Save Copy to export an edited copy (original preserved)."
                      : activeFile.kind === "markdown"
                        ? "Markdown viewer · Edit, Rendered preview, or export copy."
                        : "Plain text preview · Edit or export copy.")}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
