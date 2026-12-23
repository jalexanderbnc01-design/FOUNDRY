/**
 * Foundry 1.1 — Research Controller (Phase 64)
 * Manages the Research Studio controller window and frame for investigations, evidence, and citations.
 */

export function mountResearchController(options: { zIndex?: number; topInset?: number } = {}) {
  const host = document.createElement("div");
  host.setAttribute("data-foundry-research-controller", "");
  host.style.setProperty("--foundry-controller-z", String(options.zIndex ?? 100));
  const root = host.attachShadow({ mode: "open" });
  
  root.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      :host { position: fixed; inset: 0; z-index: var(--foundry-controller-z, 100); pointer-events: none; display: block; }
      .controller { position: absolute; z-index: 5; background: #0a0b0d; border: 1px solid #3c5358; border-radius: 9px; overflow: hidden; box-shadow: 0 14px 35px #0008; display: flex; flex-direction: column; min-width: 260px; pointer-events: auto; }
      .titlebar { height: 30px; display: flex; align-items: center; gap: 7px; padding: 0 6px 0 10px; background: #19262b; cursor: grab; color: #b8b5f5; font: 12px system-ui, sans-serif; }
      .titlebar b { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .viewport { position: relative; flex: 1; overflow: hidden; background: #0a0b0d; min-height: 480px; }
      iframe { border: 0; width: 100%; height: 100%; background: #0a0b0d; }
    </style>
    <section class="controller" id="controller" style="left: 100px; top: 100px; width: 720px; height: 520px;">
      <div class="titlebar" id="bar">
        <b>Research Studio — Evidence & Investigations</b>
      </div>
      <div class="viewport" id="viewport">
        <iframe id="researchFrame" title="Foundry Research Studio"></iframe>
      </div>
    </section>
  `;

  document.body.append(host);

  const frame = root.getElementById("researchFrame") as HTMLIFrameElement;
  if (frame) {
    frame.srcdoc = `<!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8"/>
      <title>Research Studio</title>
      <script src="https://cdn.tailwindcss.com"></script>
    </head>
    <body class="bg-[#0b0d0f] text-[#f5f5f5] p-6 font-sans">
      <div class="max-w-4xl mx-auto">
        <div class="flex items-center justify-between mb-6 border-b border-[#292c30] pb-4">
          <div>
            <h1 class="text-xl font-bold text-[#b8a5f5]">Research Studio</h1>
            <p class="text-xs text-[#969da6]">Investigations, evidence mapping, source library, and citations</p>
          </div>
          <span class="px-3 py-1 bg-[#b8a5f5]/15 text-[#b8a5f5] border border-[#b8a5f5]/30 rounded-full text-xs font-semibold">Active Studio</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="p-4 bg-[#17191c] border border-[#292c30] rounded-xl">
            <h3 class="text-sm font-semibold text-[#f5f5f5] mb-2">Research Projects</h3>
            <p class="text-xs text-[#969da6] mb-3">Manage primary investigations, research questions, and hypotheses.</p>
            <span class="text-xs text-[#b8a5f5] font-medium">3 Active Projects</span>
          </div>
          <div class="p-4 bg-[#17191c] border border-[#292c30] rounded-xl">
            <h3 class="text-sm font-semibold text-[#f5f5f5] mb-2">Source Library & RAG</h3>
            <p class="text-xs text-[#969da6] mb-3">Extracted documents, citations, and evidence notes indexed for search.</p>
            <span class="text-xs text-[#39e58c] font-medium">12 Sources Indexed</span>
          </div>
          <div class="p-4 bg-[#17191c] border border-[#292c30] rounded-xl">
            <h3 class="text-sm font-semibold text-[#f5f5f5] mb-2">Research Notebook</h3>
            <p class="text-xs text-[#969da6] mb-3">Synthesized findings, conclusions, and generated draft reports.</p>
            <span class="text-xs text-[#b8a5f5] font-medium">Ready</span>
          </div>
        </div>
      </div>
    </body>
    </html>`;
  }

  return {
    destroy: () => host.remove()
  };
}
