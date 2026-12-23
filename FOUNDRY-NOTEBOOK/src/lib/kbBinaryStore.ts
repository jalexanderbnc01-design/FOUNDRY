const DB_NAME = "student-notebook-kb-db";
const DB_VERSION = 1;
const STORE_NAME = "kb_binaries";

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putKbBinary(fileId: string, blob: Blob): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(blob, fileId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getKbBinary(fileId: string): Promise<Blob | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(fileId);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteKbBinary(fileId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export type SeedPdfPage = {
  heading: string;
  lines: string[];
  linkUrl?: string;
  linkLabel?: string;
};

/**
 * Generates a valid PDF 1.4 Blob in-memory with multiple pages, searchable Helvetica text,
 * and optional clickable URI annotations so seeded PDFs open immediately in AXISTRATUM's pdf.js reader.
 */
export function buildMinimalPdfBlob(title: string, pages: SeedPdfPage[]): Blob {
  const encoder = new TextEncoder();
  const safePages = pages.length > 0 ? pages : [{ heading: title, lines: [""] }];

  // Object IDs:
  // 1: Catalog
  // 2: Pages
  // 3: Font (/F1 Helvetica)
  // For each page i (0-based):
  //   pageObj = 4 + i * 3
  //   contentObj = 4 + i * 3 + 1
  //   annotObj (optional) = 4 + i * 3 + 2
  const objects: { id: number; body: string }[] = [];
  const pageIds: number[] = [];

  safePages.forEach((pg, idx) => {
    const pageId = 4 + idx * 3;
    const contentId = pageId + 1;
    const annotId = pg.linkUrl ? pageId + 2 : null;
    pageIds.push(pageId);

    const streamLines: string[] = [
      "BT",
      "/F1 18 Tf",
      "54 736 Td",
      `(${escapePdfText(pg.heading)}) Tj`,
      "/F1 11 Tf",
      "0 -28 Td",
    ];
    for (const line of pg.lines) {
      streamLines.push(`(${escapePdfText(line)}) Tj`);
      streamLines.push("0 -18 Td");
    }
    if (pg.linkUrl) {
      streamLines.push("0 -12 Td");
      streamLines.push(`(${escapePdfText(pg.linkLabel || pg.linkUrl)}) Tj`);
    }
    streamLines.push("ET");
    const stream = streamLines.join("\n");
    const streamLen = encoder.encode(stream).length;

    const annotsEntry = annotId ? ` /Annots [${annotId} 0 R]` : "";
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R${annotsEntry} >>`,
    });
    objects.push({
      id: contentId,
      body: `<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`,
    });
    if (annotId && pg.linkUrl) {
      const linkY = Math.max(120, 736 - 28 - pg.lines.length * 18 - 18);
      objects.push({
        id: annotId,
        body: `<< /Type /Annot /Subtype /Link /Rect [54 ${linkY} 420 ${linkY + 18}] /Border [0 0 0] /A << /S /URI /URI (${escapePdfText(pg.linkUrl)}) >> >>`,
      });
    }
  });

  const allObjects: { id: number; body: string }[] = [
    { id: 1, body: "<< /Type /Catalog /Pages 2 0 R >>" },
    {
      id: 2,
      body: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`,
    },
    { id: 3, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" },
    ...objects,
  ].sort((a, b) => a.id - b.id);

  let pdf = "%PDF-1.4\n";
  const maxId = allObjects[allObjects.length - 1]!.id;
  const offsets: number[] = new Array(maxId + 1).fill(0);

  for (const obj of allObjects) {
    offsets[obj.id] = encoder.encode(pdf).length;
    pdf += `${obj.id} 0 obj\n${obj.body}\nendobj\n`;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= maxId; i++) {
    const off = offsets[i] ?? 0;
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Blob([encoder.encode(pdf)], { type: "application/pdf" });
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates a valid uncompressed .docx ZIP Blob containing word/document.xml
 * so seeded DOCX files work with the ported AXISTRATUM docxText() extractor and Save Copy.
 */
export function buildMinimalDocxBlob(paragraphs: string[]): Blob {
  const enc = new TextEncoder();
  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>` +
    paragraphs.map((p) => `<w:p><w:r><w:t>${escapeXml(p)}</w:t></w:r></w:p>`).join("") +
    `</w:body></w:document>`;

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const entries: { name: string; data: Uint8Array }[] = [
    { name: "[Content_Types].xml", data: enc.encode(contentTypes) },
    { name: "word/document.xml", data: enc.encode(xml) },
  ];

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const crc = crc32(entry.data);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, entry.data);
    centralParts.push(centralHeader);
    offset += localHeader.length + entry.data.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
