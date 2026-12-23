# FOUNDRY — Phase 2.1 Acceptance Tests
## Slate Notes Integration and Runtime Validation

**Date:** 2026-12-18  
**Tester:** Claude Haiku 4.5  
**Status:** IN PROGRESS

---

## Test Overview

Phase 2.1 validates the runtime behavior of Slate Notes integration across five critical areas:
1. **Document Library** — Provider browsing, search, filtering
2. **Whiteboard Interactions** — Drag-drop, paste, card management
3. **Slate Notes Integration** — Context menu actions, board navigation
4. **UI Quality** — Layout, stacking, responsive behavior
5. **Validation Requirements** — Only mark tested interactions as passed

---

## 1. Document Library Verification

### 1.1 Library Panel Opens
- **Test:** Open FOUNDRY → Insert menu → "Slate Notes Library"
- **Expected:** Floating window (`slate-notes-library`) opens with tabs visible
- **Result:** ⏳ PENDING

### 1.2 Provider Tabs Display
- **Test:** Verify tabs appear: All / Slate Notes / Notion / Obsidian / Google Docs
- **Expected:** All tabs present, All tab selected by default
- **Result:** ⏳ PENDING

### 1.3 Notion Hierarchy Browsing
- **Test:** Click Notion tab → browse parent pages → expand subpages
- **Expected:** Hierarchy renders correctly, expand/collapse works
- **Result:** ⏳ PENDING

### 1.4 Obsidian Directory Navigation
- **Test:** Click Obsidian tab → navigate directory structure
- **Expected:** Directories list correctly, can navigate into folders
- **Result:** ⏳ PENDING

### 1.5 Google Docs URL-Only Display
- **Test:** Click Google Docs tab → verify message about URL-only availability
- **Expected:** Shows "Paste a Google Docs URL" guidance
- **Result:** ⏳ PENDING

### 1.6 Search Functionality
- **Test:** Use search box → search for existing document (e.g., "Project")
- **Expected:** Live results appear across all providers
- **Result:** ⏳ PENDING

### 1.7 Document Recents
- **Test:** Verify recents persist across panel reopen
- **Expected:** Previously opened documents appear in recents list
- **Result:** ⏳ PENDING

---

## 2. Whiteboard Interactions

| Test | Setup | Action | Expected | Status |
|------|-------|--------|----------|--------|
| **2.1 Drag Document onto Canvas** | Library open, document selected | Drag Slate Notes row to canvas | Card appears at drop position (50%, 100%, 150% zoom) | ⏳ |
| **2.2 Multiple Documents** | Library open, 2+ docs selected | "Add to Board" | Cards appear without overlap, 3-per-row grid | ⏳ |
| **2.3 Paste Notion URL** | Canvas focused, empty | Ctrl+V with Notion page URL | Correct page resolved, card created | ⏳ |
| **2.4 Move Document Card** | Card on canvas | Drag card to new position | Position updates correctly | ⏳ |
| **2.5 Resize Document Card** | Card on canvas | Resize card | Content remains within boundaries | ⏳ |
| **2.6 Duplicate Card** | Card on canvas | Right-click → Duplicate | Independent card created with same reference | ⏳ |
| **2.7 Remove Card** | Card on canvas | Right-click → Delete | Card removed, original document untouched | ⏳ |
| **2.8 Connect Two Cards** | 2 cards on canvas | Draw connector | Connector attaches correctly | ⏳ |
| **2.9 Undo/Redo Operations** | Multiple card operations | Undo / Redo | Document card operations restored correctly | ⏳ |
| **2.10 Save and Reload** | Cards on canvas | Save board, reload page | Cards and references persist | ⏳ |

---

## 3. Slate Notes Integration

### 3.1 Context Menu: Add to Active Board
- **Test:** Slate Notes → right-click document → Foundry ▸ Add to Active Board
- **Expected:** Card appears on current FOUNDRY board
- **Result:** ⏳ PENDING

### 3.2 Context Menu: Add to Selected Board
- **Test:** Slate Notes → right-click → Foundry ▸ Add to Selected Board…
- **Expected:** Board picker menu appears, can select destination board
- **Result:** ⏳ PENDING

### 3.3 Context Menu: Locate on Board
- **Test:** Slate Notes → right-click → Foundry ▸ Locate on Board
- **Expected:** Card selected and viewport centered on that card
- **Result:** ⏳ PENDING

### 3.4 Multiple Board Independence
- **Test:** Add same document to two different boards
- **Expected:** Each board maintains independent card placement
- **Result:** ⏳ PENDING

### 3.5 Bridge Request Validation
- **Test:** Verify bridge requests include source, destination, payload validation
- **Expected:** No cross-board data corruption, secure message passing
- **Result:** ⏳ PENDING

### 3.6 Error Message Accuracy
- **Test:** Trigger error conditions (invalid board, timeout, etc.)
- **Expected:** Accurate error messages displayed, no cryptic failures
- **Result:** ⏳ PENDING

---

## 4. UI Quality Inspection

| Element | Check | Status |
|---------|-------|--------|
| **Library Panel** | No overlapping panels | ⏳ |
| **Document Titles** | Not clipped, full text visible | ⏳ |
| **Controls** | Buttons/menus properly aligned | ⏳ |
| **Context Menus** | Stay within window boundaries | ⏳ |
| **Card Stacking** | Correct z-order on drag/selection | ⏳ |
| **Drag/Resize** | Smooth, no glitches | ⏳ |
| **Keyboard Shortcuts** | No competing/conflicting shortcuts | ⏳ |
| **Scrolling** | Smooth, no broken scroll behavior | ⏳ |
| **Card Positioning** | Grid layout consistent (3-per-row) | ⏳ |
| **Graphite Design** | Existing Foundry design maintained | ⏳ |

---

## 5. Validation Summary

### Tests Not Marked Passed
- Any untested interaction marked as "⏳ PENDING" is NOT considered passed
- All interactions must have explicit test results before Phase 2.1 completion

### Browser Automation Availability
- If browser automation unavailable: ✅ Manual checklist provided above
- If browser automation available: Execute tests and document results

---

## Test Execution Log

**Start Time:** 2026-12-18 (Session start)  
**Browser Tool Status:** ✅ Loaded (slate-browser)  

### Test Results

(Results will be populated as tests execute)

---

## Blocking Issues Found

(None yet)

---

## Sign-off

**Phase 2.1 Completion Status:** TESTING IN PROGRESS
- [ ] All whiteboard interaction tests passed
- [ ] All library panel tests passed  
- [ ] All Slate Notes integration tests passed
- [ ] All UI quality checks passed
- [ ] No untested interactions remain
- [ ] All blocking issues resolved

**Next Phase:** Phase 3 (Document Previews & Advanced Cards) — blocked until Phase 2.1 sign-off

