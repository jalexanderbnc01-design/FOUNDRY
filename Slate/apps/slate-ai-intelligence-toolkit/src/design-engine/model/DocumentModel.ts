import {
  DesignDocument,
  DesignNode,
  DesignTemplate,
  SlideDocument,
  SlideMasterId,
  WorkspaceMode,
} from '../types';
import { DEFAULT_DESIGN_TOKENS } from '../tokens/DesignTokenManager';
import { createUid, ComponentRegistry } from '../registry/ComponentRegistry';

// ============================================================================
// TREE MANIPULATION HELPERS
// ============================================================================

export function findNodeById(root: DesignNode, id: string): DesignNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return null;
}

export function findParentNode(root: DesignNode, targetId: string): DesignNode | null {
  for (const child of root.children) {
    if (child.id === targetId) return root;
    const deeper = findParentNode(child, targetId);
    if (deeper) return deeper;
  }
  return null;
}

export function updateNodeById(
  root: DesignNode,
  id: string,
  updater: (node: DesignNode) => DesignNode
): DesignNode {
  if (root.id === id) {
    return updater(root);
  }
  return {
    ...root,
    children: root.children.map(child => updateNodeById(child, id, updater)),
  };
}

export function insertChildNode(
  root: DesignNode,
  parentId: string,
  newNode: DesignNode,
  index?: number
): DesignNode {
  return updateNodeById(root, parentId, parent => {
    const next = [...parent.children];
    if (index === undefined || index < 0 || index > next.length) {
      next.push(newNode);
    } else {
      next.splice(index, 0, newNode);
    }
    return { ...parent, children: next };
  });
}

export function deleteNodesById(root: DesignNode, ids: string[]): DesignNode {
  const idSet = new Set(ids);
  return {
    ...root,
    children: root.children
      .filter(c => !idSet.has(c.id))
      .map(c => deleteNodesById(c, ids)),
  };
}

export function duplicateNodesById(root: DesignNode, ids: string[]): { root: DesignNode; newIds: string[] } {
  const newIds: string[] = [];
  const walk = (node: DesignNode): DesignNode => {
    const nextChildren: DesignNode[] = [];
    for (const child of node.children) {
      const processedChild = walk(child);
      nextChildren.push(processedChild);
      if (ids.includes(child.id)) {
        const cloned = ComponentRegistry.rekeyNodeTree(child);
        cloned.name = `${child.name} Copy`;
        if (cloned.style.position === 'absolute') {
          cloned.style = {
            ...cloned.style,
            left: (cloned.style.left || 0) + 16,
            top: (cloned.style.top || 0) + 16,
          };
        }
        newIds.push(cloned.id);
        nextChildren.push(cloned);
      }
    }
    return { ...node, children: nextChildren };
  };
  return { root: walk(root), newIds };
}

export function moveNodeOrder(
  root: DesignNode,
  nodeId: string,
  direction: 'up' | 'down' | 'front' | 'back'
): DesignNode {
  const walk = (node: DesignNode): DesignNode => {
    const idx = node.children.findIndex(c => c.id === node.id ? false : c.id === nodeId);
    if (idx !== -1) {
      const arr = [...node.children];
      const [target] = arr.splice(idx, 1);
      if (direction === 'up' && idx > 0) arr.splice(idx - 1, 0, target);
      else if (direction === 'down' && idx < arr.length) arr.splice(idx + 1, 0, target);
      else if (direction === 'back') arr.unshift(target);
      else if (direction === 'front') arr.push(target);
      else arr.splice(idx, 0, target);
      return { ...node, children: arr };
    }
    return { ...node, children: node.children.map(walk) };
  };
  return walk(root);
}

