export const EDUCATIONAL_RESOURCE_SCHEMA_VERSION = '1.0.0';

export type ResourceFormat = 'plain-text' | 'markdown' | 'sanitized-html' | 'article' | 'image' | 'pdf' | 'document' | 'external-link' | 'unsupported';
export type ResourceAvailability = 'available' | 'preview' | 'missing' | 'offline' | 'unavailable';
export type ResourceAccess = 'public' | 'owner' | 'authorized';
export type ResourceResolutionStatus = 'ready' | 'preview-available' | 'missing-resource' | 'unsupported-format' | 'offline' | 'access-denied' | 'invalid-content' | 'requires-user-action';

export interface EducationalCitation { label: string; source: string; locator?: string; url?: string; }
export interface ArticleSection { heading?: string; paragraphs?: string[]; list?: string[]; table?: { headers: string[]; rows: string[][] }; imageRef?: string; }
export interface EducationalResource {
  id: string; schemaVersion: typeof EDUCATIONAL_RESOURCE_SCHEMA_VERSION; packageId: string; packageRevision: number;
  title: string; description: string; resourceType: 'reading' | 'image' | 'document' | 'external' | 'interactive' | 'assessment'; format: ResourceFormat;
  sourceRef?: string; storageRef?: string; owningApplication: 'foundry' | 'foundry-class' | 'foundry-notebook';
  courseRefs: string[]; moduleRefs: string[]; lessonRefs: string[]; learningObjectiveRefs: string[];
  collectionRef?: string; folderRef?: string; tags: string[]; author?: string; publisher?: string; citations: EducationalCitation[];
  license?: string; provenance: { source: 'fixture' | 'authored' | 'imported'; createdBy: string; createdAt: string }; revision: number;
  fileSizeBytes?: number; checksum?: string; availability: ResourceAvailability; access: ResourceAccess; validationStatus: 'valid' | 'invalid' | 'unchecked';
  content?: string | ArticleSection[]; relatedResourceRefs?: string[];
}

export interface ResourceDelegation { resourceId: string; owningApplication: EducationalResource['owningApplication']; requiredRenderer: string | null; storageRef?: string; format: ResourceFormat; access: ResourceAccess; dependencies: string[]; validation: string[]; availability: ResourceAvailability; status: ResourceResolutionStatus; destination: 'resource-renderer' | 'document-viewer' | 'external-link' | 'unavailable-card'; }

const supported = new Set<ResourceFormat>(['plain-text', 'markdown', 'sanitized-html', 'article', 'image', 'pdf', 'document', 'external-link']);
export function validateEducationalResource(value: unknown): string[] {
  const r = value as Partial<EducationalResource>; const errors: string[] = [];
  if (!r || typeof r !== 'object') return ['RESOURCE_OBJECT'];
  for (const key of ['id','packageId','title','description','resourceType','format','owningApplication'] as const) if (!r[key] || typeof r[key] !== 'string') errors.push(`RESOURCE_${key.toUpperCase()}_REQUIRED`);
  if (r.schemaVersion !== EDUCATIONAL_RESOURCE_SCHEMA_VERSION) errors.push('RESOURCE_SCHEMA_VERSION');
  if (!Number.isInteger(r.packageRevision) || (r.packageRevision ?? 0) < 1) errors.push('RESOURCE_PACKAGE_REVISION');
  if (!Number.isInteger(r.revision) || (r.revision ?? 0) < 1) errors.push('RESOURCE_REVISION');
  for (const key of ['courseRefs','moduleRefs','lessonRefs','learningObjectiveRefs','tags','citations'] as const) if (!Array.isArray(r[key])) errors.push(`RESOURCE_${key.toUpperCase()}`);
  if (!['available','preview','missing','offline','unavailable'].includes(r.availability ?? '')) errors.push('RESOURCE_AVAILABILITY');
  if (!['public','owner','authorized'].includes(r.access ?? '')) errors.push('RESOURCE_ACCESS');
  if (!r.provenance || typeof r.provenance !== 'object') errors.push('RESOURCE_PROVENANCE');
  if (r.format === 'external-link' && (!r.sourceRef || !/^https:\/\//.test(r.sourceRef))) errors.push('RESOURCE_EXTERNAL_SOURCE');
  if (['plain-text','markdown','sanitized-html','article'].includes(r.format ?? '') && !r.content) errors.push('RESOURCE_CONTENT_REQUIRED');
  return errors;
}

export function resolveEducationalResource(resource: EducationalResource | undefined): ResourceDelegation {
  if (!resource) return { resourceId: 'unknown', owningApplication: 'foundry-class', requiredRenderer: null, format: 'unsupported', access: 'authorized', dependencies: [], validation: ['MISSING_RESOURCE'], availability: 'missing', status: 'missing-resource', destination: 'unavailable-card' };
  const validation = validateEducationalResource(resource);
  const base = { resourceId: resource.id, owningApplication: resource.owningApplication, ...(resource.storageRef === undefined ? {} : { storageRef: resource.storageRef }), format: resource.format, access: resource.access, dependencies: resource.relatedResourceRefs ?? [], validation, availability: resource.availability };
  if (validation.length) return { ...base, requiredRenderer: null, status: 'invalid-content', destination: 'unavailable-card' };
  if (resource.access === 'authorized') return { ...base, requiredRenderer: null, status: 'requires-user-action', destination: 'unavailable-card' };
  if (resource.availability === 'missing') return { ...base, requiredRenderer: null, status: 'missing-resource', destination: 'unavailable-card' };
  if (resource.availability === 'offline' || resource.availability === 'unavailable') return { ...base, requiredRenderer: null, status: 'offline', destination: 'unavailable-card' };
  if (!supported.has(resource.format)) return { ...base, requiredRenderer: null, status: 'unsupported-format', destination: 'unavailable-card' };
  if (resource.format === 'external-link') return { ...base, requiredRenderer: 'external-link', status: 'requires-user-action', destination: 'external-link' };
  if (resource.format === 'pdf' || resource.format === 'document') return { ...base, requiredRenderer: 'NotebookDocumentViewer', status: resource.availability === 'preview' ? 'preview-available' : 'ready', destination: 'document-viewer' };
  return { ...base, requiredRenderer: 'ResourceRenderer', status: resource.availability === 'preview' ? 'preview-available' : 'ready', destination: 'resource-renderer' };
}

export function validateResourceCollection(resources: EducationalResource[]): { errors: string[]; byResource: Record<string, string[]> } {
  const ids = new Set<string>(); const errors: string[] = []; const byResource: Record<string, string[]> = {};
  for (const resource of resources) { const item = validateEducationalResource(resource); if (ids.has(resource.id)) item.push('RESOURCE_DUPLICATE_ID'); ids.add(resource.id); if (item.length) byResource[resource.id || 'unknown'] = item; }
  return { errors, byResource };
}

export function sanitizeEducationalHtml(source: string): string {
  return source.replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '').replace(/\son\w+\s*=\s*(["']).*?\1/gi, '').replace(/\s(href|src)\s*=\s*(["'])\s*(javascript:|data:).*?\2/gi, '').replace(/<\/?(h[1-6]|p|ul|ol|li|strong|em|table|tr|th|td|br|img)(\s[^>]*)?>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
