/**
 * Structural inspection layer (Phase 9C, layer 2). Read-only.
 *
 * Reads the rendered page (DOM and computed geometry) and returns a hierarchy of panels, controls and
 * selected elements. It never clicks, types, scrolls or writes. It does not run in the server process:
 * the caller passes a Playwright Page that a signed-in session has already loaded, and the caller must
 * pass the authorization gate in visualInspector.ts first.
 *
 * Traversal: the main document, open shadow roots, and same-origin iframes (for example the education
 * studio's srcdoc frame). Cross-origin frames cannot be read and are skipped.
 *
 * Redaction (applied inside the page, before anything leaves it):
 *   - input, textarea and select values are never read. Only whether a value exists (boolean) is returned.
 *   - password inputs and anything inside [data-inspector-sensitive] has no label text.
 *   - email addresses are replaced with [redacted-email]; runs of 6+ digits with [redacted-number].
 *   - text is taken only from controls, headings and labels, never from arbitrary text nodes, so board
 *     object text (sticky notes, documents) is not collected.
 *   - the URL is returned without its query string.
 */
import type { Page } from "playwright";
import { authorizeViewer, InspectionRefusedError, type ViewerGate } from "./visualInspector";

export interface StructureGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  /** Relative to the window the element is drawn in (the main window, or an iframe's own window). */
  inViewport: boolean;
}

export interface StructureNode {
  index: number;
  parent: number;
  depth: number;
  tag: string;
  role: string | null;
  label: string;
  sensitive: boolean;
  inputType: string | null;
  /** Boolean only. The value itself is never read. Null for non-field elements. */
  hasValue: boolean | null;
  geometry: StructureGeometry;
  state: { disabled: boolean; selected: boolean; checked: boolean | null };
  panel: boolean;
  panelName: string | null;
  /** 0 = main document. Otherwise the ordinal of the same-origin iframe the element is in (1-based). */
  frame: number;
  /** CSS selector that finds the panel again, set for panels that carry data-panel. Otherwise null. */
  selector: string | null;
}

export interface StructureSnapshot {
  url: string;
  title: string;
  viewport: { width: number; height: number };
  /** Number of same-origin iframes that were read. */
  frames: number;
  total: number;
  truncated: boolean;
  nodes: StructureNode[];
  selected: number[];
  panels: Array<{ index: number; name: string | null; frame: number; selector: string | null }>;
  limitations: string[];
}

export const STRUCTURE_LIMITATIONS = [
  "Read-only snapshot of the rendered page. Only elements the signed-in session has already loaded are present.",
  "Traverses open shadow roots and same-origin iframes. Cross-origin iframes are not readable and are skipped.",
  "Input values are never read; fields report hasValue only.",
  "Board object text is not collected. Board objects are read from the board layer, not the DOM.",
  "Selection is read from ARIA and data attributes. Application-specific selection state with no ARIA marker is not reported.",
  "Candidates are limited to controls, landmarks, headings and labelled elements; generic containers are not listed.",
  "Geometry of elements inside an iframe is relative to that iframe, not to the main window.",
];

/**
 * Walker source that runs inside the page. Kept as a string so the compiled code cannot add helpers
 * (for example __name wrappers) that do not exist in the browser.
 */