export function groupNodesIntoContainer(
  root: DesignNode,
  selectedIds: string[]
): { root: DesignNode; groupId: string | null } {
  if (selectedIds.length < 2) return { root, groupId: null };
  const firstParent = findParentNode(root, selectedIds[0]);
  if (!firstParent) return { root, groupId: null };

  const idSet = new Set(selectedIds);
  const childrenToGroup = firstParent.children.filter(c => idSet.has(c.id));
  if (childrenToGroup.length < 2) return { root, groupId: null };

  const groupNode: DesignNode = {
    id: createUid('group'),
    name: 'Grouped Container',
    type: 'flex',
    visible: true,
    locked: false,
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      padding: '12px',
      borderWidth: '1px',
      borderColor: '#3f3f46',
      borderStyle: 'dashed',
      borderRadius: '4px',
      width: '100%',
    },
    props: { tagName: 'div' },
    children: childrenToGroup,
  };

  const nextRoot = updateNodeById(root, firstParent.id, parent => {
    const firstIdx = parent.children.findIndex(c => idSet.has(c.id));
    const remaining = parent.children.filter(c => !idSet.has(c.id));
    remaining.splice(firstIdx, 0, groupNode);
    return { ...parent, children: remaining };
  });

  return { root: nextRoot, groupId: groupNode.id };
}

export function ungroupContainerNode(root: DesignNode, groupId: string): DesignNode {
  const parent = findParentNode(root, groupId);
  const groupNode = findNodeById(root, groupId);
  if (!parent || !groupNode || groupNode.children.length === 0) return root;

  return updateNodeById(root, parent.id, p => {
    const idx = p.children.findIndex(c => c.id === groupId);
    const next = [...p.children];
    next.splice(idx, 1, ...groupNode.children);
    return { ...p, children: next };
  });
}

// ============================================================================
// WORKSPACE PRESETS & 10-SLIDE PITCH DECK
// ============================================================================

