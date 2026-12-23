# EDU-01 — Shared Teacher Tool Registry (Plan)

| Tool | Owner / execution | Permission | Input → output | Standalone alternative |
| --- | --- | --- | --- | --- |
| `teacher.get_board_context` | FOUNDRY AI context + canvas adapter | read | `{scope}` → bounded manifest/citations | `AIContextManager` selected/visible scope |
| `teacher.explain_canvas` | Slate AI in Slate Mode; FOUNDRY chat in Standalone | read | `{objectIds?, question}` → explanation with source refs | Foundry AI response |
| `teacher.create_canvas_plan` | FOUNDRY registered `canvas.*` proposal | create_modify, approval | `{lessonGoal, scope}` → preview/approval/result | Same FOUNDRY tools |
| `teacher.open_learning_app` | App registry/controller bridge | open_focus | `{appId, courseId?}` → app state | Local controller launch |
| `teacher.get_materials` | File Browser/FOUNDRY documents adapter | read | `{courseId, query}` → document refs/extraction status | SharedDatabase documents/chunks |
| `teacher.create_study_guide` | FOUNDRY study-guide record | create_modify, approval | `{courseId, evidenceRefs}` → guide ID | Same local route |
| `teacher.assess_understanding` | Slate AI planning; FOUNDRY result store | read/create_modify, approval | `{activityId, evidence}` → rubric feedback | FOUNDRY review mode only |
| `teacher.start_study_session` | Chrono owner | create_modify, approval | `{courseId, duration}` → session state | FOUNDRY study-session record only |
| `teacher.get_research_sources` | AXISTRATUM planned adapter | read | `{query, citationStyle}` → cited source descriptors | FOUNDRY local documents/RAG |

Every tool requires capability-health validation, schema validation, approval/trace through the Native Tool Registry where external, and explicit unavailable results. No content source grants execution authority.

## Implemented Native Tools (live registry, EDU-09)

45 `education.*` tools are registered in Slate's Native Tool Registry (verified live via `getNormalizedTools`, zero duplicates). EDU-09 additions:

| Tool | Owner / execution | Permission | Input → output |
| --- | --- | --- | --- |
| `education.open_demonstration` | Slate graphing bridge → shell + app clients | safe action | `{plotId?, plot?, sliders?, simulation?, dataset?}` → window open + queued configure |
| `education.configure_demonstration` | graphing app command mailbox | safe action | `{plotId?, plot?, sliders?, simulation?, dataset?}` → applied visualization state |
| `education.get_visualization_state` | graphing app `get_state` | read-only | `{}` → active plot/sliders/simulation or `available:false` |
| `education.export_visualization` | graphing app `export_snapshot` → server data dir | approval (WRITE) | `{format: png\|state\|csv\|json}` → file path or inline state |
| `education.get_learning_analytics` | FOUNDRY academic records (read-only aggregation) | read-only | `{courseId?}` → study time, completion, SM-2, gaps, boards, deadlines |
| `education.get_course_progress` | FOUNDRY academic records (read-only aggregation) | read-only | `{courseId?}` → per-course progress rollup |
| `education.get_teaching_workflows` | Slate Workflow Template Manager | read-only | `{}` → EDUCATION template list |
| `education.execute_learning_workflow` | Workflow Template Manager → orchestrator | approval (WRITE) | `{templateId, inputs?, title?}` → workflow + orchestration run |

EDU-06/07/08 tools (presentations, lesson plans, study guides, flashcards, UDL, choice boards, essay analysis, activity tracking) and EDU-05 productivity tools (Chrono timers, Sticky Notes, authorized materials, Regimen, Calendar) are also live; see `EDU_09_VERIFICATION_RESULTS.md` §4 for the full reconciled count.
