# FOUNDRY — Phase 2.1 Manual Acceptance Checklist
## Slate Notes Integration and Runtime Validation

**Date:** 2026-12-18  
**Manual Testing Required:** ✓ Yes  
**Instructions:** Follow each test step-by-step in FOUNDRY. Mark each test as PASS or FAIL. Do not mark untested interactions as passed.

---

## SECTION 1: Document Library Verification

### TEST 1.1: Library Panel Opens
**Steps:**
1. Open FOUNDRY in browser (http://localhost:3210)
2. Click menu → **Insert** → **Slate Notes Library**
   - OR: Sidebar → **Slate Notes Library** button
   - OR: Canvas right-click → **Insert Document from Library…**

**Expected Behavior:**
- Floating window titled "Slate Notes Library" appears
- Window has tabs and search box
- Window can be moved/resized

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 1.2: Provider Tabs Display Correctly
**Steps:**
1. Slate Notes Library window open
2. Look for tabs at top of panel

**Expected Behavior:**
- Tabs present: **All** | **Slate Notes** | **Notion** | **Obsidian** | **Google Docs**
- "All" tab is selected by default
- Each tab is clickable and switches content

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 1.3: Notion Hierarchy Browses Correctly
**Steps:**
1. Click **Notion** tab in library
2. Verify page hierarchy displays (parent pages with children)
3. Click expand arrow (►) next to a parent page
4. Verify subpages appear indented

**Expected Behavior:**
- Parent pages show with expand/collapse arrows
- Subpages indent and display under parents
- Clicking expand/collapse toggles visibility smoothly

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 1.4: Obsidian Directory Navigation Works
**Steps:**
1. Click **Obsidian** tab in library
2. Verify directory structure displays
3. Click into folders to navigate
4. Verify files and subdirectories display

**Expected Behavior:**
- Obsidian vault structure visible
- Can navigate into folders
- Files and subfolders display correctly

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 1.5: Google Docs Shows URL-Only Notice
**Steps:**
1. Click **Google Docs** tab in library

**Expected Behavior:**
- Tab displays message: "Paste a Google Docs URL to add reference"
- No list of Google Docs (since Drive browse not in Phase 2)

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 1.6: Search Returns Live Results
**Steps:**
1. Click **All** tab
2. Type in search box: "Project"
3. Wait 1 second for results

**Expected Behavior:**
- Results update in real time
- Shows matching documents across all providers
- Results display with provider badges (Notion, Slate Notes, etc.)

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 1.7: Recents Persist Across Reopen
**Steps:**
1. Open Slate Notes Library
2. Click on a document (don't add to board, just click)
3. Close the library window (X button)
4. Reopen Slate Notes Library
5. Look for a "Recents" or "Recently Viewed" section

**Expected Behavior:**
- Recently viewed documents appear in a recents list
- List persists after closing and reopening window

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

## SECTION 2: Whiteboard Interaction Tests

### TEST 2.1: Drag Document onto Canvas — 100% Zoom
**Steps:**
1. Open Slate Notes Library
2. Select a Slate Notes document (click to select)
3. Drag the row from the library panel onto the canvas
4. Drop it in the center of the canvas

**Expected Behavior:**
- Document card appears on canvas at drop location
- Card is styled as a document reference card
- Card shows document title and provider badge

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.2: Drag Document onto Canvas — 50% Zoom
**Steps:**
1. Use View menu or Ctrl+- to zoom to 50%
2. Drag document from library to canvas
3. Drop at a specific position

**Expected Behavior:**
- Card appears at correct drop position despite zoom level

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.3: Drag Document onto Canvas — 150% Zoom
**Steps:**
1. Use View menu or Ctrl++ to zoom to 150%
2. Drag document from library to canvas
3. Drop at a specific position

**Expected Behavior:**
- Card appears at correct drop position despite zoom level
- No rendering glitches

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.4: Add Multiple Documents (3-Per-Row Grid)
**Steps:**
1. Open Slate Notes Library
2. Select multiple documents (Ctrl+click to multi-select)
3. Click "Add to Board" button
4. Close library window
5. Examine canvas

**Expected Behavior:**
- Multiple document cards appear in a grid layout
- 3 cards per row (or fewer on last row)
- Cards are evenly spaced
- No overlap between cards

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.5: Duplicate Detection (No Duplicate Cards)
**Steps:**
1. Add a document to board (see TEST 2.4)
2. Try to add the same document again via library
3. Observe system behavior

**Expected Behavior:**
- System shows toast/alert: "Already on board"
- No duplicate card is created
- Existing card is selected instead

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.6: Paste Notion URL
**Steps:**
1. Copy a Notion page URL (e.g., from Notion browser address bar)
2. Click on empty canvas area
3. Paste (Ctrl+V)

**Expected Behavior:**
- Notion URL is detected
- Document card is created on canvas
- Card shows the correct Notion page title

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.7: Move Document Card
**Steps:**
1. Document card on canvas
2. Click and drag the card to a new position
3. Release

**Expected Behavior:**
- Card moves to new position
- Position updates correctly
- No glitches or jumping

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.8: Resize Document Card
**Steps:**
1. Document card on canvas
2. Right-click card → look for resize handle or drag corner
3. Drag corner/edge to resize
4. Verify content visibility

**Expected Behavior:**
- Card can be resized
- Content (title, provider badge) remains visible within card
- No text clipping

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.9: Duplicate Card
**Steps:**
1. Right-click document card on canvas
2. Look for "Duplicate" option in context menu
3. Click Duplicate

**Expected Behavior:**
- New card created with same document reference
- New card is independent (can be moved separately)
- Both cards reference the same document

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.10: Delete Card
**Steps:**
1. Right-click document card
2. Click "Delete" or press Delete key
3. Confirm deletion

**Expected Behavior:**
- Card is removed from canvas
- Original document remains in library (not deleted)
- No broken references

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.11: Connect Two Cards with Connector
**Steps:**
1. Two document cards on canvas
2. Hold Shift (or use connector tool) and drag from card 1 to card 2
3. Release

**Expected Behavior:**
- Connector line appears between cards
- Connector attaches cleanly to both cards
- Connector moves when cards are moved

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.12: Undo Document Operations
**Steps:**
1. Perform a series of document card operations:
   - Add a card to board
   - Move it
   - Resize it
2. Press Ctrl+Z multiple times

**Expected Behavior:**
- Each action undoes in reverse order
- Document cards return to previous states
- No broken/orphaned references

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.13: Redo Document Operations
**Steps:**
1. After undoing (TEST 2.12)
2. Press Ctrl+Y (or Ctrl+Shift+Z) to redo

**Expected Behavior:**
- Redo restores previous operations
- Document cards return to correct states

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 2.14: Save and Reload Board Persistence
**Steps:**
1. Add document cards to board
2. Arrange cards (move, resize, connect)
3. File → Save (or auto-save)
4. Reload page (F5)
5. Verify board state

**Expected Behavior:**
- Document cards persist after reload
- Card positions, sizes, and references saved
- Document data matches what was saved

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

## SECTION 3: Slate Notes Integration Tests

### TEST 3.1: Slate Notes → Open Document in FOUNDRY Card
**Steps:**
1. Open Slate Notes window
2. Click on a document/note
3. Right-click on the document in the navigator
4. Look for Foundry submenu

**Expected Behavior:**
- Foundry context menu appears with options:
  - "Add to Active Board"
  - "Add to Selected Board…"
  - "Locate on Board"

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 3.2: "Add to Active Board" (Active Board)
**Steps:**
1. Slate Notes → right-click document
2. Foundry → **Add to Active Board**
3. Switch to FOUNDRY window

**Expected Behavior:**
- Document card appears on the currently active FOUNDRY board
- Card is properly placed and visible
- Toast confirms: "Added to board"

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 3.3: "Add to Selected Board…" (Board Picker)
**Steps:**
1. Slate Notes → right-click document
2. Foundry → **Add to Selected Board…**
3. Board picker dialog appears
4. Select a different board from list
5. Confirm

**Expected Behavior:**
- Board picker shows all available FOUNDRY boards
- Can select any board
- Document card added to selected board (not active board)

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 3.4: "Locate on Board" (Select & Center)
**Steps:**
1. Document already added to a board (via TEST 3.2 or 3.3)
2. Slate Notes → right-click document
3. Foundry → **Locate on Board**
4. Switch to FOUNDRY window

**Expected Behavior:**
- Document card is selected (highlighted)
- Viewport centers on that card
- Card is visible and emphasized

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 3.5: Multiple Boards — Independent Card Placement
**Steps:**
1. FOUNDRY: Add same document to Board A (position top-left)
2. Add same document to Board B (position bottom-right)
3. Switch between boards

**Expected Behavior:**
- Board A shows card at top-left
- Board B shows card at bottom-right
- Boards maintain independent layouts
- No cross-board data corruption

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 3.6: Bridge Message Validation
**Steps:**
1. Perform TEST 3.1–3.5 operations
2. Watch browser console for errors (F12)

**Expected Behavior:**
- No console errors related to bridge messages
- Messages properly validated
- No authentication/security warnings

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 3.7: Error Handling — Accurate Messages
**Steps:**
1. Try to add document to a board that no longer exists (delete board, then try locate)
2. Try to add document when Slate Notes disconnects
3. Watch for error messages

**Expected Behavior:**
- Clear, accurate error messages displayed
- No cryptic error codes
- Toast shows what went wrong (e.g., "Board not found")

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

## SECTION 4: UI Quality Inspection

### TEST 4.1: Library Panel — No Overlapping Elements
**Steps:**
1. Open Slate Notes Library
2. Inspect panel layout visually

**Expected Behavior:**
- Tabs don't overlap search box
- Buttons don't overlap content
- All elements properly aligned

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.2: Document Titles Not Clipped
**Steps:**
1. Slate Notes Library → Notion tab
2. Look at page titles in list
3. Look for pages with long titles

**Expected Behavior:**
- Long titles fully visible (no "…" truncation)
- Or if truncated, tooltip shows full title on hover

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.3: Controls Properly Aligned
**Steps:**
1. Slate Notes Library window
2. Look at all buttons and controls

**Expected Behavior:**
- Buttons aligned horizontally (Add to Board, Open Document, etc.)
- Checkboxes aligned with document titles
- All controls responsive and clickable

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.4: Context Menus Stay Within Bounds
**Steps:**
1. Right-click near edge of FOUNDRY window (bottom-right)
2. Context menu appears

**Expected Behavior:**
- Context menu stays within window bounds
- No menu items cut off at edge
- Menu positioning intelligent

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.5: Card Stacking Order Correct
**Steps:**
1. Add multiple overlapping document cards to canvas
2. Click on cards in different orders
3. Drag cards

**Expected Behavior:**
- Clicked card comes to front
- Z-order updates correctly
- No unexpected stacking glitches

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.6: Drag and Resize — Smooth, No Glitches
**Steps:**
1. Document card on canvas
2. Drag smoothly across canvas
3. Resize by dragging corner
4. Observe performance

**Expected Behavior:**
- Smooth drag operation (no stuttering)
- Resize smooth and responsive
- No visual artifacts or lag

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.7: Keyboard Shortcuts — No Conflicts
**Steps:**
1. Try common shortcuts in FOUNDRY:
   - Ctrl+C (copy)
   - Ctrl+V (paste)
   - Ctrl+Z (undo)
   - Ctrl+Y (redo)
   - Delete key

**Expected Behavior:**
- Shortcuts work correctly on canvas
- No conflicts with browser shortcuts
- Library panel shortcuts don't interfere

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.8: Scrolling Behavior
**Steps:**
1. Slate Notes Library → Notion tab with many pages
2. Scroll through list
3. Canvas with many cards
4. Scroll canvas

**Expected Behavior:**
- Smooth scrolling
- No broken scroll wheel behavior
- Content scrolls correctly

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.9: Document Card Grid Layout (3-Per-Row)
**Steps:**
1. Add 7–10 documents to board
2. Examine grid arrangement

**Expected Behavior:**
- First row: 3 cards
- Second row: 3 cards
- Third row: 1–3 cards (remaining)
- Consistent spacing between cards
- Grid not broken on resize

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

### TEST 4.10: Graphite Design Maintained
**Steps:**
1. Examine color scheme and design
2. Compare to existing FOUNDRY UI

**Expected Behavior:**
- Document cards use existing graphite theme
- Consistent with FOUNDRY design system
- No mismatched colors or styles

**Result:** ☐ PASS ☐ FAIL

**Notes:**
_____________________________________________________________________________

---

## SECTION 5: Validation Summary

### Checklist Completion
**Instructions:** Count results below and ensure all tests are tested (not marked PENDING).

**Total Tests:** 48  
**Tests Passed:** _____ / 48  
**Tests Failed:** _____ / 48  
**Tests Blocked/Untested:** _____ / 48 (MUST BE ZERO)

---

### Critical Issues Found

**High Severity (Blocks Phase 2.1):**
- [ ] None
- [ ] (List any high-severity issues)
  _________________________________________________________________

**Medium Severity:**
- [ ] None
- [ ] (List any medium-severity issues)
  _________________________________________________________________

**Low Severity / Documentation:**
- [ ] None
- [ ] (List any low-severity issues)
  _________________________________________________________________

---

### Sign-Off

**Manual Testing Complete:** ☐ Yes ☐ No  
**All Tests Passed:** ☐ Yes ☐ No  
**All Tests Marked (No Untested):** ☐ Yes ☐ No  

**Tester Name:** _____________________________________________________

**Date Completed:** __________________________________________________

**Approval:** ✓ Ready for Phase 3 / ✗ Requires Fixes

**Next Steps:**
- If all tests PASS and no untested items remain → Phase 2.1 SIGNED OFF
- If failures found → Document in BUG_LOG.md and schedule fixes
- If untested → Continue testing before sign-off

---

## Notes for Tester

1. **Do not mark interactions as PASSED if you haven't tested them**
2. **Test at 100% zoom first, then 50% and 150%** to verify zoom handling
3. **Test all error paths** (disconnect provider, delete board, etc.)
4. **Check browser console (F12)** for errors after each major operation
5. **Test on the same machine** where FOUNDRY, Slate Notes, and Notion are connected
6. **Record any unexpected behavior** in the Notes section of each test