export function createApplicationPreset(): DesignNode {
  return {
    id: 'root_app',
    name: 'Application Root',
    type: 'container',
    visible: true,
    locked: false,
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: '16px',
      padding: '24px',
      minHeight: '680px',
      width: '100%',
      backgroundColor: '#121214',
      color: '#f4f4f5',
    },
    tokenBindings: {
      backgroundColor: 'colors.bg-canvas',
      color: 'colors.text-primary',
      padding: 'spacing.space-lg',
      gap: 'spacing.space-md',
    },
    props: { tagName: 'main' },
    children: [
      {
        id: 'app_nav',
        name: 'Top Navigation Bar',
        type: 'navbar',
        visible: true,
        locked: false,
        style: {
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 20px',
          backgroundColor: '#18181b',
          borderWidth: '1px',
          borderColor: '#27272a',
          borderStyle: 'solid',
          borderRadius: '4px',
        },
        tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
        props: { tagName: 'header' },
        children: [
          {
            id: 'app_brand',
            name: 'App Brand',
            type: 'heading',
            visible: true,
            locked: false,
            style: { fontSize: '15px', fontWeight: '700', color: '#f4f4f5' },
            tokenBindings: { color: 'colors.text-primary' },
            props: { text: 'SLATE RUNTIME CONSOLE', tagName: 'span' },
            children: [],
          },
          {
            id: 'app_cta',
            name: 'Run Benchmark CTA',
            type: 'button',
            visible: true,
            locked: false,
            style: { padding: '7px 14px', fontSize: '12px' },
            tokenBindings: { backgroundColor: 'colors.accent-amber' },
            props: { text: 'Deploy Local Worker', tagName: 'button', variant: 'primary' },
            children: [],
          },
        ],
      },
      {
        id: 'app_kpi_grid',
        name: 'Telemetry KPI Row',
        type: 'grid',
        visible: true,
        locked: false,
        style: {
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '16px',
          width: '100%',
        },
        tokenBindings: { gap: 'spacing.space-md' },
        props: { tagName: 'section' },
        children: [
          {
            id: 'kpi_1',
            name: 'Latency Card',
            type: 'card',
            visible: true,
            locked: false,
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
            },
            tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
            props: { tagName: 'div' },
            children: [
              {
                id: 'kpi_1_l',
                name: 'Label',
                type: 'text',
                visible: true,
                locked: false,
                style: { fontSize: '11px', color: '#a1a1aa' },
                props: { text: 'Median Inference Latency', tagName: 'span' },
                children: [],
              },
              {
                id: 'kpi_1_v',
                name: 'Value',
                type: 'heading',
                visible: true,
                locked: false,
                style: { fontSize: '24px', fontWeight: '700', color: '#10b981' },
                props: { text: '14.2 ms', tagName: 'h3' },
                children: [],
              },
            ],
          },
          {
            id: 'kpi_2',
            name: 'Throughput Card',
            type: 'card',
            visible: true,
            locked: false,
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
            },
            tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
            props: { tagName: 'div' },
            children: [
              {
                id: 'kpi_2_l',
                name: 'Label',
                type: 'text',
                visible: true,
                locked: false,
                style: { fontSize: '11px', color: '#a1a1aa' },
                props: { text: 'Token Throughput', tagName: 'span' },
                children: [],
              },
              {
                id: 'kpi_2_v',
                name: 'Value',
                type: 'heading',
                visible: true,
                locked: false,
                style: { fontSize: '24px', fontWeight: '700', color: '#f59e0b' },
                tokenBindings: { color: 'colors.accent-amber' },
                props: { text: '84.6 tok/s', tagName: 'h3' },
                children: [],
              },
            ],
          },
          {
            id: 'kpi_3',
            name: 'Model Health Card',
            type: 'card',
            visible: true,
            locked: false,
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
            },
            tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
            props: { tagName: 'div' },
            children: [
              {
                id: 'kpi_3_l',
                name: 'Label',
                type: 'text',
                visible: true,
                locked: false,
                style: { fontSize: '11px', color: '#a1a1aa' },
                props: { text: 'Active Local Model', tagName: 'span' },
                children: [],
              },
              {
                id: 'kpi_3_v',
                name: 'Value',
                type: 'heading',
                visible: true,
                locked: false,
                style: { fontSize: '20px', fontWeight: '700', color: '#f4f4f5' },
                props: { text: 'qwen3-coder', tagName: 'h3' },
                children: [],
              },
            ],
          },
        ],
      },
      {
        id: 'app_split',
        name: 'Workspace Split Grid',
        type: 'grid',
        visible: true,
        locked: false,
        style: {
          display: 'grid',
          gridTemplateColumns: '1.4fr 1fr',
          gap: '16px',
          width: '100%',
        },
        props: { tagName: 'section' },
        children: [
          {
            id: 'app_chart',
            name: 'Throughput Chart',
            type: 'chart',
            visible: true,
            locked: false,
            style: {
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
              minHeight: '220px',
            },
            tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
            props: {
              chartType: 'bar',
              chartTitle: 'Local Runtime Throughput by Model',
              chartData: [
                { label: 'Qwen3', value: 86 },
                { label: 'DeepSeek', value: 72 },
                { label: 'Gemma4', value: 94 },
                { label: 'Llama3.1', value: 68 },
              ],
            },
            children: [],
          },
          {
            id: 'app_form',
            name: 'Worker Config Form',
            type: 'form',
            visible: true,
            locked: false,
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
            },
            tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
            props: { tagName: 'form' },
            children: [
              {
                id: 'app_form_title',
                name: 'Form Heading',
                type: 'heading',
                visible: true,
                locked: false,
                style: { fontSize: '14px', fontWeight: '600', color: '#f4f4f5' },
                props: { text: 'Endpoint Routing', tagName: 'h3' },
                children: [],
              },
              {
                id: 'app_form_input',
                name: 'Host Input',
                type: 'input',
                visible: true,
                locked: false,
                style: {
                  padding: '8px 12px',
                  backgroundColor: '#121214',
                  color: '#f4f4f5',
                  borderWidth: '1px',
                  borderColor: '#27272a',
                  borderStyle: 'solid',
                  borderRadius: '4px',
                  fontSize: '12px',
                },
                props: { placeholder: 'http://127.0.0.1:11434', inputType: 'text', tagName: 'input' },
                children: [],
              },
              {
                id: 'app_form_btn',
                name: 'Apply Config Button',
                type: 'button',
                visible: true,
                locked: false,
                style: { padding: '8px 14px', fontSize: '12px' },
                props: { text: 'Verify Connection', tagName: 'button', variant: 'primary', buttonType: 'submit' },
                children: [],
              },
            ],
          },
        ],
      },
      {
        id: 'app_table',
        name: 'Active Workers Table',
        type: 'table',
        visible: true,
        locked: false,
        style: {
          backgroundColor: '#18181b',
          borderWidth: '1px',
          borderColor: '#27272a',
          borderStyle: 'solid',
          borderRadius: '4px',
          width: '100%',
        },
        tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
        props: {
          tableColumns: ['Service Node', 'Provider Adapter', 'Latency', 'Status'],
          tableRows: [
            ['Slate Design Engine', 'Ollama Direct Local', '9.4ms', 'Ready'],
            ['Token Binding Bus', 'DesignTokenManager', '0.8ms', 'Synchronized'],
            ['Presentation Export', 'PptxGenJS + HTML', '22.1ms', 'Ready'],
          ],
        },
        children: [],
      },
    ],
  };
}