const STRUCTURE_WALKER = `(function (opts) {
  var MAX = opts.maxNodes || 400;
  var MAXTEXT = opts.maxText || 80;
  var CANDIDATES = 'header,nav,main,aside,section,dialog,footer,form,h1,h2,h3,button,a[href],input,select,textarea,label,[role],[aria-label],[aria-selected],[aria-current],[aria-pressed],[aria-checked],[aria-expanded],[data-panel]';
  var TEXT_TAGS = /^(BUTTON|A|LABEL|H1|H2|H3)$/;
  var TEXT_ROLES = /^(button|link|tab|menuitem|heading|checkbox|radio|switch|option)$/;
  var PANEL_ROLES = /^(dialog|region|navigation|complementary|main|banner|tablist|search)$/;
  var PANEL_TAGS = /^(MAIN|NAV|ASIDE|HEADER|FOOTER|DIALOG|SECTION|FORM)$/;
  var FIELD_TAGS = /^(INPUT|TEXTAREA|SELECT)$/;
  var EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/g;
  var DIGITS = /\\d{6,}/g;

  function redact(s) {
    return String(s || '').replace(/\\s+/g, ' ').replace(EMAIL, '[redacted-email]').replace(DIGITS, '[redacted-number]').trim();
  }
  function clip(s) {
    var r = redact(s);
    return r.length > MAXTEXT ? r.slice(0, MAXTEXT) + '...' : r;
  }
  function sensitive(el) {
    return !!el.closest('[data-inspector-sensitive],[type="password"]');
  }
  function labelFor(el) {
    if (sensitive(el)) return '';
    var rootNode = el.getRootNode();
    var lb = el.getAttribute('aria-label') || '';
    if (!lb && el.getAttribute('aria-labelledby')) {
      lb = el.getAttribute('aria-labelledby').split(/\\s+/).map(function (id) {
        var n = rootNode.getElementById ? rootNode.getElementById(id) : null;
        return n ? n.textContent : '';
      }).join(' ');
    }
    if (!lb && FIELD_TAGS.test(el.tagName)) {
      if (el.id) {
        var safeId = el.id.replace(/["\\\\]/g, '');
        var l = rootNode.querySelector ? rootNode.querySelector('label[for="' + safeId + '"]') : null;
        if (l) lb = l.textContent || '';
      }
      if (!lb) lb = el.getAttribute('placeholder') || '';
    }
    var role = el.getAttribute('role');
    if (!lb && (TEXT_TAGS.test(el.tagName) || (role && TEXT_ROLES.test(role)))) {
      lb = el.textContent || '';
    }
    return clip(lb);
  }
  function geom(el) {
    var win = el.ownerDocument.defaultView || window;
    var r = el.getBoundingClientRect();
    var cs = win.getComputedStyle(el);
    var visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0;
    return {
      x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
      visible: visible,
      inViewport: visible && r.bottom > 0 && r.right > 0 && r.top < win.innerHeight && r.left < win.innerWidth
    };
  }
  function stateOf(el) {
    var role = el.getAttribute('role');
    var checked = null;
    if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) checked = !!el.checked;
    var selected = el.getAttribute('aria-selected') === 'true'
      || el.getAttribute('aria-checked') === 'true'
      || el.getAttribute('aria-pressed') === 'true'
      || ((el.getAttribute('aria-current') || 'false') !== 'false')
      || el.getAttribute('data-selected') === 'true'
      || el.getAttribute('data-state') === 'active';
    return {
      disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
      selected: selected,
      checked: checked,
      role: role
    };
  }
  function selectorOf(el) {
    var dp = el.getAttribute('data-panel');
    if (!dp) return null;
    return '[data-panel="' + dp.replace(/["\\\\]/g, '') + '"]';
  }

  var nodes = [];
  var index = new Map();
  var total = 0;
  var frameCount = 0;

  function collect(root, frameOrdinal) {
    var els = Array.prototype.slice.call(root.querySelectorAll(CANDIDATES));
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest('svg,canvas')) continue;
      total++;
      if (nodes.length >= MAX) continue;
      var parent = -1;
      var p = el.parentElement;
      while (p) {
        if (index.has(p)) { parent = index.get(p); break; }
        p = p.parentElement;
      }
      var role = el.getAttribute('role');
      var isField = FIELD_TAGS.test(el.tagName);
      var isPanel = (role && PANEL_ROLES.test(role)) || PANEL_TAGS.test(el.tagName) || el.hasAttribute('data-panel');
      var st = stateOf(el);
      var node = {
        index: nodes.length,
        parent: parent,
        depth: parent < 0 ? 0 : nodes[parent].depth + 1,
        tag: el.tagName.toLowerCase(),
        role: role,
        label: labelFor(el),
        sensitive: sensitive(el),
        inputType: el.tagName === 'INPUT' ? el.type : null,
        hasValue: isField ? (typeof el.value === 'string' && el.value.length > 0) : null,
        geometry: geom(el),
        state: { disabled: st.disabled, selected: st.selected, checked: st.checked },
        panel: !!isPanel,
        panelName: isPanel ? (el.getAttribute('data-panel') || labelFor(el) || null) : null,
        frame: frameOrdinal,
        selector: isPanel ? selectorOf(el) : null
      };
      index.set(el, nodes.length);
      nodes.push(node);
    }
    var hosts = Array.prototype.slice.call(root.querySelectorAll('*'));
    for (var j = 0; j < hosts.length; j++) {
      var h = hosts[j];
      if (h.shadowRoot) collect(h.shadowRoot, frameOrdinal);
      if (h.tagName === 'IFRAME') {
        var doc = null;
        try { doc = h.contentDocument; } catch (e) { doc = null; }
        if (doc && doc.documentElement) {
          frameCount++;
          collect(doc, frameCount);
        }
      }
    }
  }

  collect(document, 0);

  return {
    url: location.pathname,
    title: clip(document.title),
    viewport: { width: innerWidth, height: innerHeight },
    frames: frameCount,
    total: total,
    truncated: total > nodes.length,
    nodes: nodes,
    selected: nodes.filter(function (n) { return n.state.selected; }).map(function (n) { return n.index; }),
    panels: nodes.filter(function (n) { return n.panel; }).map(function (n) {
      return { index: n.index, name: n.panelName, frame: n.frame, selector: n.selector };
    })
  };
})`;

/** Reads the page without any authorization check. Use inspectStructureForViewer in all callers. */
export async function inspectStructure(
  page: Page,
  options: { maxNodes?: number; maxText?: number } = {}
): Promise<StructureSnapshot> {
  const expression = `${STRUCTURE_WALKER}(${JSON.stringify(options)})`;
  const snapshot = (await page.evaluate(expression)) as Omit<StructureSnapshot, "limitations">;
  return { ...snapshot, limitations: STRUCTURE_LIMITATIONS };
}

/** Reads the page only after the server confirms the viewer may inspect the named resource. */
export async function inspectStructureForViewer(
  page: Page,
  gate: ViewerGate,
  options: { maxNodes?: number; maxText?: number } = {}
): Promise<StructureSnapshot> {
  const viewer = await authorizeViewer(gate);
  if (!viewer.decision.allowed) {
    throw new InspectionRefusedError(viewer.decision, gate.boardId ? `board:${gate.boardId}` : "session");
  }
  return inspectStructure(page, options);
}
