import type { EducationalComponent } from './componentContract.ts';
import { resolveComponent } from './componentResolver.ts';
import type { EducationalResource, ResourceDelegation } from './resourceContract.ts';
import { resolveEducationalResource, validateResourceCollection } from './resourceContract.ts';

export const LESSON_CONTRACT_VERSION = '1.0.0';

export type LessonAvailability = 'available' | 'unavailable' | 'preview';
export type LessonValidationStatus = 'valid' | 'invalid' | 'unchecked';

export interface LessonDefinition {
  id: string;
  /** Contract version of the lesson record. v1 lessons use '1.0.0'; package
   *  contract v2 lessons carry '2.0.0'. Validators enforce the exact version
   *  they target — this field is intentionally not narrowed to a literal. */
  schemaVersion: string;
  courseId: string;
  moduleId: string;
  chapterId: string;
  packageId: string;
  packageRevision: number;
  title: string;
  description: string;
  estimatedDurationMinutes: number;
  learningObjectives: string[];
  prerequisiteLessonRefs: string[];
  componentRefs: string[];
  resourceRefs: string[];
  notebookRefs: string[];
  assessmentRefs: string[];
  progression: 'independent' | 'sequential' | 'prerequisite';
  provenance: { source: 'fixture' | 'authored' | 'imported'; createdBy: string; createdAt: string };
  requiredEngineCapabilities: string[];
  availability: LessonAvailability;
  validationStatus: LessonValidationStatus;
  presentation?: { showTools?: boolean; componentVisibility?: Record<string, boolean> };
}

export interface EducationalPackage {
  packageId: string;
  schemaVersion: string;
  revision: number;
  lessons: LessonDefinition[];
  components: EducationalComponent[];
  resources?: EducationalResource[];
}

export type DelegationStatus = 'ready' | 'rendered' | 'unavailable' | 'missing-dependency' | 'invalid' | 'blocked-by-authorization' | 'requires-user-action';

export interface ComponentDelegation {
  componentId: string;
  componentType: string;
  targetApplication: 'foundry-class' | 'foundry-notebook' | 'foundry';
  targetInterface: 'lesson-workspace' | 'question-panel' | 'activity-renderer' | 'resource-renderer' | 'resource-link' | 'notebook-bridge' | 'unavailable-card';
  requiredEngine: string | null;
  requiredCapabilities: string[];
  dependencies: string[];
  availability: LessonAvailability;
  validation: string[];
  status: DelegationStatus;
}

export function validateLessonDefinition(lesson: unknown): string[] {
  const value = lesson as Partial<LessonDefinition>;
  const errors: string[] = [];
  if (!value || typeof value !== 'object') return ['LESSON_OBJECT'];
  for (const [name, field] of Object.entries({ id: value.id, courseId: value.courseId, moduleId: value.moduleId, chapterId: value.chapterId, packageId: value.packageId, title: value.title, description: value.description })) {
    if (!field || typeof field !== 'string') errors.push(`LESSON_${name.toUpperCase()}_REQUIRED`);
  }
  if (value.schemaVersion !== LESSON_CONTRACT_VERSION) errors.push('LESSON_SCHEMA_VERSION');
  if (!Number.isInteger(value.packageRevision) || (value.packageRevision ?? 0) < 1) errors.push('LESSON_PACKAGE_REVISION');
  if (!Number.isFinite(value.estimatedDurationMinutes) || (value.estimatedDurationMinutes ?? 0) < 0) errors.push('LESSON_DURATION');
  for (const [name, field] of Object.entries({ learningObjectives: value.learningObjectives, prerequisiteLessonRefs: value.prerequisiteLessonRefs, componentRefs: value.componentRefs, resourceRefs: value.resourceRefs, notebookRefs: value.notebookRefs, assessmentRefs: value.assessmentRefs, requiredEngineCapabilities: value.requiredEngineCapabilities })) {
    if (!Array.isArray(field)) errors.push(`LESSON_${name.toUpperCase()}`);
  }
  if (!['independent', 'sequential', 'prerequisite'].includes(value.progression ?? '')) errors.push('LESSON_PROGRESSION');
  if (!['available', 'unavailable', 'preview'].includes(value.availability ?? '')) errors.push('LESSON_AVAILABILITY');
  return errors;
}

