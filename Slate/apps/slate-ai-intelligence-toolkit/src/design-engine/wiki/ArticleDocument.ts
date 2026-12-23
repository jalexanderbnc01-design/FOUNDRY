import { DesignNode, DesignStyle, WikiArticleMetadata, WikiStructureItem, WikiStructureKind } from '../types';
import { createUid } from '../registry/ComponentRegistry';

export interface ArticleImportResult {
  root: DesignNode;
  metadata: WikiArticleMetadata;
  sanitizedHtml: string;
}

const SUPPORTED_TAGS = new Set([
  'article', 'aside', 'blockquote', 'div', 'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'img', 'li', 'main', 'nav', 'ol', 'p', 'section', 'span', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
  'tr', 'ul', 'a', 'br',
]);
const DOCUMENT_WRAPPER_TAGS = new Set(['html', 'head', 'body', 'title']);
const REMOVED_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'style', 'link', 'meta', 'base']);

function sourceHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function cssValue(style: string, property: string): string | undefined {
  const match = style.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i'));
  return match?.[1]?.trim() || undefined;
}

function styleFromElement(element: HTMLElement, hasChildren: boolean): DesignStyle {
  const style = element.getAttribute('style') || '';
  const display = cssValue(style, 'display') as DesignStyle['display'];
  const alignItems = cssValue(style, 'align-items') as DesignStyle['alignItems'];
  const justifyContent = cssValue(style, 'justify-content') as DesignStyle['justifyContent'];
  const flexDirection = cssValue(style, 'flex-direction') as DesignStyle['flexDirection'];
  return {
    display: display || (hasChildren ? 'flex' : 'block'),
    flexDirection: flexDirection || (hasChildren ? 'column' : undefined),
    alignItems,
    justifyContent,
    gap: cssValue(style, 'gap'),
    padding: cssValue(style, 'padding'),
    margin: cssValue(style, 'margin'),
    backgroundColor: cssValue(style, 'background-color'),
    color: cssValue(style, 'color'),
    borderWidth: cssValue(style, 'border-width'),
    borderColor: cssValue(style, 'border-color'),
    borderStyle: cssValue(style, 'border-style') as DesignStyle['borderStyle'],
    borderRadius: cssValue(style, 'border-radius'),
    fontFamily: cssValue(style, 'font-family'),
    fontSize: cssValue(style, 'font-size'),
    fontWeight: cssValue(style, 'font-weight'),
    lineHeight: cssValue(style, 'line-height'),
    textAlign: cssValue(style, 'text-align') as DesignStyle['textAlign'],
    width: cssValue(style, 'width'),
    height: cssValue(style, 'height'),
  };
}

function safeUrl(value: string | null): string | undefined {
  if (!value) return undefined;
  if (/^javascript:/i.test(value.trim())) return undefined;
  if (/^(https?:|data:image\/)/i.test(value.trim())) return value.trim();
  return undefined;
}

