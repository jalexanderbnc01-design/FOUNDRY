# FOUNDRY — STAGE 5 CANVAS TOOLS REGISTRY
## Registered Tools (`AIToolRegistry.ts` + `Stage5ToolRegistrations.ts`)

Total registered tools verified at runtime via `aiToolRegistry.listTools(true)`: **141 tools** across 21 namespaces (`88` Stage 5 / canvas-domain tools + `53` Stage 2–4 application, Google Workspace, Knowledge, RAG, Memory, and Window tools).

---

## Namespace Summary
| Namespace | Count | Purpose |
|---|---|---|
| `canvas` | 46 | State/object reading, creation, safe modification, navigation, selection, controlled deletion |
| `layout` | 14 | Layout discovery, analysis, space finding, 7+ layout generators, preview/apply/cancel/undo |
| `vision` | 8 | Selection/region/object capture, local capability-gated vision inspection |
| `connections` | 10 | Semantic relationship CRUD, suggestions, dependency/path tracing |
| `workspace` | 10 | Structured workspace plan generation, preview, build, template save/export |

---

## Stage 5 Tool Inventory (87 Core Stage 5 Tools + `canvas.connect_objects`)

### 1. Canvas Reading (`read` — 13 tools)
- `canvas.get_state`, `canvas.get_objects`, `canvas.get_object`, `canvas.get_selection`, `canvas.get_visible_objects`, `canvas.get_frame`, `canvas.get_group`, `canvas.get_connections`, `canvas.get_viewport`, `canvas.find_objects`, `canvas.find_nearby`, `canvas.inspect_region`, `canvas.get_bounds`.

### 2. Canvas Creation (`create_modify` — 10 tools)
- `canvas.create_note`, `canvas.create_text`, `canvas.create_shape`, `canvas.create_frame`, `canvas.create_group`, `canvas.create_connector`, `canvas.create_document_card`, `canvas.create_application_card`, `canvas.create_image`, `canvas.create_table`.

### 3. Canvas Modification (`create_modify` / `move_multiple` — 12 tools)
- `canvas.move_object`, `canvas.resize_object`, `canvas.rotate_object`, `canvas.update_content`, `canvas.update_style`, `canvas.align_objects`, `canvas.distribute_objects`, `canvas.group_objects`, `canvas.ungroup_objects`, `canvas.move_to_frame`, `canvas.duplicate_object`, plus Stage 2 `canvas.connect_objects`.

### 4. Canvas Navigation & Selection (`open_focus` — 8 tools)
- `canvas.focus_object`, `canvas.focus_selection`, `canvas.focus_frame`, `canvas.fit_objects`, `canvas.set_viewport`, `canvas.zoom_to_region`, `canvas.select_objects`, `canvas.clear_selection`.

### 5. Controlled Destructive (`delete_data` — 3 tools)
- `canvas.delete_object`, `canvas.delete_selection`, `canvas.clear_frame` (all categorized as `delete_data` → permanently `deny` across all modes in `AIPermissionPolicy`).

### 6. Layout Tools (`layout` — 14 tools)
- `layout.get_available_types`, `layout.analyze_selection`, `layout.find_available_space`, `layout.generate_grid`, `layout.generate_timeline`, `layout.generate_tree`, `layout.generate_mind_map`, `layout.generate_flowchart`, `layout.generate_kanban`, `layout.generate_clusters`, `layout.preview`, `layout.apply`, `layout.cancel`, `layout.undo`.

### 7. Visual Intelligence Tools (`vision` — 8 tools)
- `vision.capture_selection`, `vision.capture_region`, `vision.capture_object`, `vision.inspect_image`, `vision.analyze_diagram`, `vision.compare_objects`, `vision.review_layout`, `vision.extract_visible_text`.

### 8. Connection Tools (`connections` — 10 tools)
- `connections.list`, `connections.inspect`, `connections.suggest`, `connections.create`, `connections.update`, `connections.remove`, `connections.find_related`, `connections.get_dependencies`, `connections.trace_path`, `connections.get_source_relationships`.

### 9. Workspace Tools (`workspace` — 10 tools)
- `workspace.create`, `workspace.inspect`, `workspace.generate_plan`, `workspace.preview_plan`, `workspace.apply_plan`, `workspace.save_template`, `workspace.list_templates`, `workspace.create_from_template`, `workspace.export_template`, `workspace.get_generation_status`.

---

## Verified Tool Handlers
Live verification executed handlers directly for:
- `canvas.create_note`, `canvas.create_text`, `canvas.create_frame`, `canvas.create_connector`, `canvas.move_object` (including locked-object rejection), `canvas.resize_object`, `canvas.group_objects`, `canvas.focus_object`.
- Full presence check confirmed all **87** expected Stage 5 tool IDs are registered with live handlers (`available: true`).
