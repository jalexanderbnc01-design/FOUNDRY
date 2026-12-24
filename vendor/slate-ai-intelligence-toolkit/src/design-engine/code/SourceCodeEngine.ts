import { DesignDocument, DesignNode, DesignStyle, DesignTokens, ViewportPreset } from '../types';
import { DesignTokenManager } from '../tokens/DesignTokenManager';
import { createUid } from '../registry/ComponentRegistry';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function styleObjectToCss(style: DesignStyle): string {
  const entries: string[] = [];
  const map: Record<string, string | number | undefined> = {
    position: style.position,
    left: style.left !== undefined ? `${style.left}px` : undefined,
    top: style.top !== undefined ? `${style.top}px` : undefined,
    width: style.width,
    height: style.height,
    'min-height': style.minHeight,
    display: style.display,
    'flex-direction': style.flexDirection,
    'justify-content': style.justifyContent,
    'align-items': style.alignItems,
    'grid-template-columns': style.gridTemplateColumns,
    gap: style.gap,
    padding: style.padding,
    margin: style.margin,
    'background-color': style.backgroundColor,
    color: style.color,
    'border-width': style.borderWidth,
    'border-color': style.borderColor,
    'border-style': style.borderStyle,
    'border-radius': style.borderRadius,
    'box-shadow': style.boxShadow,
    'font-family': style.fontFamily,
    'font-size': style.fontSize,
    'font-weight': style.fontWeight,
    'line-height': style.lineHeight,
    'letter-spacing': style.letterSpacing,
    'text-align': style.textAlign,
    opacity: style.opacity,
    'z-index': style.zIndex,
    overflow: style.overflow,
    transition: style.transition,
  };
  Object.entries(map).forEach(([k, v]) => {
    if (v !== undefined && v !== '') {
      entries.push(`${k}: ${v};`);
    }
  });
  return entries.join(' ');
}