export function validateEducationalPackage(value: unknown): { errors: string[]; lessonErrors: Record<string, string[]>; componentIds: Set<string> } {
  const pkg = value as Partial<EducationalPackage>;
  const errors: string[] = [];
  const lessonErrors: Record<string, string[]> = {};
  if (!pkg || typeof pkg !== 'object') return { errors: ['PACKAGE_OBJECT'], lessonErrors, componentIds: new Set() };
  if (!pkg.packageId) errors.push('PACKAGE_ID');
  if (!Array.isArray(pkg.lessons)) errors.push('PACKAGE_LESSONS');
  if (!Array.isArray(pkg.components)) errors.push('PACKAGE_COMPONENTS');
  if (pkg.resources !== undefined && !Array.isArray(pkg.resources)) errors.push('PACKAGE_RESOURCES');
  const componentIds = new Set((pkg.components ?? []).map(component => component.id));
  for (const lesson of pkg.lessons ?? []) {
    const issue = validateLessonDefinition(lesson);
    for (const ref of lesson.componentRefs ?? []) if (!componentIds.has(ref)) issue.push(`LESSON_COMPONENT_MISSING:${ref}`);
    const resourceIds = new Set((pkg.resources ?? []).map(resource => resource.id));
    for (const ref of lesson.resourceRefs ?? []) if (!resourceIds.has(ref)) issue.push(`LESSON_RESOURCE_MISSING:${ref}`);
    if (issue.length) lessonErrors[lesson.id || 'unknown'] = issue;
  }
  const resources = validateResourceCollection(pkg.resources ?? []);
  for (const [id, issues] of Object.entries(resources.byResource)) lessonErrors[`resource:${id}`] = issues;
  return { errors, lessonErrors, componentIds };
}

export function buildDelegationPlan(pkg: EducationalPackage, lesson: LessonDefinition): ComponentDelegation[] {
  const components = new Map(pkg.components.map(component => [component.id, component]));
  return lesson.componentRefs.map(componentId => {
    const component = components.get(componentId);
    if (!component) return { componentId, componentType: 'unknown', targetApplication: 'foundry-class', targetInterface: 'unavailable-card', requiredEngine: null, requiredCapabilities: [], dependencies: [], availability: 'unavailable', validation: ['MISSING_COMPONENT'], status: 'missing-dependency' };
    const resolution = resolveComponent(component);
    const resourceRefValue = component.configuration['resourceRef'];
    const resourceRef = typeof resourceRefValue === 'string' ? resourceRefValue : undefined;
    const reading = component.configuration['renderer'] === 'reading' && resourceRef;
    const question = component.type === 'question' && !reading;
    const engine = question ? 'question-engine' : resolution.renderer === 'ActivityRenderer' ? 'activity-engine' : null;
    const resourcePlan = reading ? resolveEducationalResource((pkg.resources ?? []).find(resource => resource.id === resourceRef)) : undefined;
    const status: DelegationStatus = resourcePlan && !['ready','preview-available'].includes(resourcePlan.status)
      ? 'unavailable'
      : component.availability !== 'available'
      ? 'unavailable'
      : resolution.errors.length ? 'invalid'
      : resolution.renderer === 'unavailable' ? 'unavailable' : 'ready';
    return {
      componentId: component.id,
      componentType: component.type,
      // P1D's supported and unavailable component surfaces are both rendered
      // by the Class lesson workspace. A Notebook bridge can be added later
      // only when an authorized notebook reference has a live target.
      targetApplication: 'foundry-class',
      targetInterface: reading && resourcePlan?.destination === 'resource-renderer' ? 'resource-renderer' : question ? 'question-panel' : resolution.renderer === 'ActivityRenderer' ? 'activity-renderer' : 'unavailable-card',
      requiredEngine: engine,
      requiredCapabilities: Object.entries(component.engineRequirements).filter(([, required]) => required === true).map(([capability]) => capability),
      dependencies: [...(component.resourceDependencies ?? []).filter(dependency => dependency.required).map(dependency => dependency.id), ...(resourceRef ? [resourceRef] : [])],
      availability: component.availability,
      validation: [...resolution.errors, ...resolution.warnings],
      status,
    };
  });
}

export function buildResourceDelegationPlan(pkg: EducationalPackage, lesson: LessonDefinition): ResourceDelegation[] {
  return lesson.resourceRefs.map(id => resolveEducationalResource((pkg.resources ?? []).find(resource => resource.id === id)));
}
