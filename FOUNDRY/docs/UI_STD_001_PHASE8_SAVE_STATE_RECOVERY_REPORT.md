# UI-STD-001 Phase 8 — Unified Save State, Autosave, Version History and Recovery Report

**Status:** Implemented and deployed to the managed Foundry runtime on port `3210`.
**Automated verification:** 9 suites / 160 checks passed. `npx tsc --noEmit` and production builds passed.
**Live browser interaction verification:** BLOCKED (manual) — browser reading and screenshots are unavailable on this Windows host. HTTP/WebSocket runtime tests are actual executed tests; visual interaction acceptance rows are not claimed as passed.

## 1. Existing capabilities reused

| Capability | Existing owner retained |
|---|---|
| Board elements, geometry and relationships | SQLite `BoardStore` / `SqliteBoardStore` |
| Per-element revisions and operation history | Existing revision maps, `BoardOperation`, undo/redo and three-way reconciliation |
| Phase 7 acknowledgments | `clientToken` / `operationId` → `persistence:ack` / `persistence:error` |
| Interface layout | `WindowManager` persisted layout and System Console controller storage |
| Viewport | Phase 7 `foundry.viewport.<boardId>` localStorage key |
| Preferences | `SettingsManager` / `foundry_settings` |
| Backups and portable files | Existing verified SQLite backups and portable export/import |
| Board duplication | Existing independent-board duplicate route, reused for File → Save As |

The Phase 8 Save State Manager is a coordinator, not a second board database. It records category ownership and performs draft/checkpoint/session requests against the existing services.

## 2. Save-state architecture

### Durable server records (same SQLite database)

Schema version 3 adds:

- `board_save_state` — board-scoped revision and update time.
- `save_operation_receipts` — operation ID, board ID, status, revision, base revision and error.
- `recovery_drafts` — board/session identity, base revision, committed snapshot and pending-operation metadata.
- `board_checkpoints` — named/automatic board snapshots with revision, element count and relationship count.

Normal element data remains canonical in `elements`. Checkpoints and drafts are recovery/version records, not a competing board store.

### Commit and retry flow

```text
Completed interaction
  → existing local operation/history update
  → committed operation ID + payload retained in pending map
  → per-board serialized write gate
  → durable receipt + SQLite write
  → board revision advance
  → persistence:ack (or persistence:error)
  → confirmed cleanup / pending retry + durable recovery draft
```

- Preflight checks run before in-memory element mutation, so duplicate or stale messages cannot alter the live cache.
- Confirmed operation IDs are acknowledged as duplicates without another write.
- Retry messages carry the last confirmed board revision; stale revisions fail with `SAVE_CONFLICT`.
- Transient pointer updates remain ack-free and do not write SQLite.
- Completed canvas gesture commits now send their final operation once; this fixes an existing gap where transient drags were recorded in history but not sent for persistence.
- The three-way merge was corrected to apply non-conflicting `after` fields, preserve third-party edits, and detect full conflicts.

## 3. User-facing controls

- Compact save indicator in `StatusBar`: Saved, Unsaved, Saving, Offline, Failed, Recovering and Conflict states, with last confirmed timestamp. Clicking opens Settings → Save & Recovery.
- New **Save & Recovery** settings tab:
  - Autosave, save interval, save-after-interactions, save-before-board-switch, restore-session, recovery-draft and automatic-checkpoint preferences.
  - Checkpoint interval and retention controls.
  - Actual revision, pending/failed operation counts, last acknowledgment/error, recovery availability, checkpoint storage and connection diagnostics.
  - Save Now, Create Checkpoint, Version History and Recovery Center actions.
- File menu (desktop and compact board menu): Save, Save As, Create Checkpoint, Version History, Recovery Center and Save & Recovery Settings.
- Ctrl/Cmd+S is handled by the existing canvas keyboard system and listed in the shortcut reference.
- Version previews and recovery previews are read-only. Restore/Recover requires a separate explicit action and creates a pre-restore/pre-recovery checkpoint.

## 4. Modified and added files

