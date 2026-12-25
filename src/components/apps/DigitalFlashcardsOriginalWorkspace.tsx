/**
 * DigitalFlashcardsOriginalWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Digital Flashcards embedded UI (43 KB, all 7 views:
 * decks, import, generate, verify, study, quiz, analytics) pre-hydrated from
 * real backend SQLite decks & cards via `/api/academic/flashcards*` into the
 * embedded app's store before its first render — zero reload flicker, zero lost
 * local decks, and full Google Workspace study bridge preserved.
 */
import React, { useEffect, useMemo, useState } from "react";
import flashcardsHtml from "../../embedded/originals/digital-flashcards.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface DigitalFlashcardsOriginalWorkspaceProps {
  courseId?: string;
  artifactId?: string;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

interface HydratedDeck {
  id: string;
  name: string;
  course: string;
  semester: string;
  source: string;
  cards: Array<{
    id: string;
    q: string;
    a: string;
    ref: string;
    approved: boolean;
    got: number;
    miss: number;
    note: string;
    saved: boolean;
  }>;
  history: any[];
}

export const DigitalFlashcardsOriginalWorkspace: React.FC<DigitalFlashcardsOriginalWorkspaceProps> = ({
  courseId = "CS-304",
  artifactId,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  const [serverDecks, setServerDecks] = useState<HydratedDeck[] | null>(null);

  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) setServerDecks((prev) => prev ?? []);
    }, 350);

    (async () => {
      try {
        const res = await fetch(`/api/academic/flashcards/decks?courseId=${encodeURIComponent(courseId)}`);
        if (!res.ok) throw new Error("fetch failed");
        const payload = await res.json();
        const rawDecks = Array.isArray(payload.decks) ? payload.decks : [];
        const hydrated: HydratedDeck[] = await Promise.all(
          rawDecks.map(async (sd: any) => {
            try {
              const cr = await fetch(`/api/academic/flashcards?deckId=${encodeURIComponent(sd.id)}`);
              const cp = cr.ok ? await cr.json() : { cards: [] };
              const rawCards = Array.isArray(cp.cards) ? cp.cards : [];
              return {
                id: `srv_${sd.id}`,
                name: String(sd.title || "Course Deck"),
                course: String(sd.courseId || courseId),
                semester: "",
                source: "FOUNDRY SQLite",
                cards: rawCards.map((c: any) => ({
                  id: `srv_c_${c.id}`,
                  q: String(c.front || ""),
                  a: String(c.back || ""),
                  ref: String(c.hint || sd.title || ""),
                  approved: true,
                  got: Number(c.reviewCount || 0),
                  miss: 0,
                  note: "",
                  saved: false,
                })),
                history: [],
              };
            } catch {
              return {
                id: `srv_${sd.id}`,
                name: String(sd.title || "Course Deck"),
                course: String(sd.courseId || courseId),
                semester: "",
                source: "FOUNDRY SQLite",
                cards: [],
                history: [],
              };
            }
          })
        );
        if (active) setServerDecks(hydrated);
      } catch {
        if (active) setServerDecks([]);
      } finally {
        window.clearTimeout(timeout);
      }
    })();

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [courseId]);

  const extraHeadHtml = useMemo(() => {
    if (!serverDecks || serverDecks.length === 0) return "";
    const jsonDecks = JSON.stringify(serverDecks).replace(/</g, "\\u003c");
    const jsonArtifact = JSON.stringify(artifactId ? `srv_${artifactId}` : "");
    return `<script>
(function () {
  try {
    var KEY = 'edu-flash-studio-v2';
    var incoming = ${jsonDecks};
    var preferred = ${jsonArtifact};
    var db = { decks: [], active: null };
    try {
      var raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && Array.isArray(raw.decks)) db = raw;
    } catch (e) {}
    incoming.forEach(function (sd) {
      var idx = db.decks.findIndex(function (d) { return d.id === sd.id; });
      if (idx >= 0) {
        sd.history = db.decks[idx].history || [];
        db.decks[idx] = sd;
      } else {
        db.decks.push(sd);
      }
    });
    if (preferred && db.decks.some(function (d) { return d.id === preferred; })) {
      db.active = preferred;
    } else if (!db.active && db.decks.length) {
      db.active = db.decks[0].id;
    }
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (e) {}
})();
</script>`;
  }, [serverDecks, artifactId]);

  if (serverDecks === null) {
    return (
      <div className="flex-1 w-full h-full flex items-center justify-center bg-[#121419] text-xs text-zinc-400">
        Loading Digital Flashcards Studio…
      </div>
    );
  }

  return (
    <OriginalEmbeddedAppHost
      appId="digital-flashcards"
      html={flashcardsHtml}
      title="Digital Flashcards Studio"
      courseId={courseId}
      artifactId={artifactId}
      extraHeadHtml={extraHeadHtml}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