export function createWebsitePreset(): DesignNode {
  return {
    id: 'root_web',
    name: 'Website Root',
    type: 'container',
    visible: true,
    locked: false,
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: '24px',
      padding: '28px',
      minHeight: '680px',
      width: '100%',
      backgroundColor: '#121214',
      color: '#f4f4f5',
    },
    tokenBindings: { backgroundColor: 'colors.bg-canvas', color: 'colors.text-primary' },
    props: { tagName: 'main' },
    children: [
      {
        id: 'web_nav',
        name: 'Site Navigation',
        type: 'navbar',
        visible: true,
        locked: false,
        style: {
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '14px 20px',
          borderWidth: '1px',
          borderColor: '#27272a',
          borderStyle: 'solid',
          backgroundColor: '#18181b',
          borderRadius: '4px',
        },
        props: { tagName: 'header' },
        children: [
          {
            id: 'web_brand',
            name: 'Brand Wordmark',
            type: 'heading',
            visible: true,
            locked: false,
            style: { fontSize: '16px', fontWeight: '700', color: '#f4f4f5' },
            props: { text: 'VERIDIAN LABS', tagName: 'span' },
            children: [],
          },
          {
            id: 'web_cta',
            name: 'Header Action',
            type: 'button',
            visible: true,
            locked: false,
            style: { padding: '7px 16px', fontSize: '12px' },
            props: { text: 'Request Access', tagName: 'button', variant: 'primary' },
            children: [],
          },
        ],
      },
      {
        id: 'web_hero',
        name: 'Hero Split Container',
        type: 'grid',
        visible: true,
        locked: false,
        style: {
          display: 'grid',
          gridTemplateColumns: '1.2fr 1fr',
          gap: '24px',
          padding: '28px',
          backgroundColor: '#18181b',
          borderWidth: '1px',
          borderColor: '#27272a',
          borderStyle: 'solid',
          borderRadius: '4px',
          alignItems: 'center',
        },
        props: { tagName: 'section' },
        children: [
          {
            id: 'web_hero_copy',
            name: 'Hero Copy Column',
            type: 'flex',
            visible: true,
            locked: false,
            style: { display: 'flex', flexDirection: 'column', gap: '14px' },
            props: { tagName: 'div' },
            children: [
              {
                id: 'web_h1',
                name: 'Hero Headline',
                type: 'heading',
                visible: true,
                locked: false,
                style: { fontSize: '32px', fontWeight: '700', lineHeight: '1.15', color: '#f4f4f5' },
                tokenBindings: { color: 'colors.text-primary' },
                props: { text: 'Deterministic Visual Engineering for Local Teams', tagName: 'h1' },
                children: [],
              },
              {
                id: 'web_p',
                name: 'Hero Subhead',
                type: 'text',
                visible: true,
                locked: false,
                style: { fontSize: '14px', lineHeight: '1.6', color: '#a1a1aa' },
                tokenBindings: { color: 'colors.text-secondary' },
                props: {
                  text: 'Build interactive HTML prototypes, centralized design tokens, and synchronized executive pitch decks inside one unified architecture.',
                  tagName: 'p',
                },
                children: [],
              },
              {
                id: 'web_btn_row',
                name: 'CTA Row',
                type: 'flex',
                visible: true,
                locked: false,
                style: { display: 'flex', flexDirection: 'row', gap: '10px' },
                props: { tagName: 'div' },
                children: [
                  {
                    id: 'web_cta_1',
                    name: 'Primary CTA',
                    type: 'button',
                    visible: true,
                    locked: false,
                    style: { padding: '10px 18px', fontSize: '13px' },
                    props: { text: 'Launch Studio', tagName: 'button', variant: 'primary' },
                    children: [],
                  },
                  {
                    id: 'web_cta_2',
                    name: 'Secondary CTA',
                    type: 'button',
                    visible: true,
                    locked: false,
                    style: { padding: '10px 18px', fontSize: '13px' },
                    props: { text: 'Read Architecture', tagName: 'button', variant: 'secondary' },
                    children: [],
                  },
                ],
              },
            ],
          },
          {
            id: 'web_hero_svg',
            name: 'Pipeline Schematic',
            type: 'svg',
            visible: true,
            locked: false,
            style: {
              padding: '20px',
              backgroundColor: '#121214',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '200px',
            },
            props: {
              svgMarkup: `<svg viewBox="0 0 260 120" width="260" height="120" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="10" y="16" width="70" height="88" rx="4" stroke="#f59e0b" stroke-width="1.5" fill="#18181b"/>
  <text x="45" y="64" text-anchor="middle" fill="#f4f4f5" font-size="11" font-family="monospace">DESIGN</text>
  <path d="M80 60 L105 60" stroke="#f59e0b" stroke-width="1.5"/>
  <rect x="105" y="16" width="60" height="88" rx="4" stroke="#3f3f46" stroke-width="1.5" fill="#18181b"/>
  <text x="135" y="64" text-anchor="middle" fill="#a1a1aa" font-size="11" font-family="monospace">AST</text>
  <path d="M165 60 L190 60" stroke="#10b981" stroke-width="1.5"/>
  <rect x="190" y="16" width="60" height="88" rx="4" stroke="#10b981" stroke-width="1.5" fill="#18181b"/>
  <text x="220" y="64" text-anchor="middle" fill="#10b981" font-size="11" font-family="monospace">EXPORT</text>
</svg>`,
            },
            children: [],
          },
        ],
      },
    ],
  };
}

