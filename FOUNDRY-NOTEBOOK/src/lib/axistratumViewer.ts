/**
 * Ported AXISTRATUM preview engine helpers from AXISTRATUM_Wiki_Viewer_Toolbar_Fixed.html:
 * - docxText: pure-browser ZIP + XML paragraph extractor
 * - safeExternalUrl: http/https scheme validation
 * - clampViewerWidth: split-pane width constraints matching #axDivider
 * - loadPdfJs: dynamic browser-only pdfjs-dist loader (SSR-safe)
 * - exportFileCopy: non-destructive Save Copy download helper
 */

export function safeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function clampViewerWidth(nextWidth: number, viewportWidth: number): number {
  const maxW = Math.max(360, viewportWidth - 340);
  return Math.round(Math.min(maxW, Math.max(320, nextWidth)));
}

/**
 * Ported directly from AXISTRATUM's `docxText(file)` implementation.
 * Extracts text paragraphs from word/document.xml inside a .docx archive.
 */
export async function docxText(fileOrBuffer: Blob | ArrayBuffer): Promise<string> {
  const b = fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
  const v = new DataView(b);
  const u = new Uint8Array(b);
  let end = -1;
  for (let i = b.byteLength - 22; i >= Math.max(0, b.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("Invalid ZIP");
  let pos = v.getUint32(end + 16, true);
  const count = v.getUint16(end + 10, true);
  const decoder = new TextDecoder();

  for (let i = 0; i < count; i++) {
    if (v.getUint32(pos, true) !== 0x02014b50) break;
    const method = v.getUint16(pos + 10, true);
    const size = v.getUint32(pos + 20, true);
    const n = v.getUint16(pos + 28, true);
    const x = v.getUint16(pos + 30, true);
    const c = v.getUint16(pos + 32, true);
    const off = v.getUint32(pos + 42, true);
    const name = decoder.decode(u.slice(pos + 46, pos + 46 + n));

    if (name === "word/document.xml") {
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      const raw = u.slice(start, start + size);
      let xml: string | null = null;
      if (method === 0) {
        xml = decoder.decode(raw);
      } else if (method === 8) {
        if (typeof DecompressionStream === "undefined") {
          throw new Error("Deflate decompression unavailable in this browser");
        }
        xml = await new Response(
          new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw")),
        ).text();
      }
      if (!xml) throw new Error("Unsupported compression");
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      const paragraphs = Array.from(doc.getElementsByTagNameNS("*", "p")).map((p) =>
        Array.from(p.getElementsByTagNameNS("*", "t"))
          .map((t) => t.textContent ?? "")
          .join(""),
      );
      return paragraphs.join("\n");
    }
    pos += 46 + n + x + c;
  }
  throw new Error("Document XML missing");
}

let pdfLibPromise: Promise<typeof import("pdfjs-dist")> | null = null;

export async function loadPdfJs(): Promise<typeof import("pdfjs-dist")> {
  if (typeof window === "undefined") {
    throw new Error("PDF engine only runs in the browser");
  }
  if (!pdfLibPromise) {
    pdfLibPromise = (async () => {
      const [pdfjs, workerUrlMod] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
      return pdfjs;
    })().catch((err) => {
      pdfLibPromise = null;
      throw err;
    });
  }
  return pdfLibPromise;
}

export function exportFileCopy(
  fileName: string,
  contentOrBlob: Blob | string,
  mimeType = "text/plain;charset=utf-8",
): void {
  if (typeof window === "undefined") return;
  const blob =
    contentOrBlob instanceof Blob ? contentOrBlob : new Blob([contentOrBlob], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
