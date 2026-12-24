import { CustomComponentDef, DesignNode, DesignNodeType } from '../types';
import { PersistenceAdapter } from '../persistence/PersistenceAdapter';

export const createUid = (prefix = 'node'): string =>
  `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

const BUILTIN_COMPONENTS: CustomComponentDef[] = [
  {
    id: 'container',
    name: 'Container',
    category: 'layout',
    description: 'Structural block container supporting nested children',
    defaultNode: () => ({
      id: createUid('box'),
      name: 'Container',
      type: 'container',
      visible: true,
      locked: false,
      style: {
        display: 'block',
        width: '100%',
        minHeight: '120px',
        padding: '16px',
        backgroundColor: '#18181b',
        borderWidth: '1px',
        borderColor: '#27272a',
        borderStyle: 'solid',
        borderRadius: '4px',
      },
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
        padding: 'spacing.space-md',
      },
      props: { tagName: 'section' },
      children: [],
    }),
  },
  {
    id: 'flex',
    name: 'Flex Row',
    category: 'layout',
    description: 'Horizontal flexbox stack with token-bound gap',
    defaultNode: () => ({
      id: createUid('flex'),
      name: 'Flex Row',
      type: 'flex',
      visible: true,
      locked: false,
      style: {
        display: 'flex',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        padding: '16px',
        width: '100%',
        backgroundColor: '#18181b',
        borderWidth: '1px',
        borderColor: '#27272a',
        borderStyle: 'solid',
        borderRadius: '4px',
      },
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
        gap: 'spacing.space-md',
      },
      props: { tagName: 'div' },
      children: [],
    }),
  },
  {
    id: 'grid',
    name: 'Grid Layout',
    category: 'layout',
    description: 'Multi-column CSS grid container',
    defaultNode: () => ({
      id: createUid('grid'),
      name: '3-Column Grid',
      type: 'grid',
      visible: true,
      locked: false,
      style: {
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gap: '16px',
        width: '100%',
      },
      tokenBindings: {
        gap: 'spacing.space-md',
      },
      props: { tagName: 'div' },
      children: [],
    }),
  },
  {
    id: 'navbar',
    name: 'Top Navigation',
    category: 'navigation',
    description: 'Clean 3-zone top navigation header',
    defaultNode: () => ({
      id: createUid('nav'),
      name: 'Navigation Header',
      type: 'navbar',
      visible: true,
      locked: false,
      style: {
        display: 'flex',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 24px',
        width: '100%',
        backgroundColor: '#18181b',
        borderWidth: '1px',
        borderColor: '#27272a',
        borderStyle: 'solid',
        borderRadius: '4px',
      },
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
      },
      props: { tagName: 'header' },
      children: [
        {
          id: createUid('brand'),
          name: 'Brand Title',
          type: 'heading',
          visible: true,
          locked: false,
          style: { fontSize: '15px', fontWeight: '700', color: '#f4f4f5' },
          tokenBindings: { color: 'colors.text-primary' },
          props: { text: 'SLATE STUDIO', tagName: 'span' },
          children: [],
        },
        {
          id: createUid('cta'),
          name: 'Nav Action',
          type: 'button',
          visible: true,
          locked: false,
          style: { padding: '6px 14px', fontSize: '12px', fontWeight: '600' },
          tokenBindings: { backgroundColor: 'colors.accent-amber' },
          props: { text: 'Deploy Build', tagName: 'button', variant: 'primary' },
          children: [],
        },
      ],
    }),
  },
  {
    id: 'card',
    name: 'Surface Card',
    category: 'layout',
    description: 'Single-elevation graphite card with title and metric',
    defaultNode: () => ({
      id: createUid('card'),
      name: 'Metric Card',
      type: 'card',
      visible: true,
      locked: false,
      style: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        padding: '16px',
        backgroundColor: '#18181b',
        borderWidth: '1px',
        borderColor: '#27272a',
        borderStyle: 'solid',
        borderRadius: '4px',
      },
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
      },
      props: { tagName: 'div', variant: 'graphite' },
      children: [
        {
          id: createUid('lbl'),
          name: 'Card Label',
          type: 'text',
          visible: true,
          locked: false,
          style: { fontSize: '11px', color: '#a1a1aa', fontWeight: '500' },
          tokenBindings: { color: 'colors.text-secondary' },
          props: { text: 'Throughput Rate', tagName: 'span' },
          children: [],
        },
        {
          id: createUid('val'),
          name: 'Card Value',
          type: 'heading',
          visible: true,
          locked: false,
          style: { fontSize: '24px', color: '#f59e0b', fontWeight: '700' },
          tokenBindings: { color: 'colors.accent-amber' },
          props: { text: '14,820 req/s', tagName: 'h3' },
          children: [],
        },
      ],
    }),
  },
  {
    id: 'heading',
    name: 'Heading',
    category: 'layout',
    description: 'Semantic display or section heading',
    defaultNode: () => ({
      id: createUid('h'),
      name: 'Heading',
      type: 'heading',
      visible: true,
      locked: false,
      style: {
        fontSize: '26px',
        fontWeight: '700',
        lineHeight: '1.2',
        color: '#f4f4f5',
      },
      tokenBindings: { color: 'colors.text-primary', fontFamily: 'typography.heading-lg' },
      props: { text: 'Architectural Design System', tagName: 'h2' },
      children: [],
    }),
  },
  {
    id: 'text',
    name: 'Paragraph Text',
    category: 'layout',
    description: 'Editable body copy block',
    defaultNode: () => ({
      id: createUid('txt'),
      name: 'Paragraph',
      type: 'text',
      visible: true,
      locked: false,
      style: {
        fontSize: '13px',
        lineHeight: '1.55',
        color: '#a1a1aa',
      },
      tokenBindings: { color: 'colors.text-secondary', fontFamily: 'typography.body-base' },
      props: {
        text: 'Token-driven layout node synchronized between visual canvas, AST model, and compiled HTML/CSS.',
        tagName: 'p',
      },
      children: [],
    }),
  },
  {
    id: 'button',
    name: 'Action Button',
    category: 'form',
    description: 'Interactive button with design system variants',
    defaultNode: () => ({
      id: createUid('btn'),
      name: 'Button',
      type: 'button',
      visible: true,
      locked: false,
      style: {
        padding: '8px 16px',
        fontSize: '12px',
        fontWeight: '600',
        borderRadius: '4px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
      },
      tokenBindings: {
        backgroundColor: 'colors.accent-amber',
      },
      props: { text: 'Primary Action', tagName: 'button', variant: 'primary', buttonType: 'button' },
      children: [],
    }),
  },
  {
    id: 'form',
    name: 'Form Block',
    category: 'form',
    description: 'Structured form container with input and submit action',
    defaultNode: () => ({
      id: createUid('form'),
      name: 'Configuration Form',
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
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
      },
      props: { tagName: 'form' },
      children: [
        {
          id: createUid('inp'),
          name: 'Endpoint Input',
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
          id: createUid('sub'),
          name: 'Submit Button',
          type: 'button',
          visible: true,
          locked: false,
          style: { padding: '8px 14px', fontSize: '12px' },
          props: { text: 'Save Settings', tagName: 'button', variant: 'primary', buttonType: 'submit' },
          children: [],
        },
      ],
    }),
  },
  {
    id: 'input',
    name: 'Text Input',
    category: 'form',
    description: 'Single-line form input element',
    defaultNode: () => ({
      id: createUid('input'),
      name: 'Input Field',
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
        width: '100%',
      },
      props: { placeholder: 'Enter configuration value...', inputType: 'text', tagName: 'input' },
      children: [],
    }),
  },
  {
    id: 'chart',
    name: 'Data Chart',
    category: 'data',
    description: 'Editable vector bar/line/area chart bound to JSON series',
    defaultNode: () => ({
      id: createUid('chart'),
      name: 'Telemetry Chart',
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
        width: '100%',
        minHeight: '190px',
      },
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
      },
      props: {
        chartType: 'bar',
        chartTitle: 'Inference Throughput (Tokens / sec)',
        chartData: [
          { label: 'Q1', value: 48 },
          { label: 'Q2', value: 64 },
          { label: 'Q3', value: 82 },
          { label: 'Q4', value: 96 },
          { label: 'Q5', value: 118 },
        ],
      },
      children: [],
    }),
  },
  {
    id: 'table',
    name: 'Data Table',
    category: 'data',
    description: 'Tabular numeric grid with editable columns and rows',
    defaultNode: () => ({
      id: createUid('table'),
      name: 'Benchmark Table',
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
        overflow: 'hidden',
      },
      tokenBindings: {
        backgroundColor: 'colors.bg-surface',
        borderColor: 'colors.border-subtle',
      },
      props: {
        tableColumns: ['Node', 'Model', 'Latency', 'Status'],
        tableRows: [
          ['us-west-01', 'qwen3-coder:latest', '14.2ms', 'Nominal'],
          ['local-gpu', 'deepseek-r1:latest', '8.6ms', 'Active'],
          ['edge-relay', 'gemma4:latest', '19.4ms', 'Nominal'],
        ],
      },
      children: [],
    }),
  },
  {
    id: 'svg',
    name: 'Vector SVG',
    category: 'media',
    description: 'Editable inline architectural vector diagram or mark',
    defaultNode: () => ({
      id: createUid('svg'),
      name: 'Architecture SVG',
      type: 'svg',
      visible: true,
      locked: false,
      style: {
        padding: '12px',
        backgroundColor: '#18181b',
        borderWidth: '1px',
        borderColor: '#27272a',
        borderStyle: 'solid',
        borderRadius: '4px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '110px',
      },
      props: {
        svgMarkup: `<svg viewBox="0 0 220 80" width="220" height="80" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="6" y="16" width="56" height="48" rx="4" stroke="#f59e0b" stroke-width="1.5" fill="#1f1f23"/>
  <text x="34" y="44" text-anchor="middle" fill="#f4f4f5" font-size="10" font-family="monospace">AST</text>
  <line x1="62" y1="40" x2="86" y2="40" stroke="#71717a" stroke-width="1.5"/>
  <rect x="86" y="16" width="56" height="48" rx="4" stroke="#3f3f46" stroke-width="1.5" fill="#18181b"/>
  <text x="114" y="44" text-anchor="middle" fill="#a1a1aa" font-size="10" font-family="monospace">TOKENS</text>
  <line x1="142" y1="40" x2="164" y2="40" stroke="#71717a" stroke-width="1.5"/>
  <rect x="164" y="16" width="50" height="48" rx="4" stroke="#10b981" stroke-width="1.5" fill="#18181b"/>
  <text x="189" y="44" text-anchor="middle" fill="#10b981" font-size="10" font-family="monospace">HTML</text>
