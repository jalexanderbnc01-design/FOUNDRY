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
