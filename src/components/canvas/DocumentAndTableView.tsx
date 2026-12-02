/**
 * Foundry Stage 5 — Document Card & Table Element Renderers
 */
import React from "react";
import { ExternalLink, FileText, Table as TableIcon } from "lucide-react";
import { BoardElement } from "../../types";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";

export const DocumentCardView: React.FC<{
  element: BoardElement;
  isDarkMode?: boolean;
}> = ({ element, isDarkMode = true }) => {
  const openSource = (e: React.MouseEvent) => {
    e.stopPropagation();
    const docId = element.documentId || element.sourceDocumentIds?.[0];
    if (docId) {
      canvasIntelligenceService.getAdapter()?.openSourceDocument?.(docId);
    }
  };

  return (
    <div
      className={`w-full h-full rounded-xl border flex flex-col overflow-hidden shadow-lg select-none ${
        isDarkMode ? "bg-[#151a22] border-slate-700/80 text-slate-100" : "bg-white border-slate-300 text-slate-900"
      }`}
      style={{ borderLeftWidth: "4px", borderLeftColor: element.strokeColor || "#60a5fa" }}
    >
      <div
        className={`h-8 px-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isDarkMode ? "bg-[#1b212b] border-slate-800" : "bg-slate-100 border-slate-200"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <FileText size={13} className="text-sky-400 shrink-0" />
          <span className="text-xs font-semibold truncate">{element.title || "Source Document"}</span>
        </div>
        {(element.documentId || element.sourceDocumentIds?.length) && (
          <button
            onClick={openSource}
            onMouseDown={(e) => e.stopPropagation()}
            className="p-1 rounded hover:bg-slate-700/60 text-sky-400 hover:text-sky-300 cursor-pointer shrink-0"
            title="Open Source Document"
          >
            <ExternalLink size={11} />
          </button>
        )}
      </div>
      <div className="flex-1 p-2.5 flex flex-col justify-between gap-1.5 overflow-hidden">
        <p className="text-[11px] text-slate-400 line-clamp-4 leading-relaxed">
          {element.content || "Linked academic or workspace reference document."}
        </p>
        <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-800/80">
          <span>{element.courseId || "Workspace Source"}</span>
          <span className="font-mono truncate max-w-[120px]">
            {element.documentId || "reference"}
          </span>
        </div>
      </div>
    </div>
  );
};

export const TableElementView: React.FC<{
  element: BoardElement;
  isDarkMode?: boolean;
}> = ({ element, isDarkMode = true }) => {
  const headers = element.tableData?.headers || ["Column 1", "Column 2"];
  const rows = element.tableData?.rows || [];

  return (
    <div
      className={`w-full h-full rounded-xl border flex flex-col overflow-hidden shadow-lg select-none ${
        isDarkMode ? "bg-[#12161c] border-slate-700/80 text-slate-100" : "bg-white border-slate-300 text-slate-900"
      }`}
    >
      <div
        className={`h-8 px-2.5 border-b flex items-center gap-1.5 shrink-0 ${
          isDarkMode ? "bg-[#191f28] border-slate-800" : "bg-slate-100 border-slate-200"
        }`}
      >
        <TableIcon size={13} className="text-emerald-400 shrink-0" />
        <span className="text-xs font-semibold truncate">{element.title || "Structured Table"}</span>
      </div>
      <div className="flex-1 overflow-auto p-1.5">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th
                  key={i}
                  className="px-2 py-1.5 font-semibold border-b border-slate-700 text-sky-300 bg-slate-900/60"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={headers.length} className="px-2 py-3 text-center text-slate-500">
                  No rows
                </td>
              </tr>
            ) : (
              rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-slate-800/70 hover:bg-slate-800/30">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-2 py-1 text-slate-300">
                      {row[cIdx] ?? ""}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
