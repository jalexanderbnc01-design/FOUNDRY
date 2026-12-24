export type WorkspaceMode =
  | 'application'
  | 'website'
  | 'dashboard'
  | 'wiki'
  | 'presentation'
  | 'component'
  | 'templates'
  | 'design-system'
  | 'source-code';

export type ViewportPreset = 'desktop' | 'tablet' | 'mobile' | 'slide';

export type DesignNodeType =
  | 'container'
  | 'flex'
  | 'grid'
  | 'navbar'
  | 'sidebar'
  | 'card'
  | 'heading'
  | 'text'
  | 'button'
  | 'input'
  | 'form'
  | 'image'
  | 'svg'
  | 'chart'
  | 'table'
  | 'badge'
  | 'custom';

export interface DesignStyle {
  position?: 'relative' | 'absolute';
  left?: number;
  top?: number;
  width?: string;
  height?: string;
  minHeight?: string;
  display?: 'block' | 'flex' | 'grid' | 'inline-flex' | 'none';
  flexDirection?: 'row' | 'column';
  justifyContent?: 'flex-start' | 'center' | 'flex-end' | 'space-between' | 'space-around';
  alignItems?: 'flex-start' | 'center' | 'flex-end' | 'stretch';
  gridTemplateColumns?: string;
  gap?: string;
  padding?: string;
  margin?: string;
  backgroundColor?: string;
  color?: string;
  borderWidth?: string;
  borderColor?: string;
  borderStyle?: 'solid' | 'dashed' | 'none';
  borderRadius?: string;
  boxShadow?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
  textAlign?: 'left' | 'center' | 'right';
  opacity?: number;
  zIndex?: number;
  overflow?: 'visible' | 'hidden' | 'auto';
  transition?: string;
}

export interface TokenBindings {
  backgroundColor?: string;
  color?: string;
  borderColor?: string;
  fontFamily?: string;
  fontSize?: string;
  padding?: string;
  gap?: string;
  borderRadius?: string;
  boxShadow?: string;
  transition?: string;
}

export interface ChartDataPoint {
  label: string;
  value: number;
  secondary?: number;
}

export interface DesignNodeProps {
  text?: string;
  tagName?: 'div' | 'section' | 'article' | 'header' | 'nav' | 'main' | 'footer' | 'aside' | 'figure' | 'figcaption' | 'ul' | 'ol' | 'li' | 'blockquote' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span' | 'button' | 'form' | 'input' | 'label' | 'a';
  href?: string;
  placeholder?: string;
  inputType?: string;
  buttonType?: 'button' | 'submit';
  src?: string;
  alt?: string;
  svgMarkup?: string;
  chartType?: 'bar' | 'line' | 'area';
  chartTitle?: string;
  chartData?: ChartDataPoint[];
  tableColumns?: string[];
  tableRows?: string[][];
  variant?: 'default' | 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'graphite';
  customComponentId?: string;
  className?: string;
  sourceTag?: string;
}

export interface DesignNode {
  id: string;
  name: string;
  type: DesignNodeType;
  visible: boolean;
  locked: boolean;
  style: DesignStyle;
  responsiveOverrides?: Partial<Record<ViewportPreset, Partial<DesignStyle>>>;
  tokenBindings?: TokenBindings;
  props: DesignNodeProps;
  children: DesignNode[];
}

export type SlideMasterId =
  | 'title-hero'
  | 'two-column'
  | 'metrics-chart'
  | 'architecture'
  | 'closing-cta';

export interface SlideDocument {
  id: string;
  title: string;
  masterId: SlideMasterId;
  notes: string;
  background?: string;
  rootNode: DesignNode;
}

export interface DesignTokens {
  colors: Record<string, string>;
  typography: Record<string, { fontFamily: string; fontSize: string; fontWeight: string; lineHeight: string }>;
  spacing: Record<string, string>;
  dimensions: Record<string, string>;
  borders: Record<string, string>;
  shadows: Record<string, string>;
  breakpoints: Record<ViewportPreset, number>;
  animations: Record<string, string>;
  componentVariants: Record<string, Partial<DesignStyle>>;
}

export interface CustomComponentDef {
  id: string;
  name: string;
  category: 'layout' | 'navigation' | 'data' | 'form' | 'media' | 'custom';
  description: string;
  defaultNode: () => DesignNode;
}

export interface DesignTemplate {
  id: string;
  name: string;
  workspace: WorkspaceMode;
  description: string;
  createRoot: () => DesignNode;
  createSlides?: () => SlideDocument[];
}

export interface DesignDocument {
  id: string;
  name: string;
  workspace: WorkspaceMode;
  updatedAt: string;
  tokens: DesignTokens;
  rootNode: DesignNode;
  slides: SlideDocument[];
  activeSlideId: string;
  deckTheme: 'Dark Graphite' | 'Architectural Slate' | 'Amber Contrast' | 'Editorial Light';
  customCSS: string;
  customJS: string;
  /** Source-preserving metadata for the Prototype Wiki experiment. */
  wiki?: WikiArticleMetadata;
}

export type WikiStructureKind = 'title' | 'introduction' | 'section' | 'subsection' | 'technical-reference' | 'table' | 'illustration' | 'references' | 'citation' | 'related-information';

export interface WikiStructureItem {
  id: string;
  nodeId: string;
  kind: WikiStructureKind;
  label: string;
  level?: number;
}

export interface WikiArticleMetadata {
  sourceName: string;
  sourceHtml: string;
  importedAt: string;
  sourceRevisionId: string;
  unsupportedElements: string[];
  structure: WikiStructureItem[];
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  label?: string;
}

export interface DesignAnalysisIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  nodeId?: string;
  category: 'contrast' | 'layout' | 'accessibility' | 'tokens' | 'code';
  title: string;
  detail: string;
  fixHint: string;
}

export interface DesignSnapshot {
  id: string;
  name: string;
  timestamp: string;
  workspace: WorkspaceMode;
  document: DesignDocument;
}