function renderChartHtml(node: DesignNode): string {
  const data = node.props.chartData || [];
  const title = escapeHtml(node.props.chartTitle || 'Chart');
  const maxVal = Math.max(1, ...data.map(d => d.value));
  const bars = data
    .map((d, idx) => {
      const pct = Math.round((d.value / maxVal) * 100);
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end;">
        <span style="font-size:10px;color:#a1a1aa;font-family:monospace;">${d.value}</span>
        <div style="width:100%;max-width:34px;height:${Math.max(10, pct)}%;background:${idx === data.length - 1 ? '#f59e0b' : '#3f3f46'};border-radius:3px 3px 0 0;"></div>
        <span style="font-size:10px;color:#71717a;">${escapeHtml(d.label)}</span>
      </div>`;
    })
    .join('');

  return `<div style="display:flex;flex-direction:column;gap:12px;height:100%;">
    <div style="font-size:12px;font-weight:600;color:#e4e4e7;">${title}</div>
    <div style="display:flex;align-items:flex-end;gap:12px;height:130px;padding-top:10px;border-bottom:1px solid #27272a;">${bars}</div>
  </div>`;
}

function renderTableHtml(node: DesignNode): string {
  const cols = node.props.tableColumns || [];
  const rows = node.props.tableRows || [];
  const thead = `<thead><tr>${cols
    .map(c => `<th style="text-align:left;padding:8px 12px;font-size:11px;color:#a1a1aa;border-bottom:1px solid #27272a;font-weight:600;">${escapeHtml(c)}</th>`)
    .join('')}</tr></thead>`;
  const tbody = `<tbody>${rows
    .map(
      r =>
        `<tr>${r
          .map(cell => `<td style="padding:8px 12px;font-size:12px;color:#e4e4e7;border-bottom:1px solid #27272a;font-variant-numeric:tabular-nums;">${escapeHtml(cell)}</td>`)
          .join('')}</tr>`
    )
    .join('')}</tbody>`;
  return `<table style="width:100%;border-collapse:collapse;">${thead}${tbody}</table>`;
}

export class SourceCodeEngine {
  public static compileNodeToHtml(
    node: DesignNode,
    tokens: DesignTokens,
    viewport: ViewportPreset = 'desktop',
    indent = 0
  ): string {
    if (!node.visible) return '';
    const pad = '  '.repeat(indent);
    const resolvedStyle = DesignTokenManager.resolveNodeStyle(node, tokens, viewport);
    const inlineCss = styleObjectToCss(resolvedStyle);
    const tag = node.props.tagName || (node.type === 'button' ? 'button' : node.type === 'input' ? 'input' : 'div');
    const classAttr = node.props.className ? ` class="${escapeHtml(node.props.className)}"` : '';
    const idAttr = ` data-slate-id="${escapeHtml(node.id)}"`;

    if (node.type === 'input') {
      return `${pad}<input type="${escapeHtml(node.props.inputType || 'text')}" placeholder="${escapeHtml(node.props.placeholder || '')}"${idAttr}${classAttr} style="${inlineCss}" />`;
    }

    if (node.type === 'svg') {
      return `${pad}<div${idAttr}${classAttr} style="${inlineCss}">\n${pad}  ${node.props.svgMarkup || ''}\n${pad}</div>`;
    }

    if (node.type === 'chart') {
      return `${pad}<div${idAttr}${classAttr} style="${inlineCss}">\n${pad}  ${renderChartHtml(node)}\n${pad}</div>`;
    }

    if (node.type === 'table') {
      return `${pad}<div${idAttr}${classAttr} style="${inlineCss}">\n${pad}  ${renderTableHtml(node)}\n${pad}</div>`;
    }

    if (node.type === 'image') {
      const inner = node.props.src
        ? `<img src="${escapeHtml(node.props.src)}" alt="${escapeHtml(node.props.alt || '')}" style="width:100%;height:100%;object-fit:cover;" />`
        : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#71717a;font-size:12px;">${escapeHtml(node.props.alt || 'Media Frame')}</div>`;
      return `${pad}<div${idAttr}${classAttr} style="${inlineCss}">${inner}</div>`;
    }

    const innerText = node.props.text ? escapeHtml(node.props.text) : '';
    const childrenHtml = node.children
      .map(c => this.compileNodeToHtml(c, tokens, viewport, indent + 1))
      .filter(Boolean)
      .join('\n');

    if (!childrenHtml) {
      return `${pad}<${tag}${idAttr}${classAttr} style="${inlineCss}">${innerText}</${tag}>`;
    }

    return `${pad}<${tag}${idAttr}${classAttr} style="${inlineCss}">\n${innerText ? `${pad}  ${innerText}\n` : ''}${childrenHtml}\n${pad}</${tag}>`;
  }

  public static compileProjectFiles(
    doc: DesignDocument,
    activeRoot: DesignNode,
    viewport: ViewportPreset = 'desktop'
  ): Record<string, string> {
    const tokensCss = DesignTokenManager.toCSSVariables(doc.tokens);
    const bodyHtml = this.compileNodeToHtml(activeRoot, doc.tokens, viewport, 2);

    const stylesCss = `* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  background-color: var(--color-bg-canvas, #121214);
  color: var(--color-text-primary, #f4f4f5);
  font-family: "DM Sans", system-ui, -apple-system, sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
button { cursor: pointer; }
${doc.customCSS}`;

    const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(doc.name)}</title>
  <link rel="stylesheet" href="./tokens.css" />
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
${bodyHtml}
  <script src="./app.js"></script>
</body>
</html>`;

    return {
      'index.html': indexHtml,
      'tokens.css': tokensCss,
      'styles.css': stylesCss,
      'app.js': doc.customJS,
      'document.slate.json': JSON.stringify(doc, null, 2),
    };
  }

  /**
   * Builds an isolated self-contained HTML string safe for <iframe sandbox="allow-scripts" srcDoc={...}>
   * with console bridge back to the parent console panel.
   */
  public static buildSandboxedPreviewHtml(
    doc: DesignDocument,
    activeRoot: DesignNode,
    viewport: ViewportPreset = 'desktop'
  ): string {
    const files = this.compileProjectFiles(doc, activeRoot, viewport);
    const bodyHtml = this.compileNodeToHtml(activeRoot, doc.tokens, viewport, 1);

    const safeScript = `
      (function() {
        const post = (level, args) => {
          try {
            window.parent.postMessage({
              source: 'slate-design-sandbox',
              level,
              message: Array.from(args).map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')
            }, '*');
          } catch (e) {}
        };
        const origLog = console.log;
        const origWarn = console.warn;
        const origErr = console.error;
        console.log = function() { post('log', arguments); origLog.apply(console, arguments); };
        console.warn = function() { post('warn', arguments); origWarn.apply(console, arguments); };
        console.error = function() { post('error', arguments); origErr.apply(console, arguments); };
        window.onerror = function(msg, url, line) {
          post('error', [msg + ' (line ' + line + ')']);
        };
      })();
      try {
        ${doc.customJS}
      } catch (err) {
        console.error('Runtime error:', err && err.message ? err.message : err);
      }
    `;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
${files['tokens.css']}
${files['styles.css']}
  </style>
</head>
<body>
${bodyHtml}
  <script>${safeScript}</script>
</body>
</html>`;
  }

  /**
   * Parses user-edited HTML string via DOMParser to synchronize structural text & attribute edits
   * back into the DesignNode AST without breaking existing bindings.
   */
  public static parseHtmlIntoNode(html: string, fallbackRoot: DesignNode): DesignNode {
    try {
      const parser = new DOMParser();
      const parsed = parser.parseFromString(html, 'text/html');
      const rootEl = parsed.body.firstElementChild;
      if (!rootEl) return fallbackRoot;

      const elementToNode = (el: Element): DesignNode => {
        const existingId = el.getAttribute('data-slate-id');
        const tag = el.tagName.toLowerCase();
        const children = Array.from(el.children).map(elementToNode);
        const directText = Array.from(el.childNodes)
          .filter(n => n.nodeType === Node.TEXT_NODE)
          .map(n => n.textContent?.trim() || '')
          .join(' ')
          .trim();

        let type: DesignNode['type'] = 'container';
        if (tag === 'h1' || tag === 'h2' || tag === 'h3') type = 'heading';
        else if (tag === 'p' || tag === 'span') type = 'text';
        else if (tag === 'button') type = 'button';
        else if (tag === 'input') type = 'input';
        else if (tag === 'form') type = 'form';
        else if (tag === 'header' || tag === 'nav') type = 'navbar';

        const htmlEl = el as HTMLElement;
        return {
          id: existingId || createUid(type),
          name: el.getAttribute('data-name') || `${tag.toUpperCase()} Element`,
          type,
          visible: true,
          locked: false,
          style: {
            display: (htmlEl.style?.display as any) || (children.length > 0 ? 'flex' : 'block'),
            flexDirection: (htmlEl.style?.flexDirection as any) || 'column',
            gap: htmlEl.style?.gap || '12px',
            padding: htmlEl.style?.padding || (children.length > 0 ? '16px' : undefined),
            backgroundColor: htmlEl.style?.backgroundColor || undefined,
            color: htmlEl.style?.color || undefined,
            fontSize: htmlEl.style?.fontSize || undefined,
            fontWeight: htmlEl.style?.fontWeight || undefined,
            borderRadius: htmlEl.style?.borderRadius || undefined,
          },
          props: {
            tagName: tag as any,
            text: directText || undefined,
            placeholder: el.getAttribute('placeholder') || undefined,
          },
          children,
        };
      };

      return elementToNode(rootEl);
    } catch {
      return fallbackRoot;
    }
  }
}