export function createDashboardPreset(): DesignNode {
  return {
    id: 'root_dash',
    name: 'Dashboard Root',
    type: 'container',
    visible: true,
    locked: false,
    style: {
      display: 'flex',
      flexDirection: 'column',
      gap: '16px',
      padding: '20px',
      minHeight: '680px',
      width: '100%',
      backgroundColor: '#121214',
      color: '#f4f4f5',
    },
    props: { tagName: 'main' },
    children: [
      {
        id: 'dash_hdr',
        name: 'Dashboard Header',
        type: 'flex',
        visible: true,
        locked: false,
        style: {
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          backgroundColor: '#18181b',
          borderWidth: '1px',
          borderColor: '#27272a',
          borderStyle: 'solid',
          borderRadius: '4px',
        },
        props: { tagName: 'header' },
        children: [
          {
            id: 'dash_title',
            name: 'Title',
            type: 'heading',
            visible: true,
            locked: false,
            style: { fontSize: '18px', fontWeight: '600', color: '#f4f4f5' },
            props: { text: 'GPU Inference Cluster — Node Operations', tagName: 'h2' },
            children: [],
          },
          {
            id: 'dash_btn',
            name: 'Refresh CTA',
            type: 'button',
            visible: true,
            locked: false,
            style: { padding: '6px 14px', fontSize: '12px' },
            props: { text: 'Export Telemetry CSV', tagName: 'button', variant: 'secondary' },
            children: [],
          },
        ],
      },
      {
        id: 'dash_charts',
        name: 'Dual Analytics Grid',
        type: 'grid',
        visible: true,
        locked: false,
        style: {
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '16px',
        },
        props: { tagName: 'section' },
        children: [
          {
            id: 'dash_c1',
            name: 'Utilization Chart',
            type: 'chart',
            visible: true,
            locked: false,
            style: {
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
              minHeight: '210px',
            },
            props: {
              chartType: 'area',
              chartTitle: 'VRAM Allocation (%)',
              chartData: [
                { label: '00:00', value: 42 },
                { label: '04:00', value: 58 },
                { label: '08:00', value: 76 },
                { label: '12:00', value: 89 },
                { label: '16:00', value: 64 },
              ],
            },
            children: [],
          },
          {
            id: 'dash_c2',
            name: 'Latency Chart',
            type: 'chart',
            visible: true,
            locked: false,
            style: {
              padding: '16px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
              minHeight: '210px',
            },
            props: {
              chartType: 'bar',
              chartTitle: 'Requests per Second by Endpoint',
              chartData: [
                { label: '/chat', value: 140 },
                { label: '/gen', value: 195 },
                { label: '/embed', value: 240 },
                { label: '/tags', value: 62 },
              ],
            },
            children: [],
          },
        ],
      },
      {
        id: 'dash_tbl',
        name: 'Cluster Nodes Table',
        type: 'table',
        visible: true,
        locked: false,
        style: {
          backgroundColor: '#18181b',
          borderWidth: '1px',
          borderColor: '#27272a',
          borderStyle: 'solid',
          borderRadius: '4px',
        },
        props: {
          tableColumns: ['Worker ID', 'Loaded Weights', 'VRAM', 'Temp', 'State'],
          tableRows: [
            ['w-01', 'qwen3-coder:latest', '18.0 GB', '61°C', 'Active'],
            ['w-02', 'deepseek-r1:latest', '5.2 GB', '54°C', 'Idle'],
            ['w-03', 'nomic-embed-text:latest', '0.3 GB', '46°C', 'Active'],
          ],
        },
        children: [],
      },
    ],
  };
}

