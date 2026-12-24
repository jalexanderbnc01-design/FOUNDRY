/**
 * Phase 3 — read-only document content renderer for Preview/Expanded
 * document-card modes.
 *
 * Reuses the Slate host's normalized Notion block shape (paragraph, heading_1/2/3,
 * bulleted/numbered list items, to_do, code, quote/callout, divider, image,
 * bookmark/embed, table_row, child_page) instead of inventing a new block
 * model, and reuses the same DOMPurify sanitizer HtmlCardView already uses for
 * HTML-based content (local Slate Notes documents). This is a renderer only —
 * no editing affordances, no contentEditable.
 */
import React, { useMemo } from "react";
import DOMPurify from "dompurify";
import { Image as ImageIcon, Link2, FileText, Quote, Hash } from "lucide-react";
import { NotionBlockLite } from "../../services/slateLibrary/SlateDocumentContentService";

const SANITIZE_OPTS = { ADD_ATTR: ["target", "rel"], FORBID_TAGS: ["script", "style", "iframe"] };

const BlockNode: React.FC<{ block: NotionBlockLite; isDarkMode: boolean }> = ({ block, isDarkMode }) => {
  const mutedCls = "text-[var(--su-text-muted)]";
  switch (block.type) {
    case "heading_1":
      return <h1 className="text-base font-bold mt-2 mb-1">{block.text}</h1>;
    case "heading_2":
      return <h2 className="text-[13px] font-bold mt-2 mb-1">{block.text}</h2>;
    case "heading_3":
      return <h3 className="text-xs font-bold mt-1.5 mb-1">{block.text}</h3>;
    case "paragraph":
      return block.text ? <p className="text-xs leading-relaxed mb-1.5">{block.text}</p> : null;
    case "bulleted_list_item":
      return <li className="text-xs leading-relaxed ml-4 list-disc">{block.text}</li>;
    case "numbered_list_item":
      return <li className="text-xs leading-relaxed ml-4 list-decimal">{block.text}</li>;
    case "to_do":
      return (
        <div className="flex items-start gap-2 text-xs mb-1">
          <input type="checkbox" checked={!!block.checked} readOnly disabled className="mt-0.5 accent-[#667B63] cursor-default" />
          <span className={block.checked ? `line-through ${mutedCls}` : ""}>{block.text}</span>
        </div>
      );
    case "code":
      return (
        <pre className="foundry-scroll-area text-[11px] font-mono p-2 rounded-md overflow-x-auto mb-1.5 bg-[var(--su-bg-surface)] border border-[var(--su-border)] text-[var(--su-text-primary)]">
          <code>{block.text}</code>
        </pre>
      );
    case "quote":
      return (
        <blockquote className="flex gap-2 text-xs italic border-l-2 border-[var(--su-border-strong)] pl-2 mb-1.5 text-[var(--su-text-secondary)]">
          <Quote size={16} className="shrink-0 mt-0.5 opacity-60" />
          <span>{block.text}</span>
        </blockquote>
      );
    case "callout":
      return (
        <div className="flex gap-2 text-xs p-2 rounded-md mb-1.5 bg-[var(--su-warning-soft)] text-[var(--su-text-primary)] border border-[var(--su-warning)]/25">
          <span className="shrink-0">{typeof block.icon === "string" ? block.icon : "💡"}</span>
          <span>{block.text}</span>
        </div>
      );
    case "divider":
      return <hr className="my-2 border-t border-[var(--su-border)]" />;
    case "image":
      return block.url ? (
        <div className="mb-1.5">
          <img src={block.url} alt={block.text || "Document image"} className="max-w-full h-auto rounded-md" loading="lazy" />
          {block.text && <div className={`text-[10px] mt-0.5 ${mutedCls}`}>{block.text}</div>}
        </div>
      ) : (
        <div className={`flex items-center gap-2 text-[11px] ${mutedCls} mb-1.5`}>
          <ImageIcon size={16} /> Image unavailable
        </div>
      );
    case "bookmark":
    case "embed":
    case "link_preview":
      return block.url ? (
        <a
          href={block.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 text-xs text-[var(--su-accent)] hover:underline mb-1.5"
        >
          <Link2 size={16} className="shrink-0" />
          <span className="truncate">{block.text || block.url}</span>
        </a>
      ) : null;
    case "child_page":
      return (
        <div className="flex items-center gap-2 text-xs p-1.5 rounded-md mb-1.5 bg-[var(--su-glass-bg-control)] border border-[var(--su-border)]">
          <FileText size={16} className="shrink-0 opacity-70" />
          <span className="truncate">{block.text || "Nested page"}</span>
        </div>
      );
    case "table_row":
      return (
        <tr>
          {(block.cells || []).map((cell, i) => (
            <td key={i} className="text-[11px] px-1.5 py-1 border border-[var(--su-border)]">
              {cell}
            </td>
          ))}
        </tr>
      );
    default:
      return block.unsupported ? (
        <div className={`text-[11px] italic ${mutedCls} mb-1`}>
          <Hash size={16} className="inline mr-1" />
          Unsupported block ({block.type})
        </div>
      ) : null;
  }
};

type Group =
  | { kind: "list"; items: NotionBlockLite[] }
  | { kind: "table"; rows: NotionBlockLite[] }
  | { kind: "single"; item: NotionBlockLite };

/**
 * Groups a flat block list into renderable runs: consecutive list items of
 * the same kind become one <ul>/<ol>, and a "table" container's own
 * table_row children (Notion nests rows one level deep) become one <table>.
 * Everything else, including blocks with their own nested children
 * (toggle, callout, indented list items), renders as a single block whose
 * children are rendered recursively and indented beneath it.
 */
function groupBlocks(blocks: NotionBlockLite[]): Group[] {
  const groups: Group[] = [];
  for (const b of blocks) {
    const last = groups[groups.length - 1];
    if (b.type === "bulleted_list_item" || b.type === "numbered_list_item") {
      if (last && last.kind === "list" && last.items[0]?.type === b.type) last.items.push(b);
      else groups.push({ kind: "list", items: [b] });
    } else if (b.type === "table" && b.children?.length) {
      groups.push({ kind: "table", rows: b.children.filter((c) => c.type === "table_row") });
    } else {
      groups.push({ kind: "single", item: b });
    }
  }
  return groups;
}

const BlockList: React.FC<{ blocks: NotionBlockLite[]; isDarkMode: boolean; depth?: number }> = ({ blocks, isDarkMode, depth = 0 }) => {
  const groups = groupBlocks(blocks);
  return (
    <>
      {groups.map((g, i) => {
        if (g.kind === "list") {
          const Tag = g.items[0].type === "numbered_list_item" ? "ol" : "ul";
          return (
            <Tag key={i} className="mb-1.5">
              {g.items.map((b) => (
                <React.Fragment key={b.id}>
                  <BlockNode block={b} isDarkMode={isDarkMode} />
                  {b.children?.length ? (
                    <li className="list-none ml-2">
                      <BlockList blocks={b.children} isDarkMode={isDarkMode} depth={depth + 1} />
                    </li>
                  ) : null}
                </React.Fragment>
              ))}
            </Tag>
          );
        }
        if (g.kind === "table") {
          return (
            <div key={i} className="foundry-scroll-area overflow-x-auto mb-1.5">
              <table className="w-full border-collapse">
                <tbody>
                  {g.rows.map((b) => (
                    <BlockNode key={b.id} block={b} isDarkMode={isDarkMode} />
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        const b = g.item;
        // "toggle" is naturally read-only-collapsible via <details>; no JS
        // state needed, which keeps this a pure renderer.
        if (b.type === "toggle") {
          return (
            <details key={b.id} className="mb-1.5">
              <summary className="text-xs cursor-pointer select-none">{b.text}</summary>
              {b.children?.length ? (
                <div className="pl-3 mt-1">
                  <BlockList blocks={b.children} isDarkMode={isDarkMode} depth={depth + 1} />
                </div>
              ) : null}
            </details>
          );
        }
        return (
          <div key={b.id}>
            <BlockNode block={b} isDarkMode={isDarkMode} />
            {b.children?.length ? (
              <div className="pl-3">
                <BlockList blocks={b.children} isDarkMode={isDarkMode} depth={depth + 1} />
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
};

export const DocumentBlocksView: React.FC<{ blocks: NotionBlockLite[]; isDarkMode?: boolean }> = ({ blocks, isDarkMode = true }) => {
  const content = useMemo(() => <BlockList blocks={blocks} isDarkMode={isDarkMode} />, [blocks, isDarkMode]);
  return <div className="foundry-document-content break-words text-[var(--su-text-primary)]">{content}</div>;
};

/** Sanitized read-only HTML renderer (local Slate Notes document content). */
export const DocumentHtmlView: React.FC<{ html: string; isDarkMode?: boolean }> = ({ html }) => {
  const clean = useMemo(() => DOMPurify.sanitize(html, SANITIZE_OPTS), [html]);
  return (
    <div
      className="foundry-scroll-area document-html-view break-words overflow-x-hidden text-xs leading-relaxed text-[var(--su-text-primary)]"
      // Read-only: no contentEditable, no inline event handlers survive DOMPurify.
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
};
