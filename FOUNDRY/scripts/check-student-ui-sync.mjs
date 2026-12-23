// Verifies (or with --write, refreshes) the byte-identical copies of the shared Student UI sheets.
// Sheets: student-ui.css (Phase 6 tokens) and spatial-glass.css (Phase 6A components).
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const SHEETS = ["student-ui.css", "spatial-glass.css"];
let bad = 0;
for (const name of SHEETS) {
  const source = resolve(here, "../src/styles", name);
  const copies = [resolve(here, "../../FOUNDRY-CLASS/src", name), resolve(here, "../../FOUNDRY-NOTEBOOK/src", name)];
  const want = readFileSync(source);
  for (const c of copies) {
    let have = null;
    try { have = readFileSync(c); } catch { /* missing */ }
    if (have && have.equals(want)) { console.log("in sync:", c); continue; }
    if (process.argv.includes("--write")) { writeFileSync(c, want); console.log("written:", c); }
    else { console.error("OUT OF SYNC:", c); bad++; }
  }
}
process.exit(bad ? 1 : 0);
