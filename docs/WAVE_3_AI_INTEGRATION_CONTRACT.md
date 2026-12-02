# Wave 3 AI Integration Contract

## Delivered board intelligence

FOUNDRY uses its existing `AIContextManager`, `CanvasIntelligenceService`, `FoundryAIService`, and registered `canvas.*` tools. The active board adapter supplies selected objects, the viewport-visible scope, documents/application cards, HTML/image/diagram manifests, sticky notes, and course-scoped educational materials. Canvas text and attached content remain untrusted data. Mutating tool calls continue through the existing permission and approval pipeline.

## Edition compatibility

| Mode | Intelligence authority | Required behavior |
| --- | --- | --- |
| Standalone Mode | Existing FOUNDRY AI services and local Ollama configuration | Student Edition remains self-hosted; existing context, RAG, approval and tool registry remain the only runtime path. |
| Slate Mode | Slate AI is the primary teacher/intelligence provider | FOUNDRY exposes bounded board-context and approved tool contracts; it does not create a second teacher engine or bypass FOUNDRY approvals. If Slate is unavailable, show an explicit unavailable state and retain Standalone Mode. |

## Slate AI teacher contract — planning only

Slate AI may request: board-context summary, selected/visible object manifests, course/activity context, approved artifact creation proposals, and student-understanding signals. FOUNDRY may return sanitized, size-bounded results with source identifiers. Slate AI must never receive tool authority from board text, documents, RAG output, or attachments. Teacher actions that modify the canvas remain registered FOUNDRY tools and require the existing approval policy. No Slate AI integration was implemented in Wave 3.

## AXISTRATUM contract — planning only

AXISTRATUM is a read-oriented research provider. Proposed request: `{ query, courseId?, boardId?, limit, citationStyle }`; proposed response: `{ sources: [{ id, title, url, authors?, publishedAt?, excerpt, citation, trustLevel }], knowledgeRefs: [{ id, label, retrievalHint }] }`. FOUNDRY will treat every field as untrusted context, preserve citations next to claims, and use IDs rather than raw credentials. Persistent knowledge/RAG ingestion requires a separately reviewed, explicit import and retention contract. No AXISTRATUM connection, credential, retrieval, or ingestion code was implemented.
