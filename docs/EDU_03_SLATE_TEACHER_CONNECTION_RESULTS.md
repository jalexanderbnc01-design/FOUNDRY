# EDU-03 — Slate AI Teacher Connection Results

Date: 2026-12-02

## Delivered scope

Slate AI's existing Native Tool Registry now exposes five read-only FOUNDRY bridge adapters:

- `education.get_courses` → `foundry.courses.read`
- `education.get_tasks` → `foundry.tasks.read`
- `education.get_materials` → `foundry.materials.read`
- `education.get_board_context` → `foundry.board_context.read`
- `education.get_workflows` → `workflow_templates.read`

The Slate adapter sends `caller: "slate-ai"` only to the authenticated EDU-02 server bridge. Its token is read from Slate's server environment and is not included in a tool schema, model prompt, result, or trace. FOUNDRY remains the data owner. No write capability was added.

`educationMode: "teacher"` is an explicit Slate AI local-agent mode. It refuses a non-Ollama provider (`EDUCATION_TEACHER_REQUIRES_OLLAMA`) rather than changing providers. It deterministically preloads only the relevant bounded, read-only FOUNDRY context before local reasoning and labels it untrusted. It does not make AXISTRATUM, Data Manager, or any other unverified external service operational.

## Actual runtime verification

An existing healthy FOUNDRY EDU-02 runtime was listening on port 3013 with its bridge token configured. Slate was configured only in the test process with the corresponding server-side token. A separate attempted launch correctly failed with an address-in-use error and was not used as evidence.

| Check | Observed result |
| --- | --- |
| Native registry discovery | All five `education.*` tools were discoverable, `READ-ONLY`, and routed through the registry's dynamic-provider execution path. |
| Direct FOUNDRY reads | Courses: 5; tasks: 25; material references: 40; board context: `default` board with 8 elements; workflow templates: 0. Each completed through the bridge with trace metadata. |
| “What courses am I taking?” | `gpt-oss:20b` on Ollama made an actual `education.get_courses` tool call. The response listed the five retrieved Fall 2026 courses. |
| “Show my unfinished assignments.” | Teacher Mode preloaded actual task data before `gpt-oss:20b` inference and returned the pending assignments. |
| “Help me prepare for my next lesson.” | Teacher Mode preloaded actual courses, tasks, and material references before `gpt-oss:20b` inference; the model requested the missing course/lesson choice instead of inventing one. |
| “Explain what is currently on my FOUNDRY board.” | With the active board ID `default`, Teacher Mode preloaded actual board context. The response named *Sprint Brainstorm & Roadmap* and its 8-object type summary. |
| “Create a proposed study plan using my course materials.” | Teacher Mode preloaded courses, tasks, materials, and workflows; `gpt-oss:20b` returned a proposed plan based on retrieved records. |
| Provider routing | All five chat tests reported `actualProvider: ollama`, `actualModel: gpt-oss:20b`, and `fallbackReason: null`. |
| Cancellation | A pre-aborted Slate request returned `EXECUTION_CANCELLED`; replaying the same request ID against FOUNDRY returned HTTP 499 / `CANCELLED`, proving cancel propagation reached the bridge. |
| Timeout | A controlled slow bridge endpoint returned `EDUCATION_BRIDGE_TIMEOUT` and received the bridge cancellation call. The current FOUNDRY reads are synchronous/fast, so an in-flight timeout cannot yet be forced from its production handlers. |
| Auth/configuration failure | Missing Slate bridge token returned `EDUCATION_BRIDGE_NOT_CONFIGURED`; it did not fall back to another provider or data source. |

## Limits retained

- The Board Context tool requires a stable `boardId`; Teacher Mode receives the active board ID from the calling host when available and otherwise asks for one.
- FOUNDRY's current bridge handlers are read-only and mostly synchronous. EDU-03 supports cancellation/timeout propagation; end-to-end interruption of a genuinely long FOUNDRY handler remains unverified until one exists.
- Browser-based Wave 2 canvas acceptance remains outstanding and is intentionally separate from EDU-03.