function directText(element: Element): string {
  return Array.from(element.childNodes)
    .filter(node => node.nodeType === 3)
    .map(node => node.textContent || '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nodeTypeFor(tag: string): DesignNode['type'] {
  if (/^h[1-6]$/.test(tag)) return 'heading';
  if (tag === 'p' || tag === 'span' || tag === 'a' || tag === 'li' || tag === 'blockquote' || tag === 'figcaption') return 'text';
  if (tag === 'img') return 'image';
  if (tag === 'table') return 'table';
  if (tag === 'nav' || tag === 'header') return 'navbar';
  return 'container';
}

function sanitizeDocument(document: Document, unsupported: Set<string>): void {
  Array.from(document.querySelectorAll('*')).forEach(element => {
    const tag = element.tagName.toLowerCase();
    if (REMOVED_TAGS.has(tag)) {
      element.remove();
      unsupported.add(`<${tag}>`);
      return;
    }
    if (!SUPPORTED_TAGS.has(tag) && !DOCUMENT_WRAPPER_TAGS.has(tag)) {
      unsupported.add(`<${tag}>`);
    }
    Array.from(element.attributes).forEach(attribute => {
      if (attribute.name.toLowerCase().startsWith('on')) element.removeAttribute(attribute.name);
      if (['href', 'src'].includes(attribute.name.toLowerCase()) && !safeUrl(attribute.value)) element.removeAttribute(attribute.name);
    });
  });
}

function parseTable(element: Element): { columns: string[]; rows: string[][] } {
  const rows = Array.from(element.querySelectorAll('tr')).map(row => Array.from(row.children).map(cell => (cell.textContent || '').trim()));
  const header = element.querySelector('thead tr') || element.querySelector('tr');
  const columns = header ? Array.from(header.children).map(cell => (cell.textContent || '').trim()) : [];
  const bodyRows = header && rows.length > 0 ? rows.slice(1) : rows;
  return { columns: columns.length ? columns : ['Content'], rows: bodyRows.length ? bodyRows : [['']] };
}

function elementToNode(element: Element, unsupported: Set<string>): DesignNode | null {
  const tag = element.tagName.toLowerCase();
  if (REMOVED_TAGS.has(tag)) return null;
  if (!SUPPORTED_TAGS.has(tag)) {
    unsupported.add(`<${tag}>`);
    return Array.from(element.children).map(child => elementToNode(child, unsupported)).find(Boolean) || null;
  }
  const children = Array.from(element.children)
    .map(child => elementToNode(child, unsupported))
    .filter((child): child is DesignNode => Boolean(child));
  const type = nodeTypeFor(tag);
  const text = directText(element);
  const node: DesignNode = {
    id: element.getAttribute('data-slate-id') || createUid(`wiki_${type}`),
    name: element.getAttribute('data-name') || element.getAttribute('aria-label') || `${tag.toUpperCase()} Element`,
    type,
    visible: true,
    locked: false,
    style: styleFromElement(element as HTMLElement, children.length > 0),
    props: {
      tagName: tag as DesignNode['props']['tagName'],
      sourceTag: tag,
      text: text || undefined,
      href: tag === 'a' ? safeUrl(element.getAttribute('href') || '') : undefined,
      src: tag === 'img' ? safeUrl(element.getAttribute('src')) : undefined,
      alt: tag === 'img' ? element.getAttribute('alt') || undefined : undefined,
      className: element.getAttribute('class') || undefined,
    },
    children,
  };
  if (tag === 'table') {
    const table = parseTable(element);
    node.props.tableColumns = table.columns;
    node.props.tableRows = table.rows;
  }
  return node;
}

function structureKind(node: DesignNode, index: number, root: DesignNode): WikiStructureKind | null {
  const tag = node.props.sourceTag || node.props.tagName || '';
  const label = `${node.name} ${node.props.text || ''} ${node.props.className || ''}`.toLowerCase();
  if (node.type === 'heading') {
    if (tag === 'h1') return 'title';
    if (/reference|citation|source/.test(label)) return 'references';
    return tag === 'h2' ? 'section' : 'subsection';
  }
  if (node.type === 'table') return 'table';
  if (node.type === 'image') return 'illustration';
  if (/technical|specification|measurement|material|property|reference-panel/.test(label)) return 'technical-reference';
  if (/related|further reading/.test(label)) return 'related-information';
  if (index === 1 && root.children[index] === node && node.type === 'text') return 'introduction';
  if (node.type === 'text' && /\[cite[-_]|\(cite/i.test(node.props.text || '')) return 'citation';
  return null;
}

export function recognizeArticleStructure(root: DesignNode): WikiStructureItem[] {
  const items: WikiStructureItem[] = [];
  const visit = (node: DesignNode, index: number) => {
    const kind = structureKind(node, index, root);
    if (kind) items.push({ id: createUid('wiki_structure'), nodeId: node.id, kind, label: node.props.text?.slice(0, 100) || node.name, level: /^h[1-6]$/.test(node.props.sourceTag || '') ? Number((node.props.sourceTag || 'h2').slice(1)) : undefined });
    node.children.forEach((child, childIndex) => visit(child, childIndex));
  };
  root.children.forEach((child, index) => visit(child, index));
  return items;
}

export function createArticleRoot(): DesignNode {
  return {
    id: 'wiki_article_root',
    name: 'Wiki Article',
    type: 'container',
    visible: true,
    locked: false,
    style: { display: 'flex', flexDirection: 'column', gap: '18px', padding: '32px', width: '100%', minHeight: '720px', backgroundColor: '#18181b', color: '#f4f4f5' },
    props: { tagName: 'article', sourceTag: 'article' },
    children: [
      { id: 'wiki_article_title', name: 'Article title', type: 'heading', visible: true, locked: false, style: { fontSize: '32px', fontWeight: '700', lineHeight: '1.15' }, props: { tagName: 'h1', sourceTag: 'h1', text: 'Untitled Wiki Article' }, children: [] },
      { id: 'wiki_article_intro', name: 'Introduction', type: 'text', visible: true, locked: false, style: { fontSize: '15px', lineHeight: '1.65', color: '#d4d4d8' }, props: { tagName: 'p', sourceTag: 'p', text: 'Import an HTML article or use the existing research and AI editing controls to begin.' }, children: [] },
      { id: 'wiki_article_section', name: 'Main section', type: 'container', visible: true, locked: false, style: { display: 'flex', flexDirection: 'column', gap: '10px', padding: '18px', borderWidth: '1px', borderColor: '#27272a', borderStyle: 'solid', borderRadius: '6px' }, props: { tagName: 'section', sourceTag: 'section' }, children: [
        { id: 'wiki_article_section_title', name: 'Section heading', type: 'heading', visible: true, locked: false, style: { fontSize: '21px', fontWeight: '650' }, props: { tagName: 'h2', sourceTag: 'h2', text: 'Overview' }, children: [] },
        { id: 'wiki_article_section_body', name: 'Section body', type: 'text', visible: true, locked: false, style: { fontSize: '14px', lineHeight: '1.6', color: '#d4d4d8' }, props: { tagName: 'p', sourceTag: 'p', text: 'This editable article section preserves the existing Design Engine AST and revision history.' }, children: [] },
      ] },
    ],
  };
}

export function importArticleHtml(sourceHtml: string, sourceName = 'Imported article.html'): ArticleImportResult {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(sourceHtml, 'text/html');
  const unsupported = new Set<string>();
  sanitizeDocument(parsed, unsupported);
  const sourceRoot = parsed.body.querySelector('article, main') || parsed.body;
  const children = Array.from(sourceRoot.children).map(child => elementToNode(child, unsupported)).filter((child): child is DesignNode => Boolean(child));
  const root = createArticleRoot();
  root.children = children.length ? children : root.children;
  const metadata: WikiArticleMetadata = {
    sourceName,
    sourceHtml,
    importedAt: new Date().toISOString(),
    sourceRevisionId: `wiki_src_${sourceHash(sourceHtml)}`,
    unsupportedElements: Array.from(unsupported).sort(),
    structure: recognizeArticleStructure(root),
  };
  return { root, metadata, sanitizedHtml: parsed.body.innerHTML };
}

export function createArticleMetadata(sourceName = 'Prototype Wiki article'): WikiArticleMetadata {
  const root = createArticleRoot();
  return { sourceName, sourceHtml: '', importedAt: new Date().toISOString(), sourceRevisionId: `wiki_src_${sourceHash(sourceName)}`, unsupportedElements: [], structure: recognizeArticleStructure(root) };
}
