export type SpeechUnit = {
  id: string;
  text: string;
  pageId: string;
  columnId?: string | undefined;
  blockId?: string | undefined;
  kbFileId?: string | undefined;
  label?: string | undefined;
};

export type SpeechStatus = "idle" | "playing" | "paused";

export type ActiveSpeechRange = {
  unitId: string;
  blockId?: string | undefined;
  columnId?: string | undefined;
  kbFileId?: string | undefined;
  charIndex: number;
  charLength: number;
};

export type SpeechSnapshot = {
  supported: boolean;
  status: SpeechStatus;
  units: SpeechUnit[];
  currentIndex: number;
  activeRange: ActiveSpeechRange | null;
  voices: SpeechSynthesisVoice[];
  error: string | null;
};

export class SpeechSynthesisController {
  private units: SpeechUnit[] = [];
  private currentIndex = 0;
  private status: SpeechStatus = "idle";
  private activeRange: ActiveSpeechRange | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  private error: string | null = null;
  private voiceURI = "";
  private rate = 1;
  private volume = 1;
  private speakSeq = 0;
  private listeners = new Set<(snap: SpeechSnapshot) => void>();
  private onPositionChange?: ((unit: SpeechUnit, index: number) => void) | undefined;

  constructor(opts?: {
    voiceURI?: string;
    rate?: number;
    volume?: number;
    onPositionChange?: (unit: SpeechUnit, index: number) => void;
  }) {
    if (opts?.voiceURI !== undefined) this.voiceURI = opts.voiceURI;
    if (opts?.rate !== undefined) this.rate = opts.rate;
    if (opts?.volume !== undefined) this.volume = opts.volume;
    this.onPositionChange = opts?.onPositionChange;

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      this.refreshVoices();
      window.speechSynthesis.addEventListener("voiceschanged", this.handleVoicesChanged);
    }
  }

  private handleVoicesChanged = () => {
    this.refreshVoices();
    this.emit();
  };

  private refreshVoices() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      this.voices = [];
      return;
    }
    this.voices = window.speechSynthesis.getVoices();
  }

  public destroy() {
    this.stop();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.removeEventListener("voiceschanged", this.handleVoicesChanged);
    }
    this.listeners.clear();
  }

  public subscribe(fn: (snap: SpeechSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  public getSnapshot(): SpeechSnapshot {
    const supported = typeof window !== "undefined" && "speechSynthesis" in window;
    return {
      supported,
      status: this.status,
      units: this.units,
      currentIndex: this.currentIndex,
      activeRange: this.activeRange,
      voices: this.voices,
      error: this.error,
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  public setPreferences(opts: { voiceURI?: string; rate?: number; volume?: number }) {
    if (opts.voiceURI !== undefined) this.voiceURI = opts.voiceURI;
    if (opts.rate !== undefined) this.rate = opts.rate;
    if (opts.volume !== undefined) this.volume = opts.volume;
  }

  public startQueue(units: SpeechUnit[], startIndex = 0) {
    const clean = units.filter((u) => u.text.trim().length > 0);
    if (clean.length === 0) {
      this.error = "No readable text found.";
      this.emit();
      return;
    }
    this.units = clean;
    this.currentIndex = Math.max(0, Math.min(clean.length - 1, startIndex));
    this.error = null;
    this.speakCurrent();
  }

  public pause() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (this.status === "playing") {
      window.speechSynthesis.pause();
      this.status = "paused";
      this.emit();
    }
  }

  public resume() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (this.status === "paused") {
      window.speechSynthesis.resume();
      this.status = "playing";
      this.emit();
    } else if (this.status === "idle" && this.units.length > 0) {
      this.speakCurrent();
    }
  }

  public stop() {
    this.speakSeq++;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    this.status = "idle";
    this.activeRange = null;
    this.emit();
  }

  public prevParagraph() {
    if (this.units.length === 0) return;
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    this.speakCurrent();
  }

  public nextParagraph() {
    if (this.units.length === 0) return;
    if (this.currentIndex >= this.units.length - 1) {
      this.stop();
      return;
    }
    this.currentIndex++;
    this.speakCurrent();
  }

  private speakCurrent() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      this.error = "Browser speech synthesis is unavailable.";
      this.status = "idle";
      this.activeRange = null;
      this.emit();
      return;
    }

    const unit = this.units[this.currentIndex];
    if (!unit) {
      this.stop();
      return;
    }

    const seq = ++this.speakSeq;
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(unit.text);
    utterance.rate = this.rate;
    utterance.volume = this.volume;
    if (this.voiceURI) {
      const matched = this.voices.find((v) => v.voiceURI === this.voiceURI);
      if (matched) utterance.voice = matched;
    }

    this.status = "playing";
    this.activeRange = {
      unitId: unit.id,
      blockId: unit.blockId,
      columnId: unit.columnId,
      kbFileId: unit.kbFileId,
      charIndex: 0,
      charLength: Math.min(unit.text.length, 24),
    };
    this.onPositionChange?.(unit, this.currentIndex);
    this.emit();

    utterance.onboundary = (event) => {
      if (seq !== this.speakSeq) return;
      const idx = Math.max(0, event.charIndex ?? 0);
      let len = event.charLength ?? 0;
      if (!len) {
        const rest = unit.text.slice(idx);
        const match = /^\S+/.exec(rest);
        len = match ? match[0].length : 1;
      }
      this.activeRange = {
        unitId: unit.id,
        blockId: unit.blockId,
        columnId: unit.columnId,
        kbFileId: unit.kbFileId,
        charIndex: idx,
        charLength: Math.max(1, len),
      };
      this.emit();
    };

    utterance.onend = () => {
      if (seq !== this.speakSeq) return;
      if (this.currentIndex < this.units.length - 1) {
        this.currentIndex++;
        this.speakCurrent();
      } else {
        this.status = "idle";
        this.activeRange = null;
        this.emit();
      }
    };

    utterance.onerror = (ev) => {
      if (seq !== this.speakSeq) return;
      if (ev.error === "canceled" || ev.error === "interrupted") return;
      this.error = `Speech playback error (${ev.error})`;
      this.status = "idle";
      this.activeRange = null;
      this.emit();
    };

    window.speechSynthesis.speak(utterance);
  }
}
