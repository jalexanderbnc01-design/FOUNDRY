import type {
  DesignDocument,
  DesignNode,
  SlideDocument,
  SlideMasterId,
} from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/types';
import {
  createDefaultDocument,
  createSlideFromMaster,
} from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/model/DocumentModel';

export interface StoredFlatSlide {
  id?: string;
  index?: number;
  type?: string;
  title?: string;
  bullets?: string[];
  speakerNotes?: string;
  teacherTip?: string;
  content?: string;
}

export interface StoredPresentation {
  id: string;
  courseId: string;
  title: string;
  slides: StoredFlatSlide[];
  sourceDocumentId: string | null;
  revision: number;
  slideDocuments: SlideDocument[] | null;
  slideDocumentsRevision: number | null;
  deckTheme: string | null;
  createdAt: number;
  updatedAt: number;
}

const BULLET_PREFIX = /^•\s*/;

const DECK_THEMES: readonly DesignDocument['deckTheme'][] = [
  'Dark Graphite',
  'Architectural Slate',
  'Amber Contrast',
  'Editorial Light',
];

function isDeckTheme(value: string | null): value is DesignDocument['deckTheme'] {
  return DECK_THEMES.some((theme) => theme === value);
}

function masterForFlatType(type: string | undefined): SlideMasterId {
  if (type === 'title') return 'title-hero';
  if (type === 'conclusion' || type === 'summary' || type === 'assessment') return 'closing-cta';
  if (type === 'metrics') return 'metrics-chart';
  if (type === 'architecture') return 'architecture';
  return 'two-column';
}

function findNodeByName(root: DesignNode, name: string): DesignNode | null {
  if (root.name === name) return root;
  for (const child of root.children) {
    const hit = findNodeByName(child, name);
    if (hit) return hit;
  }
  return null;
}

function collectNodesByNamePrefix(root: DesignNode, prefix: string, out: DesignNode[] = []): DesignNode[] {
  if (root.name.startsWith(prefix)) out.push(root);
  for (const child of root.children) collectNodesByNamePrefix(child, prefix, out);
  return out;
}

export function toDesignDocument(record: StoredPresentation): DesignDocument {
  const base = createDefaultDocument('application');
  const useStoredTree =
    Array.isArray(record.slideDocuments) &&
    record.slideDocuments.length > 0 &&
    record.slideDocumentsRevision === record.revision;

  const slides: SlideDocument[] = useStoredTree
    ? (record.slideDocuments as SlideDocument[])
    : (record.slides || []).map((s, i) =>
        createSlideFromMaster(
          i + 1,
          s.title || `Slide ${i + 1}`,
          s.content || '',
          Array.isArray(s.bullets) ? s.bullets : [],
          masterForFlatType(s.type),
          s.speakerNotes || ''
        )
      );

  return {
    ...base,
    id: record.id,
    name: record.title,
    workspace: 'application',
    slides,
    activeSlideId: slides[0]?.id ?? '',
    deckTheme: isDeckTheme(record.deckTheme) ? record.deckTheme : 'Dark Graphite',
  };
}

export function fromDesignDocument(
  doc: DesignDocument,
  previousSlides: StoredFlatSlide[]
): { title: string; slides: StoredFlatSlide[]; slideDocuments: SlideDocument[]; deckTheme: DesignDocument['deckTheme'] } {
  const slides: StoredFlatSlide[] = doc.slides.map((slide, i) => {
    const previous = previousSlides[i] || {};
    const headline = findNodeByName(slide.rootNode, 'Slide Headline');
    const subtitle = findNodeByName(slide.rootNode, 'Slide Subtitle');
    const bullets = collectNodesByNamePrefix(slide.rootNode, 'Point ').map((n) =>
      (n.props.text || '').replace(BULLET_PREFIX, '')
    );
    return {
      id: previous.id ?? slide.id,
      index: i,
      type: slide.masterId === 'title-hero' ? 'title' : previous.type || 'content',
      title: headline?.props.text ?? slide.title,
      bullets,
      speakerNotes: slide.notes,
      teacherTip: previous.teacherTip || '',
      content: subtitle?.props.text ?? '',
    };
  });
  return { title: doc.name, slides, slideDocuments: doc.slides, deckTheme: doc.deckTheme };
}