export function createSlideFromMaster(
  index: number,
  title: string,
  subtitle: string,
  bullets: string[],
  masterId: SlideMasterId,
  notes: string,
  extraNode?: DesignNode
): SlideDocument {
  const slideRoot: DesignNode = {
    id: createUid('slide_root'),
    name: `Slide ${index} Root`,
    type: 'container',
    visible: true,
    locked: false,
    style: {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: masterId === 'title-hero' ? 'center' : 'flex-start',
      gap: '20px',
      padding: '44px',
      width: '100%',
      minHeight: '540px',
      backgroundColor: '#121214',
      color: '#f4f4f5',
    },
    tokenBindings: {
      backgroundColor: 'colors.bg-canvas',
      color: 'colors.text-primary',
    },
    props: { tagName: 'section' },
    children: [
      {
        id: createUid('s_kicker'),
        name: 'Slide Kicker',
        type: 'text',
        visible: true,
        locked: false,
        style: { fontSize: '12px', fontWeight: '600', color: '#f59e0b', letterSpacing: '0.06em' },
        tokenBindings: { color: 'colors.accent-amber' },
        props: { text: `SLIDE ${String(index).padStart(2, '0')} · SLATE DESIGN ENGINE`, tagName: 'span' },
        children: [],
      },
      {
        id: createUid('s_title'),
        name: 'Slide Headline',
        type: 'heading',
        visible: true,
        locked: false,
        style: { fontSize: masterId === 'title-hero' ? '38px' : '28px', fontWeight: '700', color: '#f4f4f5', lineHeight: '1.15' },
        tokenBindings: { color: 'colors.text-primary' },
        props: { text: title, tagName: 'h1' },
        children: [],
      },
      {
        id: createUid('s_sub'),
        name: 'Slide Subtitle',
        type: 'text',
        visible: true,
        locked: false,
        style: { fontSize: '16px', color: '#a1a1aa', lineHeight: '1.45' },
        tokenBindings: { color: 'colors.text-secondary' },
        props: { text: subtitle, tagName: 'p' },
        children: [],
      },
      {
        id: createUid('s_body'),
        name: 'Slide Content Grid',
        type: 'grid',
        visible: true,
        locked: false,
        style: {
          display: 'grid',
          gridTemplateColumns: extraNode ? '1fr 1fr' : '1fr',
          gap: '20px',
          width: '100%',
        },
        props: { tagName: 'div' },
        children: [
          {
            id: createUid('s_bullets_box'),
            name: 'Key Points Card',
            type: 'container',
            visible: true,
            locked: false,
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              padding: '20px',
              backgroundColor: '#18181b',
              borderWidth: '1px',
              borderColor: '#27272a',
              borderStyle: 'solid',
              borderRadius: '4px',
            },
            tokenBindings: { backgroundColor: 'colors.bg-surface', borderColor: 'colors.border-subtle' },
            props: { tagName: 'div' },
            children: bullets.map((b, i) => ({
              id: createUid(`bullet_${i}`),
              name: `Point ${i + 1}`,
              type: 'text',
              visible: true,
              locked: false,
              style: { fontSize: '14px', color: '#e4e4e7', lineHeight: '1.5' },
              props: { text: `• ${b}`, tagName: 'p' },
              children: [],
            })),
          },
          ...(extraNode ? [extraNode] : []),
        ],
      },
    ],
  };

  return {
    id: createUid('slide'),
    title,
    masterId,
    notes,
    rootNode: slideRoot,
  };
}