</svg>`,
      },
      children: [],
    }),
  },
  {
    id: 'image',
    name: 'Media Frame',
    category: 'media',
    description: 'Resilient SVG/image media block with aspect framing',
    defaultNode: () => ({
      id: createUid('img'),
      name: 'Visual Frame',
      type: 'image',
      visible: true,
      locked: false,
      style: {
        width: '100%',
        height: '160px',
        borderRadius: '4px',
        borderWidth: '1px',
        borderColor: '#27272a',
        borderStyle: 'solid',
        overflow: 'hidden',
        backgroundColor: '#18181b',
      },
      props: {
        alt: 'Slate Engine Schematic Preview',
        src: '',
      },
      children: [],
    }),
  },
];

export class ComponentRegistry {
  private static customDefs: CustomComponentDef[] | null = null;

  private static loadCustomDefs(): CustomComponentDef[] {
    if (this.customDefs) return this.customDefs;
    const saved = PersistenceAdapter.loadCustomComponentSchema();
    this.customDefs = saved.map(item => ({
      id: item.id,
      name: item.name,
      category: 'custom',
      description: item.description,
      defaultNode: () => {
        const parsed = JSON.parse(item.nodeJson) as DesignNode;
        return this.rekeyNodeTree(parsed);
      },
    }));
    return this.customDefs;
  }

  public static rekeyNodeTree(node: DesignNode): DesignNode {
    return {
      ...node,
      id: createUid(node.type),
      children: node.children.map(c => this.rekeyNodeTree(c)),
    };
  }

  public static getAll(): CustomComponentDef[] {
    return [...BUILTIN_COMPONENTS, ...this.loadCustomDefs()];
  }

  public static getById(id: string): CustomComponentDef | undefined {
    return this.getAll().find(c => c.id === id);
  }

  public static createNode(typeOrId: DesignNodeType | string): DesignNode {
    const def = this.getById(typeOrId);
    if (def) return def.defaultNode();
    return BUILTIN_COMPONENTS[0].defaultNode();
  }

  public static registerCustomComponent(name: string, description: string, node: DesignNode): CustomComponentDef {
    const existing = this.loadCustomDefs();
    const id = `custom_${Date.now().toString(36)}`;
    const snapshotNode = this.rekeyNodeTree(node);
    const savedList = PersistenceAdapter.loadCustomComponentSchema();
    savedList.push({
      id,
      name,
      description,
      nodeJson: JSON.stringify(snapshotNode),
    });
    PersistenceAdapter.saveCustomComponentSchema(savedList);
    const def: CustomComponentDef = {
      id,
      name,
      category: 'custom',
      description,
      defaultNode: () => this.rekeyNodeTree(snapshotNode),
    };
    this.customDefs = [...existing, def];
    return def;
  }

  public static deleteCustomComponent(id: string): void {
    const existing = this.loadCustomDefs();
    this.customDefs = existing.filter(c => c.id !== id);
    const savedList = PersistenceAdapter.loadCustomComponentSchema().filter(c => c.id !== id);
    PersistenceAdapter.saveCustomComponentSchema(savedList);
  }
}
