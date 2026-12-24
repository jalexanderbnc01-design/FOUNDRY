import { validateComponent, type EducationalComponent } from './componentContract.ts';
import { validateActivity } from './activityEngine.ts';
import { validateQuestion } from './questionEngine.ts';

export type ResolvedRenderer =
  | 'QuestionPanel'
  | 'ActivityRenderer'
  | 'unavailable';

export interface ResolveResult {
  renderer: ResolvedRenderer;
  errors: string[];
  warnings: string[];
}

const ACTIVITY_TYPES = new Set([
  'quiz', 'fill-blank', 'matching', 'ordering', 'drag-drop',
  'interactive-image', 'timeline', 'flashcards', 'presentation', 'sequence',
]);

const SUPPORTED_ACTIVITY_TYPES = new Set(['quiz', 'fill-blank', 'matching', 'ordering', 'flashcards']);

export function resolveComponent(component: EducationalComponent): ResolveResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const contractErrors = validateComponent(component);
  if (contractErrors.length) {
    return { renderer: 'unavailable', errors: contractErrors, warnings };
  }

  if (component.availability !== 'available') {
    return { renderer: 'unavailable', errors: [`COMPONENT_AVAILABILITY_${component.availability.toUpperCase()}`], warnings };
  }

  if (component.type === 'question') {
    const q = component.content;
    const qErrors = validateQuestion(q);
    if (qErrors.length) errors.push(...qErrors);
    return { renderer: errors.length ? 'unavailable' : 'QuestionPanel', errors, warnings };
  }

  if (ACTIVITY_TYPES.has(component.type)) {
    const a = component.content;
    const aErrors = validateActivity(a);
    if (aErrors.length) errors.push(...aErrors);
    if (!SUPPORTED_ACTIVITY_TYPES.has(component.type)) {
      warnings.push(`ACTIVITY_TYPE_UNSUPPORTED_PREVIEW:${component.type}`);
    }
    return { renderer: errors.length ? 'unavailable' : 'ActivityRenderer', errors, warnings };
  }

  return { renderer: 'unavailable', errors: ['COMPONENT_TYPE_UNRESOLVABLE'], warnings };
}

export function resolvePackage(components: EducationalComponent[]): Map<string, ResolveResult> {
  const results = new Map<string, ResolveResult>();
  for (const component of components) {
    results.set(component.id, resolveComponent(component));
  }
  return results;
}

export function validatePackageCompatibility(components: EducationalComponent[]): {
  valid: number;
  invalid: number;
  warnings: number;
  errors: string[];
} {
  let valid = 0;
  let invalid = 0;
  let warnings = 0;
  const errors: string[] = [];

  for (const component of components) {
    const result = resolveComponent(component);
    if (result.errors.length) {
      invalid++;
      errors.push(`${component.id}: ${result.errors.join(', ')}`);
    } else {
      valid++;
    }
    warnings += result.warnings.length;
  }

  return { valid, invalid, warnings, errors };
}