export function createTenSlidePitchDeckPreset(): SlideDocument[] {
  return [
    createSlideFromMaster(
      1,
      'SLATE HTML Design Engine',
      'Unified Visual Architecture for Working Prototypes (#06) & Ten-Slide Presentations (#39)',
      [
        'Single AST document model shared across apps, websites, dashboards, and slide decks',
        'Live design token propagation with zero external SaaS lock-in',
        'Local Ollama synthesis (127.0.0.1:11434) producing editable canvas nodes',
      ],
      'title-hero',
      'Open with the thesis: Slate does not need disconnected tools for prototyping and executive pitch decks—both share one deterministic HTML Design Engine.'
    ),
    createSlideFromMaster(
      2,
      'The Problem: Fragmented Tooling Chains',
      'Teams waste engineering cycles rebuilding UI prototypes into slide decks',
      [
        'Static mockups drift away from real HTML/CSS constraints and responsive breakpoints',
        'Presentation tools cannot import live interactive components, tables, or token scales',
        'Cloud AI builders output uneditable blobs rather than inspectable AST trees',
      ],
      'two-column',
      'Emphasize the handoff gap between Figma/Canva slides and real HTML/CSS engineering.'
    ),
    createSlideFromMaster(
      3,
      'Shared Document AST Architecture',
      'Ten decoupled subsystems built for direct mounting into Slate Electron',
      [
        'DocumentModel + DesignTokenManager + ComponentRegistry + LayoutEngine',
        'Synchronized SourceCodeEngine emitting HTML, CSS, JS, and isolated iframe previews',
        'Zero dependency on the outer prototype shell for Slate Design Studio integration',
      ],
      'architecture',
      'Point out the clean architectural boundary matching E:/slate/Slate/apps/slate-design-studio/.',
      ComponentRegistry.createNode('svg')
    ),
    createSlideFromMaster(
      4,
      'Centralized Design Token Propagation',
      'Colors, typography, spacing, borders, shadows, and variants in one store',
      [
        'Edit a single global token to cascade changes across every component and slide',
        'Binds node properties directly to CSS custom properties (--color-accent-amber)',
        'Supports component variants (primary, secondary, ghost, graphite card)',
      ],
      'two-column',
      'Demonstrate changing the accent token or spacing token and watching slides and components respond instantaneously.'
    ),
    createSlideFromMaster(
      5,
      'Professional Visual Canvas Engine',
      'Multi-select, smart alignment guides, snapping, zoom/pan, and inline editing',
      [
        '8-handle interactive resize, 1px/10px keyboard nudging, and layer reordering',
        'Grouping, ungrouping, duplication, and multi-depth nested DOM containers',
        'Full undo/redo history stack with non-destructive local snapshot checkpoints',
      ],
      'two-column',
      'Highlight keyboard shortcuts and precision alignment guides comparable to dedicated design tools.'
    ),
    createSlideFromMaster(
      6,
      'Synchronized HTML, CSS & JS Development',
      'Real-time bidirectional editing inside a sandboxed preview runtime',
      [
        'Project file explorer exposing index.html, tokens.css, styles.css, and app.js',
        'Sandboxed iframe isolation captures console telemetry cleanly without DOM leakage',
        'Responsive viewport switcher covering Desktop (1280px), Tablet (768px), and Mobile (375px)',
      ],
      'metrics-chart',
      'Show how Challenge #06 engineers can inspect live compiled code or edit HTML/CSS directly.',
      ComponentRegistry.createNode('table')
    ),
    createSlideFromMaster(
      7,
      'Presentation Engine & Reveal Playback',
      'Reusable slide masters, speaker notes, and interactive data visuals',
      [
        'Slides are composed of real editable DesignNodes—charts, tables, and diagrams included',
        'Fullscreen presentation mode with keyboard navigation and speaker notes drawer',
        'Direct exports to standalone HTML decks and editable .pptx via PptxGenJS',
      ],
      'metrics-chart',
      'Explain why exporting real editable PowerPoint shapes and tables via PptxGenJS matters for enterprise workflows.',
      ComponentRegistry.createNode('chart')
    ),
    createSlideFromMaster(
      8,
      'Sovereign Local AI via Ollama',
      'Structured generation of layouts, tokens, components, and pitch decks',
      [
        'Connects to http://127.0.0.1:11434 via replaceable adapter with explicit Demo fallback',
        'AI generates editable Document AST nodes rather than opaque static images',
        'Includes automated Design Analysis & Accessibility Contrast auditing',
      ],
      'two-column',
      'Reiterate that Gemini is never required and local weights remain private on developer hardware.'
    ),
    createSlideFromMaster(
      9,
      'Slate Shell Integration Readiness',
      'Built to drop cleanly into SlateAIWindow & slate-design-studio',
      [
        'Pluggable PersistenceAdapter ready for Electron IPC & SQLite storage',
        'Independently mountable workspace component with props-driven adapter injection',
        'Full export suite: HTML bundle, multi-file ZIP archive, .pptx, and JSON AST',
      ],
      'two-column',
      'Reference E:/slate/Slate/ui/shell/src/ui/windows/SlateAIWindow.js and apps/slate-design-studio.'
    ),
    createSlideFromMaster(
      10,
      'Roadmap & Production Rollout',
      'Immediate integration milestones for Slate v2.5',
      [
        'Phase 1: Mount SlateDesignEngine inside apps/slate-design-studio IPC window',
        'Phase 2: Bind local Ollama model streaming directly to AST patch diffs',
        'Phase 3: Enable shared team component libraries & git-backed design tokens',
      ],
      'closing-cta',
      'Close with clear next steps for engineering sign-off.'
    ),
  ];
}

