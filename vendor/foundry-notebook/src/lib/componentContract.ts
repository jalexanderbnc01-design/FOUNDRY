export const COMPONENT_CONTRACT_VERSION = '1.0.0';

export type ComponentType =
  | 'question'
  | 'quiz'
  | 'fill-blank'
  | 'matching'
  | 'ordering'
  | 'drag-drop'
  | 'interactive-image'
  | 'timeline'
  | 'flashcards'
  | 'presentation'
  | 'sequence';

export type ComponentAvailability = 'available' | 'unavailable' | 'preview';
export type ComponentValidationStatus = 'valid' | 'invalid' | 'unchecked';

export interface ComponentEngineRequirements {
  questionEngine?: boolean;
  activityEngine?: boolean;
  minQuestionEngineVersion?: string;
  minActivityEngineVersion?: string;
}

export interface ComponentResourceDependency {
  id: string;
  kind: 'image' | 'audio' | 'video' | 'dataset' | 'stylesheet';
  uri: string;
  required: boolean;
}

export interface ComponentProvenance {
  createdBy: string;
  createdAt: string;
  source: 'fixture' | 'authored' | 'imported' | 'generated';
  sourceRef?: string;
}

export interface EducationalComponent {
  id: string;
  schemaVersion: string;
  type: ComponentType;
  title: string;
  description?: string;
  configuration: Record<string, unknown>;
  content: unknown;
  courseRef?: string;
  lessonRef?: string;
  objectiveRefs?: string[];
  resourceDependencies?: ComponentResourceDependency[];
  engineRequirements: ComponentEngineRequirements;
  provenance: ComponentProvenance;
  revision: number;
  availability: ComponentAvailability;
  validationStatus: ComponentValidationStatus;
  tags?: string[];
}

export type ComponentValidationError =
  | 'COMPONENT_OBJECT'
  | 'COMPONENT_ID'
  | 'COMPONENT_SCHEMA_VERSION'
  | 'COMPONENT_TYPE'
  | 'COMPONENT_TITLE'
  | 'COMPONENT_CONTENT'
  | 'COMPONENT_ENGINE_REQUIREMENTS'
  | 'COMPONENT_PROVENANCE'
  | 'COMPONENT_REVISION';

export function validateComponent(c: unknown): ComponentValidationError[] {
  const x = c as Partial<EducationalComponent>;
  const errors: ComponentValidationError[] = [];

  if (!c || typeof c !== 'object') return ['COMPONENT_OBJECT'];
  if (!x.id || typeof x.id !== 'string') errors.push('COMPONENT_ID');
  if (!x.schemaVersion || typeof x.schemaVersion !== 'string') errors.push('COMPONENT_SCHEMA_VERSION');
  if (!x.type || !isValidComponentType(x.type)) errors.push('COMPONENT_TYPE');
  if (!x.title || typeof x.title !== 'string') errors.push('COMPONENT_TITLE');
  if (x.content === undefined || x.content === null) errors.push('COMPONENT_CONTENT');
  if (!x.engineRequirements || typeof x.engineRequirements !== 'object') errors.push('COMPONENT_ENGINE_REQUIREMENTS');
  if (!x.provenance || typeof x.provenance !== 'object') errors.push('COMPONENT_PROVENANCE');
  if (typeof x.revision !== 'number' || x.revision < 0) errors.push('COMPONENT_REVISION');

  return errors;
}

const VALID_COMPONENT_TYPES: ComponentType[] = [
  'question', 'quiz', 'fill-blank', 'matching', 'ordering',
  'drag-drop', 'interactive-image', 'timeline', 'flashcards',
  'presentation', 'sequence',
];

function isValidComponentType(t: unknown): t is ComponentType {
  return VALID_COMPONENT_TYPES.includes(t as ComponentType);
}

export function makeComponent(
  overrides: Partial<EducationalComponent> & Pick<EducationalComponent, 'id' | 'type' | 'title' | 'content'>
): EducationalComponent {
  return {
    schemaVersion: COMPONENT_CONTRACT_VERSION,
    configuration: {},
    engineRequirements: {},
    provenance: {
      createdBy: 'foundry',
      createdAt: new Date().toISOString(),
      source: 'authored',
    },
    revision: 1,
    availability: 'available',
    validationStatus: 'unchecked',
    ...overrides,
  };
}

export const slateEduComponentContract = {
  contractVersion: COMPONENT_CONTRACT_VERSION,
  providerExecution: false,
  supportedTypes: VALID_COMPONENT_TYPES,
};
