import type { ReactNode } from "react";
import { marked, type Token, type Tokens } from "marked";
import { safeExternalUrl } from "@/lib/axistratumViewer";

function sanitizeHref(href: string | null | undefined): string | null {
  if (!href) return null;
  if (href.startsWith("#")) return href;
  return safeExternalUrl(href) ? href : null;
}

function renderInline(tokens: Token[] | undefined, keyPrefix: string): ReactNode[] {
  if (!tokens) return [];
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (tok.type) {
      case "text": {
        const t = tok as Tokens.Text;
        if ("tokens" in t && Array.isArray(t.tokens)) {
          return <span key={key}>{renderInline(t.tokens, key)}</span>;
        }
        return <span key={key}>{t.text}</span>;
      }
      case "escape":
        return <span key={key}>{(tok as Tokens.Escape).text}</span>;
      case "strong":
        return (
          <strong key={key} className="font-semibold text-foreground">
            {renderInline((tok as Tokens.Strong).tokens, key)}
          </strong>
        );
      case "em":
        return (
          <em key={key} className="italic">
            {renderInline((tok as Tokens.Em).tokens, key)}
          </em>
        );
      case "del":
        return (
          <del key={key} className="line-through opacity-75">
            {renderInline((tok as Tokens.Del).tokens, key)}
          </del>
        );
      case "codespan":
        return (
          <code
            key={key}
            className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.86em] text-blue-200"
          >
            {(tok as Tokens.Codespan).text}
          </code>
        );
      case "br":
        return <br key={key} />;
      case "link": {
        const link = tok as Tokens.Link;
        const safe = sanitizeHref(link.href);
        if (!safe) {
          return <span key={key}>{renderInline(link.tokens, key)}</span>;
        }
        return (
          <a
            key={key}
            href={safe}
            target={safe.startsWith("#") ? undefined : "_blank"}
            rel={safe.startsWith("#") ? undefined : "noopener noreferrer"}
            className="text-blue-400 underline underline-offset-2 hover:text-blue-300"
          >
            {renderInline(link.tokens, key)}
          </a>
        );
      }
      case "image": {
        const img = tok as Tokens.Image;
        const safe = sanitizeHref(img.href);
        if (!safe) return <span key={key}>[{img.text || "image"}]</span>;
        return (
          <img
            key={key}
            src={safe}
            alt={img.text || ""}
            className="my-2 max-h-80 rounded border border-border object-contain"
          />
        );
      }
      default:
        return <span key={key}>{"raw" in tok ? String(tok.raw) : ""}</span>;
    }
  });
}

function renderBlock(tok: Token, idx: number): ReactNode {
  const key = `md-${idx}`;
  switch (tok.type) {
    case "space":
      return null;
    case "hr":
      return <hr key={key} className="my-5 border-border" />;
    case "heading": {
      const h = tok as Tokens.Heading;
      const content = renderInline(h.tokens, key);
      if (h.depth === 1) {
        return (
          <h1 key={key} className="mt-5 mb-2.5 text-2xl font-bold tracking-tight text-foreground">
            {content}
          </h1>
        );
      }
      if (h.depth === 2) {
        return (
          <h2
            key={key}
            className="mt-5 mb-2 border-b border-border/70 pb-1.5 text-lg font-semibold text-foreground"
          >
            {content}
          </h2>
        );
      }
      if (h.depth === 3) {
        return (
          <h3 key={key} className="mt-4 mb-1.5 text-base font-semibold text-foreground">
            {content}
          </h3>
        );
      }
      return (
        <h4 key={key} className="mt-3 mb-1 text-sm font-semibold text-foreground">
          {content}
        </h4>
      );
    }
    case "paragraph":
      return (
        <p key={key} className="my-2.5 text-sm leading-7 text-foreground/90">
          {renderInline((tok as Tokens.Paragraph).tokens, key)}
        </p>
      );
    case "blockquote":
      return (
        <blockquote
          key={key}
          className="my-3 border-l-2 border-primary/80 bg-white/[0.03] px-3.5 py-2 text-sm text-muted-foreground"
        >
          {(tok as Tokens.Blockquote).tokens.map((child, ci) => renderBlock(child, idx * 100 + ci))}
        </blockquote>
      );
    case "code": {
      const c = tok as Tokens.Code;
      return (
        <div
          key={key}
          className="my-3 overflow-hidden rounded-md border border-border bg-[#111215]"
        >
          {c.lang && (
            <div className="border-b border-border px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {c.lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-neutral-200">
            <code>{c.text}</code>
          </pre>
        </div>
      );
    }
    case "list": {
      const list = tok as Tokens.List;
      const Tag = list.ordered ? "ol" : "ul";
      return (
        <Tag
          key={key}
          className={`my-2.5 space-y-1 pl-5 text-sm leading-7 text-foreground/90 ${
            list.ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {list.items.map((item, ii) => (
            <li key={`${key}-li-${ii}`} className={item.task ? "list-none -ml-4 flex gap-2" : ""}>
              {item.task && (
                <input
                  type="checkbox"
                  readOnly
                  checked={Boolean(item.checked)}
                  className="mt-2 h-3.5 w-3.5 accent-primary"
                />
              )}
              <div className="min-w-0 flex-1">
                {item.tokens.map((sub, si) =>
                  sub.type === "text" && "tokens" in sub && Array.isArray(sub.tokens) ? (
                    <span key={`${key}-li-${ii}-${si}`}>
                      {renderInline(sub.tokens, `${key}-li-${ii}-${si}`)}
                    </span>
                  ) : sub.type === "text" ? (
                    <span key={`${key}-li-${ii}-${si}`}>{(sub as Tokens.Text).text}</span>
                  ) : (
                    renderBlock(sub, idx * 1000 + ii * 10 + si)
                  ),
                )}
              </div>
            </li>
          ))}
        </Tag>
      );
    }
    case "table": {
      const tbl = tok as Tokens.Table;
      return (
        <div key={key} className="my-3 overflow-x-auto rounded border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-white/[0.04]">
              <tr>
                {tbl.header.map((cell, ci) => (
                  <th
                    key={`${key}-th-${ci}`}
                    className="border-b border-border px-3 py-2 font-semibold"
                  >
                    {renderInline(cell.tokens, `${key}-th-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tbl.rows.map((row, ri) => (
                <tr key={`${key}-tr-${ri}`} className="border-t border-border/60">
                  {row.map((cell, ci) => (
                    <td key={`${key}-td-${ri}-${ci}`} className="px-3 py-2 text-foreground/90">
                      {renderInline(cell.tokens, `${key}-td-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "html":
      // Never inject raw HTML strings into the DOM; display safely as plain text.
      return (
        <pre
          key={key}
          className="my-2 overflow-x-auto rounded bg-white/5 p-2 font-mono text-xs text-muted-foreground"
        >
          {(tok as Tokens.HTML).text}
        </pre>
      );
    default:
      return null;
  }
}

export function MarkdownRenderer({
  markdown,
  className = "",
}: {
  markdown: string;
  className?: string;
}) {
  const tokens = marked.lexer(markdown || "");
  return (
    <div className={`min-w-0 break-words ${className}`}>
      {tokens.map((tok, idx) => renderBlock(tok, idx))}
    </div>
  );
}