export const DESIGN_TEMPLATES: DesignTemplate[] = [
  {
    id: 'tpl_app_console',
    name: 'Telemetry SaaS Console',
    workspace: 'application',
    description: 'Full interactive application layout with navigation, KPI grid, throughput chart, configuration form, and worker table.',
    createRoot: createApplicationPreset,
  },
  {
    id: 'tpl_web_editorial',
    name: 'Architectural Product Landing',
    workspace: 'website',
    description: 'Editorial split-column landing page with vector architecture diagram and primary action controls.',
    createRoot: createWebsitePreset,
  },
  {
    id: 'tpl_dash_gpu',
    name: 'GPU Operations Dashboard',
    workspace: 'dashboard',
    description: 'Dense dual-chart observability dashboard with tabular cluster node metrics.',
    createRoot: createDashboardPreset,
  },
  {
    id: 'tpl_component_card',
    name: 'Component Design Sandbox',
    workspace: 'component',
    description: 'Focused canvas for assembling and publishing reusable custom components.',
    createRoot: () => ({
      id: createUid('comp_root'),
      name: 'Component Stage',
      type: 'container',
      visible: true,
      locked: false,
      style: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '48px',
        minHeight: '500px',
        backgroundColor: '#121214',
      },
      props: { tagName: 'div' },
      children: [ComponentRegistry.createNode('card')],
    }),
  },
  {
    id: 'tpl_pitch_10',
    name: 'Ten-Slide Pitch Deck (Challenge #39)',
    workspace: 'presentation',
    description: 'Complete 10-slide executive deck preset with reusable masters, charts, tables, SVG diagrams, and speaker notes.',
    createRoot: createApplicationPreset,
    createSlides: createTenSlidePitchDeckPreset,
  },
];

export function createDefaultDocument(initialWorkspace: WorkspaceMode = 'application'): DesignDocument {
  const slides = createTenSlidePitchDeckPreset();
  let rootNode = createApplicationPreset();
  if (initialWorkspace === 'website') rootNode = createWebsitePreset();
  if (initialWorkspace === 'dashboard') rootNode = createDashboardPreset();

  return {
    id: 'doc_slate_design_engine',
    name: 'Slate Unified Design Project',
    workspace: initialWorkspace,
    updatedAt: new Date().toISOString(),
    tokens: JSON.parse(JSON.stringify(DEFAULT_DESIGN_TOKENS)),
    rootNode,
    slides,
    activeSlideId: slides[0].id,
    deckTheme: 'Dark Graphite',
    customCSS: `/* Custom design engine overrides */\n.slate-focus-ring:focus {\n  outline: 2px solid #f59e0b;\n  outline-offset: 2px;\n}`,
    customJS: `// Isolated interactive script\nconsole.log('Slate HTML Design Engine preview initialized.');`,
  };
}
