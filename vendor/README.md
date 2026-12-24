# Vendored sources

FOUNDRY compiles against a small set of source files that originally lived in two sibling
workspace folders outside this repository. They are copied here so the repository builds on its
own. The original folders were read but not modified.

| Folder here | Copied from | Files | Source commit |
|---|---|---|---|
| `vendor/slate-ai-intelligence-toolkit/` | Slate workspace, `apps/slate-ai-intelligence-toolkit/` (design engine files only) | 11 | 34ca0f3b (these files had no local changes) |
| `vendor/foundry-notebook/` | FOUNDRY-NOTEBOOK workspace, `src/lib/` (contract and engine modules) | 10 | 75c2f35 (6 of the 10 had uncommitted local changes; the copies hold the working-tree versions that FOUNDRY compiled against) |

Imports that previously pointed into the sibling folders were rewritten to point into this
folder. Relative imports between the copied files were preserved.

To refresh a copy, re-copy the file from its source and re-run the build and type check. These
copies are a snapshot, not a live link to the source folders.
