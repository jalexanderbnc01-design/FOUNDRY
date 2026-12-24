import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Plus,
  Search,
  Trash2,
  Minimize2,
  Maximize2,
  X,
  Tag,
  Palette,
  ExternalLink,
  Image as ImageIcon,
  Check,
  ArrowLeft,
  FileText,
  Sparkles,
} from "lucide-react";
import { windowManager } from "../services/WindowManager";
import { FloatingPanelFrame, useFloatingWindow } from "./FloatingPanelFrame";
import { persistenceManager } from "../services/PersistenceManager";
import { sharedDatabaseClient, AcademicNote } from "../services/data/SharedDatabaseClient";
import { eventBus, FOUNDRY_EVENTS } from "../services/EventBus";
import { FOUNDRY_Z_LAYERS } from "../theme";

export interface StickyNoteItem {
  id: string;
  title: string;
  content: string;
  category: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  imageUrl?: string;
  keycaps?: string[];
  jobBadge?: { label: string; type: "default" | "tailored" | "running" };
}

export interface TornNoteState {
  id: string;
  noteId: string;
  title: string;
  content: string;
  color: string;
  imageUrl?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const DEFAULT_CATEGORIES = ["All Notes", "CS-304", "MATH-240", "PHYS-210", "Research", "Personal"];

const DEFAULT_NOTES: StickyNoteItem[] = [
  {
    id: "note_1",
    title: "Pipeline Hazards & Branch Prediction",
    content: "Review 5-stage RISC-V pipeline forwarding logic and branch target buffer (BTB) penalty calculations for midterm exam.",
    category: "CS-304",
    color: "#fef08a",
    createdAt: Date.now() - 3600000 * 5,
    updatedAt: Date.now() - 3600000 * 2,
    keycaps: ["RISC-V", "HW 3"],
  },
  {
    id: "note_2",
    title: "Gram-Schmidt Orthogonalization",
    content: "Step-by-step vector projections for subspace basis extraction in Linear Algebra. Verify inner product axioms.",
    category: "MATH-240",
    color: "#b4e4f8",
    createdAt: Date.now() - 3600000 * 24,
    updatedAt: Date.now() - 3600000 * 10,
    jobBadge: { label: "Problem Set 4", type: "tailored" },
  },
  {
    id: "note_3",
    title: "Maxwell's Equations Summary",
    content: "Integral and differential forms of Gauss's law, Faraday's law of induction, and Ampere-Maxwell law.",
    category: "PHYS-210",
    color: "#b1f2cf",
    createdAt: Date.now() - 3600000 * 48,
    updatedAt: Date.now() - 3600000 * 12,
  },
  {
    id: "note_4",
    title: "Study Group Meeting Agenda",
    content: "1. Discuss architectural design patterns\n2. Review practice exam questions\n3. Assign presentation slides",
    category: "Personal",
    color: "#e9d5ff",
    createdAt: Date.now() - 3600000 * 72,
    updatedAt: Date.now() - 3600000 * 20,
  },
];

const COLOR_SWATCHES = ["#fef08a", "#b4e4f8", "#b1f2cf", "#e9d5ff", "#fca5a5", "#bae6fd", "#bbf7d0"];

export const STICKY_WINDOW_ID = "sticky-notes";

export function StickyNotesPanel() {
  const winState = useFloatingWindow({
    windowId: STICKY_WINDOW_ID,
    appId: "sticky-notes",
    title: "Sticky Notes Studio",
    defaultPosition: () => ({ x: Math.max(20, window.innerWidth - 440), y: 70 }),
    defaultSize: () => ({ width: 396, height: 640 }),
    zOffset: 2,
  });

  const [notes, setNotes] = useState<StickyNoteItem[]>(() => {
    const saved = persistenceManager.getJson<StickyNoteItem[]>("foundry_sticky_notes");
    if (saved && Array.isArray(saved) && saved.length > 0) return saved;
    try {
      const legacyRaw = localStorage.getItem("career_engine_sticky_notes_v3");
      if (legacyRaw) {
        const legacyNotes = JSON.parse(legacyRaw);
        if (Array.isArray(legacyNotes) && legacyNotes.length > 0) {
          const themeMap: Record<string, string> = {
            purple: "#e9d5ff",
            yellow: "#fef08a",
            green: "#b1f2cf",
            blue: "#b4e4f8",
            pink: "#fca5a5",
            graphite: "#cbd5e1",
          };
          return legacyNotes.map((ln: any, idx: number) => ({
            id: String(ln.id || `legacy_${idx}`),
            title: String(ln.title || "Untitled Note"),
            content: String(ln.body || ln.content || "").replace(/<[^>]*>/g, " ").trim(),
            category: String(ln.category || "Personal"),
            color: themeMap[String(ln.theme || "")] || "#fef08a",
            createdAt: Date.now() - idx * 60000,
            updatedAt: Date.now() - idx * 60000,
            imageUrl: ln.customImage || undefined,
          }));
        }
      }
    } catch {}
    return DEFAULT_NOTES;
  });

  const [categories, setCategories] = useState<string[]>(() => {
    const saved = persistenceManager.getJson<string[]>("foundry_sticky_categories");
    if (saved && Array.isArray(saved) && saved.length > 0) return saved;
    try {
      const legacyCatsRaw = localStorage.getItem("career_engine_sticky_cats_v3");
      if (legacyCatsRaw) {
        const legacyCats = JSON.parse(legacyCatsRaw);
        if (Array.isArray(legacyCats) && legacyCats.length > 0) {
          const merged = Array.from(new Set(["All Notes", ...DEFAULT_CATEGORIES.slice(1), ...legacyCats]));
          return merged;
        }
      }
    } catch {}
    return DEFAULT_CATEGORIES;
  });

  const [activeCategory, setActiveCategory] = useState<string>("All Notes");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState<string>("");
  const [showAddCategory, setShowAddCategory] = useState<boolean>(false);
  const [tornNotes, setTornNotes] = useState<TornNoteState[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);


  useEffect(() => {
    const syncFromSqlNotes = async () => {
      const sqlNotes = await sharedDatabaseClient.fetchNotes();
      if (sqlNotes.length === 0) return;
      setNotes((prev: StickyNoteItem[]) => {
        const prevMap = new Map<string, StickyNoteItem>(prev.map((p) => [p.id, p]));
        const merged: StickyNoteItem[] = sqlNotes.map((sn: AcademicNote) => {
          const existing = prevMap.get(sn.id);
          const tagColor = (sn.tags || []).find((t) => /^color:#[0-9a-fA-F]{6}$/.test(t))?.slice(6);
          const displayTags = (sn.tags || []).filter(
            (t) => !t.startsWith("color:") && !t.startsWith("vid:") && !t.startsWith("pl:")
          );
          return {
            id: sn.id,
            title: sn.title,
            content: sn.content,
            category: sn.courseId || existing?.category || "Personal",
            color: sn.color || tagColor || existing?.color || "#fef08a",
            createdAt: sn.createdAt,
            updatedAt: sn.updatedAt,
            imageUrl: existing?.imageUrl,
            keycaps: existing?.keycaps || (displayTags.length > 0 ? displayTags.slice(0, 3) : undefined),
            jobBadge: existing?.jobBadge,
          };
        });
        const sqlIds = new Set(sqlNotes.map((n) => n.id));
        const localOnly = prev.filter((p) => !sqlIds.has(p.id) && !p.id.startsWith("note_"));
        return [...merged, ...localOnly];
      });
    };

    void syncFromSqlNotes();
    const unsubStorage = eventBus.on(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, () => {
      void syncFromSqlNotes();
    });

    const onCreateFromYouTube = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (!detail || !detail.title) return;
      const category = String(detail.category || "CS-304");
      const noteColor =
        typeof detail.color === "string" && detail.color.startsWith("#") ? detail.color : "#b4e4f8";
      const created: StickyNoteItem = {
        id: detail.id ? String(detail.id) : `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: String(detail.title),
        content: String(detail.content || ""),
        category,
        color: noteColor,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        keycaps: Array.isArray(detail.keycaps) ? detail.keycaps.map(String) : ["YouTube"],
      };
      setNotes((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setCategories((prev) => (prev.includes(category) ? prev : [...prev, category]));
      setActiveCategory("All Notes");
      setSelectedNoteId(created.id);
      if (detail.tearOut) {
        const win = windowManager.getWindow(STICKY_WINDOW_ID);
        const newTorn: TornNoteState = {
          id: `torn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          noteId: created.id,
          title: created.title,
          content: created.content,
          color: created.color,
          x: (win?.position.x ?? 220) + 40,
          y: (win?.position.y ?? 120) + 60,
          width: 310,
          height: 280,
        };
        setTornNotes((prev) => [...prev, newTorn]);
      }
      if (detail.openPanel) {
        windowManager.open(STICKY_WINDOW_ID);
      }
      setToastMessage("Created timestamped Sticky Note");
    };
    window.addEventListener("foundry:youtube-create-sticky-note", onCreateFromYouTube);

    return () => {
      window.removeEventListener("foundry:youtube-create-sticky-note", onCreateFromYouTube);
      unsubStorage();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  // Save notes persistence
  useEffect(() => {
    persistenceManager.setJson("foundry_sticky_notes", notes);
  }, [notes]);

  useEffect(() => {
    persistenceManager.setJson("foundry_sticky_categories", categories);
  }, [categories]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2500);
  }, []);

  const handleCreateNote = () => {
    const newNote: StickyNoteItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: "New Study Note",
      content: "Type your notes, citations, or formulas here...",
      category: activeCategory === "All Notes" ? "CS-304" : activeCategory,
      color: selectedStickyColorDefault(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setNotes([newNote, ...notes]);
    setSelectedNoteId(newNote.id);
    void sharedDatabaseClient.upsertNote({
      id: newNote.id,
      title: newNote.title,
      content: newNote.content,
      courseId: newNote.category !== "Personal" && newNote.category !== "Research" ? newNote.category : undefined,
      color: newNote.color,
      format: "markdown",
      tags: [`color:${newNote.color}`, "sticky-notes"],
    });
    showToast("Created new sticky note");
  };

  const selectedStickyColorDefault = () => {
    return COLOR_SWATCHES[Math.floor(Math.random() * COLOR_SWATCHES.length)];
  };

  const handleDeleteNote = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setNotes(notes.filter((n) => n.id !== id));
    if (selectedNoteId === id) setSelectedNoteId(null);
    void sharedDatabaseClient.deleteNote(id);
    showToast("Deleted note");
  };

  const noteSyncTimerRef = useRef<Record<string, number>>({});

  const handleUpdateNote = (id: string, patch: Partial<StickyNoteItem>) => {
    setNotes((prev) => {
      const nextList = prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n));
      const updated = nextList.find((n) => n.id === id);
      if (updated) {
        if (noteSyncTimerRef.current[id]) {
          window.clearTimeout(noteSyncTimerRef.current[id]);
        }
        noteSyncTimerRef.current[id] = window.setTimeout(() => {
          delete noteSyncTimerRef.current[id];
          void sharedDatabaseClient.upsertNote({
            id: updated.id,
            title: updated.title,
            content: updated.content,
            courseId:
              updated.category !== "Personal" && updated.category !== "Research"
                ? updated.category
                : undefined,
            color: updated.color,
            format: "markdown",
            tags: [`color:${updated.color}`, ...(updated.keycaps || [])],
          });
        }, 420);
      }
      return nextList;
    });
  };

  const handleTearOutNote = (note: StickyNoteItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const existing = tornNotes.find((t) => t.noteId === note.id);
    if (existing) {
      showToast("Note already torn out");
      return;
    }
    const win = winState;
    const startX = win ? win.position.x + 40 : 200;
    const startY = win ? win.position.y + 60 : 150;
    const newTorn: TornNoteState = {
      id: `torn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      noteId: note.id,
      title: note.title,
      content: note.content,
      color: note.color,
      imageUrl: note.imageUrl,
      x: startX + (tornNotes.length * 24) % 150,
      y: startY + (tornNotes.length * 24) % 150,
      width: 310,
      height: 280,
    };
    setTornNotes([...tornNotes, newTorn]);
    showToast("Torn out note onto workspace");
  };

  const handleImageUpload = (noteId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast("Screenshot must be under 4MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleUpdateNote(noteId, { imageUrl: reader.result });
        showToast("Screenshot attached");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  if (!winState || !winState.visible) {
    return null;
  }

  const isMinimized = winState.state === "minimized";
  const renderWidth = winState.state === "expanded" ? Math.min(820, window.innerWidth - 24) : winState.size.width;
  const filteredNotes = notes.filter((n) => {
    const matchesCat = activeCategory === "All Notes" || n.category === activeCategory;
    const matchesSearch =
      !searchQuery ||
      n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      n.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      n.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const selectedNote = notes.find((n) => n.id === selectedNoteId);

  return (
    <>
      {/* Main Sticky Notes floating window — shared frame (drag / 8-edge resize / raise / refit) */}
      <FloatingPanelFrame
        id="sticky-notes-panel"
        windowId={STICKY_WINDOW_ID}
        winState={winState}
        title="Sticky Notes Studio"
        icon={<FileText size={14} className="text-[var(--su-text-link)]" />}
        variant="standard"
        minWidth={280}
        minHeight={380}
        expandedMaxWidth={820}
      >
        {/* Window Content */}
        {!isMinimized && (
          <div className="flex-1 flex flex-col overflow-hidden text-[var(--su-text-primary)]">
            {selectedNote ? (
              /* Detail View for Single Note */
              <div className="flex-1 flex flex-col overflow-hidden foundry-glass-content">
                <div className="p-3 flex items-center justify-between border-b border-[var(--su-border)] shrink-0">
                  <button
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-transparent text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)] text-xs font-medium cursor-pointer transition-colors"
                    onClick={() => setSelectedNoteId(null)}
                  >
                    <ArrowLeft size={14} /> Back to Notes
                  </button>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      {COLOR_SWATCHES.map((col) => (
                        <button
                          key={col}
                          className={`w-3.5 h-3.5 rounded-full border border-[var(--su-border-strong)] transition-transform cursor-pointer ${
                            selectedNote.color === col ? "scale-125 ring-2 ring-[var(--su-accent)]" : "hover:scale-110"
                          }`}
                          style={{ backgroundColor: col }}
                          onClick={() => handleUpdateNote(selectedNote.id, { color: col })}
                        />
                      ))}
                    </div>
                    <button
                      className="su-btn su-btn--primary !min-h-7 !px-2.5 !text-xs"
                      onClick={(e) => handleTearOutNote(selectedNote, e)}
                    >
                      Tear Out
                    </button>
                    <button
                      className="sg-icon-button !w-7 !h-7 text-[var(--su-error)] hover:!bg-[var(--su-error-soft)]"
                      onClick={(e) => handleDeleteNote(selectedNote.id, e)}
                      title="Delete note"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="flex-1 foundry-scroll-area overflow-y-auto p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <select
                      className="foundry-glass-input px-2.5 py-1 text-xs cursor-pointer"
                      value={selectedNote.category}
                      onChange={(e) => handleUpdateNote(selectedNote.id, { category: e.target.value })}
                    >
                      {categories.filter((c) => c !== "All Notes").map((cat) => (
                        <option key={cat} value={cat} className="bg-[var(--su-bg-panel)] text-[var(--su-text-primary)]">
                          {cat}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-[var(--su-text-muted)] tabular-nums">
                      Updated {new Date(selectedNote.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>

                  <input
                    type="text"
                    className="w-full bg-transparent border-none text-base font-bold text-[var(--su-text-primary)] outline-none placeholder:text-[var(--su-text-muted)]"
                    value={selectedNote.title}
                    onChange={(e) => handleUpdateNote(selectedNote.id, { title: e.target.value })}
                    placeholder="Note title..."
                  />

                  <textarea
                    className="foundry-glass-input w-full flex-1 min-h-[140px] p-3 text-sm outline-none resize-none"
                    value={selectedNote.content}
                    onChange={(e) => handleUpdateNote(selectedNote.id, { content: e.target.value })}
                    placeholder="Write note contents here..."
                  />

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="su-btn !min-h-8 !px-2.5 !text-xs">
                      <ImageIcon size={13} />
                      <span>{selectedNote.imageUrl ? "Replace Screenshot" : "Attach Screenshot"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageUpload(selectedNote.id, e)}
                      />
                    </label>
                    {selectedNote.imageUrl && (
                      <button
                        type="button"
                        className="px-2 py-1 rounded text-xs text-[var(--su-error)] hover:bg-[var(--su-error-soft)] cursor-pointer"
                        onClick={() => handleUpdateNote(selectedNote.id, { imageUrl: undefined })}
                      >
                        Remove Image
                      </button>
                    )}
                  </div>

                  {selectedNote.imageUrl && (
                    <div className="rounded-lg overflow-hidden border border-[var(--su-border)] bg-[var(--su-bg-surface)]">
                      <img
                        src={selectedNote.imageUrl}
                        alt={selectedNote.title || "Note screenshot"}
                        className="w-full max-h-48 object-cover"
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Main Feed View */
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Top Action Toolbar */}
                <div className="p-3 pb-2 grid grid-cols-2 gap-2 shrink-0">
                  <button
                    className="su-btn !min-h-9 !text-xs"
                    onClick={handleCreateNote}
                  >
                    <Plus size={15} /> New Note
                  </button>
                  <button
                    className="su-btn !min-h-9 !text-xs"
                    onClick={() => {
                      if (filteredNotes[0]) {
                        handleTearOutNote(filteredNotes[0]);
                      } else {
                        showToast("No notes to tear out");
                      }
                    }}
                  >
                    <ExternalLink size={14} /> Tear Out Top
                  </button>
                </div>

                {/* Categories Bar */}
                <div className="px-3 pb-2 shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {categories.map((cat) => {
                    const count =
                      cat === "All Notes"
                        ? notes.length
                        : notes.filter((n) => n.category === cat).length;
                    const isActive = activeCategory === cat;
                    return (
                      <button
                        key={cat}
                        className={`shrink-0 h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                          isActive
                            ? "bg-[var(--su-accent-soft)] border-[var(--su-accent)] text-[var(--su-text-primary)]"
                            : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                        }`}
                        onClick={() => setActiveCategory(cat)}
                      >
                        {cat}
                        <span
                          className={`text-[10px] tabular-nums px-1.5 rounded ${
                            isActive ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)]" : "bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-muted)]"
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    className="sg-icon-button !w-7 !h-7 border border-[var(--su-border)] bg-[var(--su-glass-bg-control)]"
                    onClick={() => setShowAddCategory(!showAddCategory)}
                    title="Add Category"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {showAddCategory && (
                  <div className="px-3 pb-2 shrink-0 flex items-center gap-2">
                    <input
                      type="text"
                      className="foundry-glass-input flex-1 h-8 px-2.5 text-xs outline-none"
                      placeholder="New category name..."
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && newCategoryName.trim()) {
                          if (!categories.includes(newCategoryName.trim())) {
                            setCategories([...categories, newCategoryName.trim()]);
                            setActiveCategory(newCategoryName.trim());
                          }
                          setNewCategoryName("");
                          setShowAddCategory(false);
                        }
                      }}
                    />
                    <button
                      className="su-btn su-btn--primary !min-h-8 !px-3 !text-xs"
                      onClick={() => {
                        if (newCategoryName.trim()) {
                          if (!categories.includes(newCategoryName.trim())) {
                            setCategories([...categories, newCategoryName.trim()]);
                            setActiveCategory(newCategoryName.trim());
                          }
                          setNewCategoryName("");
                          setShowAddCategory(false);
                        }
                      }}
                    >
                      Add
                    </button>
                  </div>
                )}

                {/* Search Header */}
                <div className="px-3 pb-2 shrink-0">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--su-text-muted)]" />
                    <input
                      type="text"
                      className="foundry-glass-input w-full h-8 pl-8 pr-7 text-xs outline-none placeholder:text-[var(--su-text-muted)]"
                      placeholder="Search notes or tags..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                      <button
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)]"
                        onClick={() => setSearchQuery("")}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Notes Feed List (Stationary header, scrollable cards, responsive to width) */}
                <div
                  className={`flex-1 foundry-scroll-area overflow-y-auto px-3 pb-4 ${
                    renderWidth >= 560 ? "grid grid-cols-2 gap-3 content-start" : "flex flex-col gap-3"
                  }`}
                >
                  {filteredNotes.length === 0 ? (
                    <div className="col-span-full py-12 text-center text-[var(--su-text-muted)] text-xs">
                      No matching notes found. Click "New Note" to create one.
                    </div>
                  ) : (
                    filteredNotes.map((note) => (
                      <div
                        key={note.id}
                        className="group relative rounded-xl overflow-hidden cursor-pointer shadow-md transition-all hover:brightness-105 border border-black/15"
                        style={{ backgroundColor: note.color, color: "#1c1c1c" }}
                        onClick={() => setSelectedNoteId(note.id)}
                      >
                        {note.imageUrl && (
                          <div className="w-full h-28 bg-black/15 overflow-hidden">
                            <img
                              src={note.imageUrl}
                              alt={note.title || "Note screenshot"}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="p-3">
                          <div className="flex items-center justify-between text-[11px] font-semibold opacity-80 mb-1.5">
                            <span className="bg-black/10 px-2 py-0.5 rounded-md">{note.category}</span>
                            <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                              <button
                                className="p-1 rounded bg-black/20 hover:bg-black/30 text-white"
                                onClick={(e) => handleTearOutNote(note, e)}
                                title="Tear out note"
                              >
                                <ExternalLink size={12} />
                              </button>
                              <button
                                className="p-1 rounded bg-red-600/80 hover:bg-red-600 text-white"
                                onClick={(e) => handleDeleteNote(note.id, e)}
                                title="Delete note"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                          <h4 className="font-bold text-sm mb-1 line-clamp-1">{note.title}</h4>
                          <p className="text-xs opacity-90 line-clamp-2 leading-relaxed">{note.content}</p>

                          {note.keycaps && note.keycaps.length > 0 && (
                            <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                              {note.keycaps.map((kc, i) => (
                                <span key={i} className="text-[10px] font-bold bg-black/15 px-2 py-0.5 rounded">
                                  {kc}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

          </div>
        )}

        {/* Toast Notification */}
        {toastMessage && (
          <div className="foundry-glass-popover absolute bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-lg border text-xs text-[var(--su-text-primary)] flex items-center gap-2">
            <Check size={13} className="text-[var(--su-success)]" />
            <span>{toastMessage}</span>
          </div>
        )}
      </FloatingPanelFrame>

      {/* Torn-Out Single Sticky Notes */}
      {tornNotes.map((torn) => (
        <TornNoteCard
          key={torn.id}
          torn={torn}
          onClose={() => setTornNotes(tornNotes.filter((t) => t.id !== torn.id))}
          onUpdate={(patch) => {
            setTornNotes(
              tornNotes.map((t) => (t.id === torn.id ? { ...t, ...patch } : t))
            );
            if (torn.noteId) {
              handleUpdateNote(torn.noteId, patch);
            }
          }}
        />
      ))}
    </>
  );
}

interface TornNoteCardProps {
  key?: React.Key;
  torn: TornNoteState;
  onClose: () => void;
  onUpdate: (patch: Partial<TornNoteState>) => void;
}

function TornNoteCard({ torn, onClose, onUpdate }: TornNoteCardProps) {
  const [pos, setPos] = useState({ x: torn.x, y: torn.y });
  const [isDragging, setIsDragging] = useState(false);
  // Pointer-event drag (mouse, touch, pen) with capture, Esc/blur/pointercancel cancel and a
  // viewport clamp — same behaviour as FloatingPanelFrame.
  const handleMouseDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.currentTarget as HTMLElement;
    const sx = e.clientX, sy = e.clientY, start = { ...pos }, pid = e.pointerId;
    try { target.setPointerCapture(pid); } catch { /* ignore */ }
    setIsDragging(true);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      setPos({
        x: Math.max(0, Math.min(window.innerWidth - 80, start.x + ev.clientX - sx)),
        y: Math.max(0, Math.min(window.innerHeight - 40, start.y + ev.clientY - sy)),
      });
    };
    const finish = () => {
      try { target.releasePointerCapture(pid); } catch { /* ignore */ }
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", finish);
      target.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key, true);
      setIsDragging(false);
    };
    const cancel = () => { setPos(start); finish(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") cancel(); };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", finish);
    target.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key, true);
    e.preventDefault();
  };

  return (
    <>
      {isDragging && (
        <div
          className="fixed inset-0 bg-transparent cursor-grabbing select-none"
          style={{ zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMax + 1 }}
          onMouseUp={() => setIsDragging(false)}
          onPointerUp={() => setIsDragging(false)}
          onClick={() => setIsDragging(false)}
        />
      )}
      <div
        className="fixed w-[310px] min-h-[260px] rounded-xl shadow-2xl flex flex-col overflow-hidden border border-black/20"
        style={{
          left: `${pos.x}px`,
          top: `${pos.y}px`,
          backgroundColor: torn.color,
          color: "#1c1c1c",
          zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMax,
        }}
      >
      <div
        className="h-7 w-full cursor-grab active:cursor-grabbing flex items-center justify-between px-2.5 bg-black/10 shrink-0"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("button")) handleMouseDown(e); }}
      >
        <span className="text-[10px] font-bold opacity-60 uppercase tracking-wider">Torn Note</span>
        <div
          className="flex items-center gap-1"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="w-5 h-5 rounded hover:bg-black/20 flex items-center justify-center text-xs font-bold"
            onClick={onClose}
            title="Close note"
          >
            <X size={12} />
          </button>
        </div>
      </div>
      <div className="p-4 flex-1 flex flex-col gap-2">
        {torn.imageUrl && (
          <div className="w-full h-24 rounded-md overflow-hidden border border-black/10 bg-black/10">
            <img src={torn.imageUrl} alt={torn.title || "Note screenshot"} className="w-full h-full object-cover" />
          </div>
        )}
        <input
          type="text"
          className="w-full bg-transparent border-none font-bold text-sm outline-none placeholder:text-black/40"
          value={torn.title}
          onChange={(e) => onUpdate({ title: e.target.value })}
          placeholder="Note title..."
        />
        <textarea
          className="w-full flex-1 min-h-[140px] bg-black/10 border border-black/10 rounded-lg p-2.5 text-xs outline-none resize-none leading-relaxed"
          value={torn.content}
          onChange={(e) => onUpdate({ content: e.target.value })}
          placeholder="Note contents..."
        />
      </div>
    </div>
    </>
  );
}