```text
server.ts                                             commit lock, preflight, receipts, revision APIs, checkpoint/draft routes
src/server/persistence/SqliteBoardStore.ts            schema v3 and durable save/recovery records
src/server/persistence/SaveRecoveryUtils.ts           NEW snapshot validation and independent-board cloning
src/services/SaveStateManager.ts                      NEW client coordinator and API wrapper
src/services/SettingsManager.ts                       saveRecovery preferences
src/hooks/useRealtimeBoard.ts                         pending queue, retry, drafts, autosave, session/recovery state
src/utils/undoManager.ts                              corrected three-way conflict merge
src/components/SaveRecoveryPanel.tsx                  NEW settings/version/recovery/diagnostics UI
src/components/SettingsModal.tsx                      Save & Recovery tab
src/components/StatusBar.tsx                          save indicator
src/components/Header.tsx                             File/compact-menu commands
src/components/Canvas.tsx                             Ctrl/Cmd+S handler
src/components/ShortcutsModal.tsx                     shortcut reference
src/components/PropertiesPanel.tsx                    expanded save-status states
src/App.tsx                                           action wiring and session metadata
tmp/ui-std/save-recovery-utils-test.ts                NEW pure safety tests
tmp/ui-std/save-recovery-test.cjs                     NEW disposable-board runtime tests
```

## 5. Automated results (executed)

| Suite | Result |
|---|---:|
| `save-recovery-utils-test.ts` | 14/14 |
| `display-size-test.ts` | 26/26 |
| `routing-test.ts` | 24/24 |
| `attachment-math-test.ts` | 14/14 |
| `layout-test.ts` | 12/12 |
| `persistence-test.cjs` | 8/8 |
| `style-persistence-test.cjs` | 17/17 |
| `save-ack-test.cjs` | 9/9 |
| `save-recovery-test.cjs` | 36/36 |
| **Total** | **160/160** |

The runtime suite uses disposable boards and verifies confirmed writes, duplicate suppression, stale revision rejection, transient-write preservation, snapshot save/retry, checkpoint preview/restore/pre-restore preservation, independent Save As, durable recovery, recovery conflict protection, invalid snapshot rejection, actual diagnostics and transactional batch commits.

## 6. Acceptance tests

| Test | Result |
|---|---|
| Manual Save | PASS (checkpoint-backed Save Now path implemented; runtime checkpoint tests pass); live button BLOCKED |
| Autosave pending changes | PASS (retry/draft logic implemented; runtime retry tests pass); live timer BLOCKED |
| Move and resize elements | PASS (transactional batch commit runtime test); live drag BLOCKED |
| Close and reopen / session restored | Implemented using existing board/viewport/WindowManager/controller storage; live restart BLOCKED |
| Interrupt connection / pending retained | Implemented pending map + durable drafts; live disconnect BLOCKED |
| Reconnect without duplication | PASS (duplicate operation ID runtime test); live reconnect BLOCKED |
| Simulate failed write | PASS for stale/invalid writes; actual disk-failure injection BLOCKED |
| Simulate interrupted session | PASS for durable draft creation/recovery API; crash simulation BLOCKED |
| Create checkpoint | PASS |
| Preview checkpoint | PASS (read-only runtime test) |
| Restore checkpoint | PASS, including pre-restore checkpoint |
| Save As | PASS (independent board and original preservation) |
| Conflict between sessions | PASS for stale revision and three-way merge unit cases; live multi-session BLOCKED |
| Reload connected elements | Existing relationship/style suites PASS; live reload BLOCKED |
| Rapid dragging | PASS (25 transient moves produce no SQLite writes in persistence suite) |
| Switch boards / contamination | Board-scoped records and cleanup implemented; live switch BLOCKED |
| Reset interface layout | Existing WindowManager reset path unchanged; canvas data preserved by code path |

## 7. Known limitations

- Live browser interaction, visual layout, actual browser reload/restart, disconnect/reconnect and crash recovery remain manual/BLOCKED on this host.
- Automatic checkpoints run from the client while Foundry is open. There is no server-side checkpoint scheduler; a closed application does not create new automatic checkpoints.
- The per-board write lock coordinates the single managed Node runtime. It is not a distributed lock for multiple independent server processes.
- Recovery drafts contain full committed snapshots. Very large boards may exceed browser `keepalive` request limits; the periodic durable-draft path remains the primary mechanism.
- Pre-restore and pre-recovery safety checkpoints currently use a fixed retention of 20; the user checkpoint-retention preference applies to ordinary checkpoints.
- Actual SQLite disk-failure injection and multi-process/multi-session conflict testing were not performed.
- Existing backup restore remains a whole-database operation; the new Version History restore is board-scoped and does not alter that legacy endpoint.

## 8. Deployment status

- Managed restart completed through `POST http://localhost:3002/api/foundry/restart`.
- Runtime status: `LIVE`, port `3210`, healthy `/api/health` response.
- Served client asset verified: `index-BuAQG5dj.js` contains Save & Recovery, Recovery Center, Version History, session storage and Ctrl/Cmd+S references.
- Served server bundle verified to contain preflight, operation receipts, checkpoint and recovery routes.
