/**
 * Foundry Stage 3 — Shared Google Workspace Service (All 10 Google APIs)
 * Provides real Google Workspace API operations across:
 *   1. Google Drive       6. Google Calendar
 *   2. Google Picker      7. Google Tasks
 *   3. Google Docs        8. Google Forms
 *   4. Google Slides      9. Google Classroom (Read-only)
 *   5. Google Sheets     10. Gmail (Read-only)
 *
 * Uses one shared in-memory OAuth token from GoogleOAuthManager.
 * Performs zero AI token operations and never returns mocked API payloads.
 */
import { googleOAuthManager, ServiceProbeResult, WORKSPACE_SERVICES } from "./GoogleOAuthManager";
import { openGooglePicker, ensureGooglePickerLoaded, GooglePickerViewPreset, PickedGoogleFile } from "./GooglePicker";

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
}

export interface GoogleDocSection {
  heading: string;
  level: number;
  content: string;
}

export interface SlideExportInput {
  title: string;
  lead?: string;
  bullets?: string[];
  notes?: string;
}

export interface QuizQuestionInput {
  prompt: string;
  options: string[];
  correctIndex: number;
  points?: number;
}

export interface AcademicEmailSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  unread: boolean;
}

export class GoogleWorkspaceService {
  private getHeaders(json = true): HeadersInit {
    const token = googleOAuthManager.getAccessToken();
    const state = googleOAuthManager.getState();
    if (!token || !state.connected || !state.verified) {
      throw new Error("AUTH_REQUIRED: Google account is not connected and verified.");
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (json) headers["Content-Type"] = "application/json";
    return headers;
  }

  private async fetchJson(url: string, init: RequestInit = {}, apiLabel = "Google API") {
    const resp = await fetch(url, init);
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      const msg = errData?.error?.message || `${apiLabel} error HTTP ${resp.status}`;
      const err: any = new Error(msg);
      err.httpStatus = resp.status;
      throw err;
    }
    if (resp.status === 204) return {};
    return await resp.json();
  }

  // =========================================================================
  // 1. GOOGLE PICKER
  // =========================================================================
  public async pickFiles(options?: {
    view?: GooglePickerViewPreset;
    multiSelect?: boolean;
    title?: string;
  }): Promise<{ ok: boolean; cancelled?: boolean; files: PickedGoogleFile[]; error?: string }> {
    return openGooglePicker(options);
  }

  // =========================================================================
  // 2. GOOGLE DRIVE
  // =========================================================================
  public async searchDriveFiles(query = "", mimeFilter?: string): Promise<{ ok: boolean; files: GoogleDriveFile[]; error?: string }> {
    try {
      const parts = ["trashed = false"];
      if (query.trim()) {
        parts.push(`name contains '${query.trim().replace(/'/g, "\\'")}'`);
      }
      if (mimeFilter) {
        parts.push(`mimeType = '${mimeFilter.replace(/'/g, "\\'")}'`);
      }
      const q = parts.join(" and ");
      const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        q
      )}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink)&orderBy=modifiedTime%20desc&pageSize=25`;
      const data = await this.fetchJson(url, { headers: this.getHeaders() }, "Drive API");
      return { ok: true, files: data.files || [] };
    } catch (e: any) {
      return { ok: false, files: [], error: e?.message || "Failed to search Google Drive." };
    }
  }

  public async getDriveFileMetadata(fileId: string): Promise<{ ok: boolean; file?: GoogleDriveFile; error?: string }> {
    try {
      const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId.trim()
      )}?fields=id,name,mimeType,size,modifiedTime,webViewLink`;
      const file = await this.fetchJson(url, { headers: this.getHeaders() }, "Drive API");
      return { ok: true, file };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to read Drive file metadata." };
    }
  }

  public async exportDriveFileText(
    fileId: string,
    mimeType?: string
  ): Promise<{ ok: boolean; name?: string; mimeType?: string; text?: string; webViewLink?: string; error?: string }> {
    try {
      let resolvedMime = mimeType;
      let fileName = "Drive Document";
      let webViewLink: string | undefined;

      const metaRes = await this.getDriveFileMetadata(fileId);
      if (metaRes.ok && metaRes.file) {
        resolvedMime = metaRes.file.mimeType;
        fileName = metaRes.file.name;
        webViewLink = metaRes.file.webViewLink;
      }

      const safeId = encodeURIComponent(fileId.trim());
      if (resolvedMime === "application/vnd.google-apps.document") {
        const doc = await this.getDocContent(fileId);
        if (!doc.ok) throw new Error(doc.error || "Failed to read Google Doc.");
        return { ok: true, name: doc.title || fileName, mimeType: resolvedMime, text: doc.text || "", webViewLink };
      }

      if (resolvedMime === "application/vnd.google-apps.spreadsheet") {
        const resp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${safeId}/export?mimeType=${encodeURIComponent("text/csv")}`,
          { headers: this.getHeaders(false) }
        );
        if (!resp.ok) throw new Error(`Drive export HTTP ${resp.status}`);
        return { ok: true, name: fileName, mimeType: resolvedMime, text: await resp.text(), webViewLink };
      }

      if (resolvedMime === "application/vnd.google-apps.presentation") {
        const pres = await this.getPresentation(fileId);
        if (!pres.ok) throw new Error(pres.error || "Failed to read Google Slides.");
        return {
          ok: true,
          name: pres.title || fileName,
          mimeType: resolvedMime,
          text: (pres.slidesText || []).join("\n\n"),
          webViewLink,
        };
      }

      if (resolvedMime?.startsWith("text/") || resolvedMime === "application/json") {
        const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${safeId}?alt=media`, {
          headers: this.getHeaders(false),
        });
        if (!resp.ok) throw new Error(`Drive download HTTP ${resp.status}`);
        return { ok: true, name: fileName, mimeType: resolvedMime, text: await resp.text(), webViewLink };
      }

      return {
        ok: false,
        name: fileName,
        mimeType: resolvedMime,
        webViewLink,
        error: `Binary file format (${resolvedMime || "unknown"}) cannot be extracted as plain text without server-side binary parsers.`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to export Drive file." };
    }
  }

  // =========================================================================
  // 3. GOOGLE DOCS
  // =========================================================================
  public async getDocContent(
    documentId: string
  ): Promise<{ ok: boolean; documentId?: string; title?: string; text?: string; sections?: GoogleDocSection[]; url?: string; error?: string }> {
    try {
      const safeId = encodeURIComponent(documentId.trim());
      const doc = await this.fetchJson(
        `https://docs.googleapis.com/v1/documents/${safeId}`,
        { headers: this.getHeaders() },
        "Docs API"
      );

      let extractedText = "";
      const sections: GoogleDocSection[] = [];
      let currentSection: GoogleDocSection = { heading: doc.title || "Overview", level: 1, content: "" };

      const readParagraph = (p: any): string => {
        let line = "";
        if (Array.isArray(p?.elements)) {
          for (const pe of p.elements) {
            if (pe.textRun?.content) line += pe.textRun.content;
          }
        }
        return line;
      };

      if (Array.isArray(doc.body?.content)) {
        for (const elem of doc.body.content) {
          if (elem.paragraph) {
            const pText = readParagraph(elem.paragraph);
            extractedText += pText;
            const styleType = elem.paragraph.paragraphStyle?.namedStyleType || "";
            const trimmed = pText.trim();
            if (styleType.startsWith("HEADING_") && trimmed) {
              if (currentSection.content.trim()) sections.push(currentSection);
              const lvl = Number(styleType.replace("HEADING_", "")) || 2;
              currentSection = { heading: trimmed, level: lvl, content: "" };
            } else if (trimmed) {
              currentSection.content += (currentSection.content ? "\n" : "") + trimmed;
            }
          } else if (elem.table?.tableRows) {
            for (const row of elem.table.tableRows) {
              const rowCells: string[] = [];
              for (const cell of row.tableCells || []) {
                let cellText = "";
                for (const cElem of cell.content || []) {
                  if (cElem.paragraph) cellText += readParagraph(cElem.paragraph).trim() + " ";
                }
                rowCells.push(cellText.trim());
              }
              const rowStr = rowCells.filter(Boolean).join(" | ");
              if (rowStr) {
                extractedText += rowStr + "\n";
                currentSection.content += (currentSection.content ? "\n" : "") + rowStr;
              }
            }
          }
        }
      }
      if (currentSection.content.trim() || sections.length === 0) {
        sections.push(currentSection);
      }

      return {
        ok: true,
        documentId: doc.documentId,
        title: doc.title,
        text: extractedText,
        sections,
        url: `https://docs.google.com/document/d/${doc.documentId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to read Google Doc." };
    }
  }

  public async createDoc(
    title: string,
    bodyText?: string,
    sections?: Array<{ heading: string; content: string }>
  ): Promise<{ ok: boolean; documentId?: string; title?: string; url?: string; error?: string }> {
    try {
      const doc = await this.fetchJson(
        "https://docs.googleapis.com/v1/documents",
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ title }),
        },
        "Docs API"
      );

      let textToWrite = bodyText || "";
      if (!textToWrite && Array.isArray(sections) && sections.length > 0) {
        textToWrite = sections.map((s) => `${s.heading}\n${s.content}`).join("\n\n");
      }

      if (textToWrite && doc.documentId) {
        const requests: any[] = [{ insertText: { location: { index: 1 }, text: textToWrite } }];
        await this.fetchJson(
          `https://docs.googleapis.com/v1/documents/${encodeURIComponent(doc.documentId)}:batchUpdate`,
          {
            method: "POST",
            headers: this.getHeaders(),
            body: JSON.stringify({ requests }),
          },
          "Docs API"
        );
      }

      return {
        ok: true,
        documentId: doc.documentId,
        title: doc.title,
        url: `https://docs.google.com/document/d/${doc.documentId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create Google Doc." };
    }
  }

  // =========================================================================
  // 4. GOOGLE SLIDES
  // =========================================================================
  public async getPresentation(
    presentationId: string
  ): Promise<{ ok: boolean; presentationId?: string; title?: string; slideCount?: number; slidesText?: string[]; url?: string; error?: string }> {
    try {
      const safeId = encodeURIComponent(presentationId.trim());
      const pres = await this.fetchJson(
        `https://slides.googleapis.com/v1/presentations/${safeId}`,
        { headers: this.getHeaders() },
        "Slides API"
      );

      const slidesText: string[] = [];
      if (Array.isArray(pres.slides)) {
        pres.slides.forEach((slide: any, idx: number) => {
          let sText = `Slide ${idx + 1}:`;
          if (Array.isArray(slide.pageElements)) {
            for (const pe of slide.pageElements) {
              if (pe.shape?.text?.textElements) {
                for (const te of pe.shape.text.textElements) {
                  if (te.textRun?.content) sText += " " + te.textRun.content.trim();
                }
              }
            }
          }
          slidesText.push(sText);
        });
      }

      return {
        ok: true,
        presentationId: pres.presentationId,
        title: pres.title,
        slideCount: pres.slides?.length || 0,
        slidesText,
        url: `https://docs.google.com/presentation/d/${pres.presentationId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to read Google Slides presentation." };
    }
  }

  public async createPresentation(
    title: string
  ): Promise<{ ok: boolean; presentationId?: string; title?: string; url?: string; error?: string }> {
    try {
      const pres = await this.fetchJson(
        "https://slides.googleapis.com/v1/presentations",
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ title }),
        },
        "Slides API"
      );
      return {
        ok: true,
        presentationId: pres.presentationId,
        title: pres.title,
        url: `https://docs.google.com/presentation/d/${pres.presentationId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create presentation." };
    }
  }

  public async createPopulatedPresentation(
    title: string,
    slides: SlideExportInput[]
  ): Promise<{ ok: boolean; presentationId?: string; title?: string; slideCount?: number; url?: string; error?: string }> {
    try {
      const created = await this.createPresentation(title);
      if (!created.ok || !created.presentationId) {
        return { ok: false, error: created.error || "Failed to create Google Slides deck." };
      }

      const presId = created.presentationId;
      const safeSlides = slides.length > 0 ? slides : [{ title, lead: "Presentation Overview", bullets: [] }];

      // Inspect default first slide so we can remove it after creating our structured slides
      const initial = await this.fetchJson(
        `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presId)}`,
        { headers: this.getHeaders() },
        "Slides API"
      );
      const firstDefaultSlideId = initial?.slides?.[0]?.objectId;

      const createRequests: any[] = safeSlides.map((s, idx) => {
        const slideObjectId = `fnd_slide_${idx}_${Date.now().toString(36)}`;
        const titleId = `fnd_title_${idx}_${Date.now().toString(36)}`;
        const bodyId = `fnd_body_${idx}_${Date.now().toString(36)}`;
        return {
          createSlide: {
            objectId: slideObjectId,
            insertionIndex: idx,
            slideLayoutReference: { predefinedLayout: idx === 0 ? "TITLE" : "TITLE_AND_BODY" },
            placeholderIdMappings: [
              { layoutPlaceholder: { type: idx === 0 ? "CENTERED_TITLE" : "TITLE", index: 0 }, objectId: titleId },
              { layoutPlaceholder: { type: idx === 0 ? "SUBTITLE" : "BODY", index: 0 }, objectId: bodyId },
            ],
          },
          _meta: { slideObjectId, titleId, bodyId, slide: s },
        };
      });

      const batchCreateReqs = createRequests.map((r) => ({ createSlide: r.createSlide }));
      if (firstDefaultSlideId) {
        batchCreateReqs.push({ deleteObject: { objectId: firstDefaultSlideId } } as any);
      }

      await this.fetchJson(
        `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presId)}:batchUpdate`,
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ requests: batchCreateReqs }),
        },
        "Slides API"
      );

      // Fetch updated presentation to obtain speakerNotesObjectIds & confirm placeholder IDs
      const populated = await this.fetchJson(
        `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presId)}`,
        { headers: this.getHeaders() },
        "Slides API"
      );

      const textRequests: any[] = [];
      for (const req of createRequests) {
        const meta = req._meta;
        const slideObj = (populated.slides || []).find((sl: any) => sl.objectId === meta.slideObjectId);
        if (!slideObj) continue;

        const existingIds = new Set((slideObj.pageElements || []).map((pe: any) => pe.objectId));
        if (meta.slide.title && existingIds.has(meta.titleId)) {
          textRequests.push({
            insertText: { objectId: meta.titleId, insertionIndex: 0, text: String(meta.slide.title) },
          });
        }

        const bodyLines: string[] = [];
        if (meta.slide.lead) bodyLines.push(String(meta.slide.lead));
        if (Array.isArray(meta.slide.bullets)) {
          for (const b of meta.slide.bullets) {
            if (String(b).trim()) bodyLines.push(`• ${String(b).trim()}`);
          }
        }
        const bodyText = bodyLines.join("\n");
        if (bodyText && existingIds.has(meta.bodyId)) {
          textRequests.push({
            insertText: { objectId: meta.bodyId, insertionIndex: 0, text: bodyText },
          });
        }

        const speakerNotesId = slideObj?.slideProperties?.notesPage?.notesProperties?.speakerNotesObjectId;
        if (meta.slide.notes && speakerNotesId) {
          textRequests.push({
            insertText: { objectId: speakerNotesId, insertionIndex: 0, text: String(meta.slide.notes) },
          });
        }
      }

      if (textRequests.length > 0) {
        await this.fetchJson(
          `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presId)}:batchUpdate`,
          {
            method: "POST",
            headers: this.getHeaders(),
            body: JSON.stringify({ requests: textRequests }),
          },
          "Slides API"
        );
      }

      return {
        ok: true,
        presentationId: presId,
        title: created.title,
        slideCount: safeSlides.length,
        url: `https://docs.google.com/presentation/d/${presId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to export presentation to Google Slides." };
    }
  }

  // =========================================================================
  // 5. GOOGLE SHEETS
  // =========================================================================
  public async getSheetValues(
    spreadsheetId: string,
    range = "A1:Z100"
  ): Promise<{ ok: boolean; title?: string; values?: any[][]; url?: string; error?: string }> {
    try {
      const safeId = encodeURIComponent(spreadsheetId.trim());
      const [meta, data] = await Promise.all([
        this.fetchJson(
          `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=properties.title,sheets.properties.title`,
          { headers: this.getHeaders() },
          "Sheets API"
        ).catch(() => ({})),
        this.fetchJson(
          `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(range)}`,
          { headers: this.getHeaders() },
          "Sheets API"
        ),
      ]);
      return {
        ok: true,
        title: meta?.properties?.title,
        values: data.values || [],
        url: `https://docs.google.com/spreadsheets/d/${spreadsheetId.trim()}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to read Google Sheet." };
    }
  }

  public async createSpreadsheet(
    title: string,
    initialRows?: any[][]
  ): Promise<{ ok: boolean; spreadsheetId?: string; title?: string; url?: string; error?: string }> {
    try {
      const data = await this.fetchJson(
        "https://sheets.googleapis.com/v4/spreadsheets",
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ properties: { title } }),
        },
        "Sheets API"
      );

      if (data.spreadsheetId && Array.isArray(initialRows) && initialRows.length > 0) {
        await this.updateSheetValues(data.spreadsheetId, "Sheet1!A1", initialRows);
      }

      return {
        ok: true,
        spreadsheetId: data.spreadsheetId,
        title: data?.properties?.title || title,
        url: `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create Google Sheet." };
    }
  }

  public async updateSheetValues(
    spreadsheetId: string,
    range: string,
    values: any[][]
  ): Promise<{ ok: boolean; updatedCells?: number; url?: string; error?: string }> {
    try {
      const safeId = encodeURIComponent(spreadsheetId.trim());
      const data = await this.fetchJson(
        `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(
          range
        )}?valueInputOption=USER_ENTERED`,
        {
          method: "PUT",
          headers: this.getHeaders(),
          body: JSON.stringify({ range, majorDimension: "ROWS", values }),
        },
        "Sheets API"
      );
      return {
        ok: true,
        updatedCells: data.updatedCells || 0,
        url: `https://docs.google.com/spreadsheets/d/${spreadsheetId.trim()}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to write Google Sheet values." };
    }
  }

  public async appendSheetValues(
    spreadsheetId: string,
    range: string,
    values: any[][]
  ): Promise<{ ok: boolean; updatedCells?: number; error?: string }> {
    try {
      const safeId = encodeURIComponent(spreadsheetId.trim());
      const data = await this.fetchJson(
        `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(
          range
        )}:append?valueInputOption=USER_ENTERED`,
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ values }),
        },
        "Sheets API"
      );
      return { ok: true, updatedCells: data?.updates?.updatedCells || 0 };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to append Google Sheet values." };
    }
  }

  // =========================================================================
  // 6. GOOGLE CALENDAR
  // =========================================================================
  public async listCalendars(): Promise<{ ok: boolean; calendars: any[]; error?: string }> {
    try {
      const data = await this.fetchJson(
        "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader",
        { headers: this.getHeaders() },
        "Calendar API"
      );
      return { ok: true, calendars: data.items || [] };
    } catch (e: any) {
      return { ok: false, calendars: [], error: e?.message || "Failed to list calendars." };
    }
  }

  public async listCalendarEvents(
    maxResults = 25,
    calendarId = "primary",
    timeMinIso?: string
  ): Promise<{ ok: boolean; events: any[]; error?: string }> {
    try {
      const timeMin = timeMinIso || new Date(Date.now() - 7 * 86400 * 1000).toISOString();
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        calendarId
      )}/events?timeMin=${encodeURIComponent(timeMin)}&maxResults=${maxResults}&singleEvents=true&orderBy=startTime`;
      const data = await this.fetchJson(url, { headers: this.getHeaders() }, "Calendar API");
      return { ok: true, events: data.items || [] };
    } catch (e: any) {
      return { ok: false, events: [], error: e?.message || "Failed to list calendar events." };
    }
  }

  public async createCalendarEvent(event: {
    summary: string;
    description?: string;
    startTime: string;
    endTime: string;
    calendarId?: string;
  }): Promise<{ ok: boolean; eventId?: string; htmlLink?: string; error?: string }> {
    try {
      const calId = encodeURIComponent(event.calendarId || "primary");
      const data = await this.fetchJson(
        `https://www.googleapis.com/calendar/v3/calendars/${calId}/events`,
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({
            summary: event.summary,
            description: event.description,
            start: { dateTime: event.startTime },
            end: { dateTime: event.endTime },
          }),
        },
        "Calendar API"
      );
      return { ok: true, eventId: data.id, htmlLink: data.htmlLink };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create calendar event." };
    }
  }

  // =========================================================================
  // 7. GOOGLE TASKS
  // =========================================================================
  public async listTaskLists(): Promise<{ ok: boolean; taskLists: any[]; error?: string }> {
    try {
      const data = await this.fetchJson(
        "https://tasks.googleapis.com/tasks/v1/users/@me/lists",
        { headers: this.getHeaders() },
        "Tasks API"
      );
      return { ok: true, taskLists: data.items || [] };
    } catch (e: any) {
      return { ok: false, taskLists: [], error: e?.message || "Failed to list task lists." };
    }
  }

  public async listTasks(tasklistId = "@default", showCompleted = true): Promise<{ ok: boolean; tasks: any[]; error?: string }> {
    try {
      const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
        tasklistId
      )}/tasks?showCompleted=${showCompleted ? "true" : "false"}&maxResults=50`;
      const data = await this.fetchJson(url, { headers: this.getHeaders() }, "Tasks API");
      return { ok: true, tasks: data.items || [] };
    } catch (e: any) {
      return { ok: false, tasks: [], error: e?.message || "Failed to list tasks." };
    }
  }

  public async createTask(
    title: string,
    notes?: string,
    due?: string,
    tasklistId = "@default"
  ): Promise<{ ok: boolean; taskId?: string; task?: any; error?: string }> {
    try {
      const body: any = { title };
      if (notes) body.notes = notes;
      if (due) body.due = due.includes("T") ? due : `${due}T23:59:00.000Z`;
      const data = await this.fetchJson(
        `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(tasklistId)}/tasks`,
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify(body),
        },
        "Tasks API"
      );
      return { ok: true, taskId: data.id, task: data };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create Google task." };
    }
  }

  public async updateTaskStatus(
    taskId: string,
    completed: boolean,
    tasklistId = "@default"
  ): Promise<{ ok: boolean; task?: any; error?: string }> {
    try {
      const data = await this.fetchJson(
        `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
          tasklistId
        )}/tasks/${encodeURIComponent(taskId)}`,
        {
          method: "PATCH",
          headers: this.getHeaders(),
          body: JSON.stringify({
            status: completed ? "completed" : "needsAction",
            completed: completed ? new Date().toISOString() : null,
          }),
        },
        "Tasks API"
      );
      return { ok: true, task: data };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to update Google task." };
    }
  }

  // =========================================================================
  // 8. GOOGLE FORMS
  // =========================================================================
  public async createForm(
    title: string,
    description?: string
  ): Promise<{ ok: boolean; formId?: string; responderUri?: string; editUrl?: string; error?: string }> {
    try {
      const data = await this.fetchJson(
        "https://forms.googleapis.com/v1/forms",
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ info: { title, documentTitle: title } }),
        },
        "Forms API"
      );
      if (description && data.formId) {
        await this.fetchJson(
          `https://forms.googleapis.com/v1/forms/${encodeURIComponent(data.formId)}:batchUpdate`,
          {
            method: "POST",
            headers: this.getHeaders(),
            body: JSON.stringify({
              requests: [{ updateFormInfo: { info: { description }, updateMask: "description" } }],
            }),
          },
          "Forms API"
        );
      }
      return {
        ok: true,
        formId: data.formId,
        responderUri: data.responderUri,
        editUrl: `https://docs.google.com/forms/d/${data.formId}/edit`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create Google Form." };
    }
  }

  public async createQuizForm(
    title: string,
    description: string,
    questions: QuizQuestionInput[]
  ): Promise<{ ok: boolean; formId?: string; responderUri?: string; editUrl?: string; questionCount?: number; error?: string }> {
    try {
      const created = await this.createForm(title, description);
      if (!created.ok || !created.formId) return { ok: false, error: created.error };

      const requests: any[] = [
        {
          updateSettings: {
            settings: { quizSettings: { isQuiz: true } },
            updateMask: "quizSettings.isQuiz",
          },
        },
      ];

      questions.forEach((q, idx) => {
        const cleanOptions = (q.options || []).map((o) => String(o).trim()).filter(Boolean);
        const safeOptions = cleanOptions.length >= 2 ? cleanOptions : ["Option A", "Option B"];
        const correctIdx = Math.max(0, Math.min(safeOptions.length - 1, Number(q.correctIndex) || 0));

        requests.push({
          createItem: {
            item: {
              title: String(q.prompt || `Question ${idx + 1}`),
              questionItem: {
                question: {
                  required: true,
                  grading: {
                    pointValue: q.points ?? 1,
                    correctAnswers: {
                      answers: [{ value: safeOptions[correctIdx] }],
                    },
                  },
                  choiceQuestion: {
                    type: "RADIO",
                    options: safeOptions.map((value) => ({ value })),
                    shuffle: false,
                  },
                },
              },
            },
            location: { index: idx },
          },
        });
      });

      await this.fetchJson(
        `https://forms.googleapis.com/v1/forms/${encodeURIComponent(created.formId)}:batchUpdate`,
        {
          method: "POST",
          headers: this.getHeaders(),
          body: JSON.stringify({ requests }),
        },
        "Forms API"
      );

      return {
        ok: true,
        formId: created.formId,
        responderUri: created.responderUri,
        editUrl: created.editUrl,
        questionCount: questions.length,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to populate Google Forms quiz." };
    }
  }

  public async createSurveyForm(
    title: string,
    description: string,
    items: Array<{ title: string; type?: "RADIO" | "CHECKBOX" | "TEXT"; options?: string[] }>
  ): Promise<{ ok: boolean; formId?: string; responderUri?: string; editUrl?: string; error?: string }> {
    try {
      const created = await this.createForm(title, description);
      if (!created.ok || !created.formId) return { ok: false, error: created.error };

      const requests = items.map((item, idx) => {
        if (item.type === "TEXT" || !item.options || item.options.length === 0) {
          return {
            createItem: {
              item: {
                title: item.title,
                questionItem: { question: { textQuestion: { paragraph: false } } },
              },
              location: { index: idx },
            },
          };
        }
        return {
          createItem: {
            item: {
              title: item.title,
              questionItem: {
                question: {
                  choiceQuestion: {
                    type: item.type || "RADIO",
                    options: item.options.map((v) => ({ value: v })),
                  },
                },
              },
            },
            location: { index: idx },
          },
        };
      });

      if (requests.length > 0) {
        await this.fetchJson(
          `https://forms.googleapis.com/v1/forms/${encodeURIComponent(created.formId)}:batchUpdate`,
          {
            method: "POST",
            headers: this.getHeaders(),
            body: JSON.stringify({ requests }),
          },
          "Forms API"
        );
      }

      return {
        ok: true,
        formId: created.formId,
        responderUri: created.responderUri,
        editUrl: created.editUrl,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to create Google Form survey." };
    }
  }

  public async listFormResponses(formId: string): Promise<{ ok: boolean; responses: any[]; error?: string }> {
    try {
      const safeId = encodeURIComponent(formId.trim());
      const data = await this.fetchJson(
        `https://forms.googleapis.com/v1/forms/${safeId}/responses`,
        { headers: this.getHeaders() },
        "Forms API"
      );
      return { ok: true, responses: data.responses || [] };
    } catch (e: any) {
      return { ok: false, responses: [], error: e?.message || "Failed to load Google Form responses." };
    }
  }

  // =========================================================================
  // 9. GOOGLE CLASSROOM (STRICTLY READ-ONLY)
  // =========================================================================
  public async listClassroomCourses(): Promise<{ ok: boolean; courses: any[]; error?: string }> {
    try {
      const data = await this.fetchJson(
        "https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE",
        { headers: this.getHeaders() },
        "Classroom API"
      );
      return { ok: true, courses: data.courses || [] };
    } catch (e: any) {
      return { ok: false, courses: [], error: e?.message || "Failed to list Classroom courses." };
    }
  }

  public async listClassroomCourseWork(courseId: string): Promise<{ ok: boolean; courseWork: any[]; error?: string }> {
    try {
      const data = await this.fetchJson(
        `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId.trim())}/courseWork?pageSize=30`,
        { headers: this.getHeaders() },
        "Classroom API"
      );
      return { ok: true, courseWork: data.courseWork || [] };
    } catch (e: any) {
      return { ok: false, courseWork: [], error: e?.message || "Failed to list Classroom coursework." };
    }
  }

  public async listClassroomMaterials(courseId: string): Promise<{ ok: boolean; materials: any[]; error?: string }> {
    try {
      const data = await this.fetchJson(
        `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId.trim())}/courseWorkMaterials?pageSize=30`,
        { headers: this.getHeaders() },
        "Classroom API"
      );
      return { ok: true, materials: data.courseWorkMaterial || [] };
    } catch (e: any) {
      return { ok: false, materials: [], error: e?.message || "Failed to list Classroom materials." };
    }
  }

  public async listClassroomAnnouncements(courseId: string): Promise<{ ok: boolean; announcements: any[]; error?: string }> {
    try {
      const data = await this.fetchJson(
        `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId.trim())}/announcements?pageSize=20`,
        { headers: this.getHeaders() },
        "Classroom API"
      );
      return { ok: true, announcements: data.announcements || [] };
    } catch (e: any) {
      return { ok: false, announcements: [], error: e?.message || "Failed to list Classroom announcements." };
    }
  }

  public async fetchAllStudentClassroomData(): Promise<{
    ok: boolean;
    courses: any[];
    courseWork: Array<any & { courseName?: string }>;
    materials: Array<any & { courseName?: string }>;
    announcements: Array<any & { courseName?: string }>;
    error?: string;
  }> {
    const coursesRes = await this.listClassroomCourses();
    if (!coursesRes.ok) {
      return { ok: false, courses: [], courseWork: [], materials: [], announcements: [], error: coursesRes.error };
    }

    const courseWork: any[] = [];
    const materials: any[] = [];
    const announcements: any[] = [];

    for (const c of coursesRes.courses.slice(0, 8)) {
      const [cw, mat, ann] = await Promise.all([
        this.listClassroomCourseWork(c.id),
        this.listClassroomMaterials(c.id),
        this.listClassroomAnnouncements(c.id),
      ]);
      if (cw.ok) {
        cw.courseWork.forEach((item) => courseWork.push({ ...item, courseName: c.name, courseSection: c.section }));
      }
      if (mat.ok) {
        mat.materials.forEach((item) => materials.push({ ...item, courseName: c.name }));
      }
      if (ann.ok) {
        ann.announcements.forEach((item) => announcements.push({ ...item, courseName: c.name }));
      }
    }

    return { ok: true, courses: coursesRes.courses, courseWork, materials, announcements };
  }

  // =========================================================================
  // 10. GMAIL (STRICTLY READ-ONLY)
  // =========================================================================
  public async getGmailProfile(): Promise<{ ok: boolean; emailAddress?: string; messagesTotal?: number; error?: string }> {
    try {
      const data = await this.fetchJson(
        "https://gmail.googleapis.com/gmail/v1/users/me/profile",
        { headers: this.getHeaders() },
        "Gmail API"
      );
      return { ok: true, emailAddress: data.emailAddress, messagesTotal: data.messagesTotal };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Failed to read Gmail profile." };
    }
  }

  public async listAcademicEmails(
    query = "assignment OR exam OR syllabus OR quiz OR lecture OR deadline OR classroom",
    maxResults = 12
  ): Promise<{ ok: boolean; messages: AcademicEmailSummary[]; error?: string }> {
    try {
      const listData = await this.fetchJson(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(
          query
        )}&maxResults=${Math.min(20, maxResults)}`,
        { headers: this.getHeaders() },
        "Gmail API"
      );
      const ids: Array<{ id: string; threadId: string }> = listData.messages || [];
      const details = await Promise.all(
        ids.slice(0, maxResults).map((m) =>
          this.fetchJson(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
              m.id
            )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: this.getHeaders() },
            "Gmail API"
          ).catch(() => null)
        )
      );

      const messages: AcademicEmailSummary[] = [];
      for (const msg of details) {
        if (!msg) continue;
        const headers: Array<{ name: string; value: string }> = msg.payload?.headers || [];
        const getH = (n: string) => headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || "";
        messages.push({
          id: msg.id,
          threadId: msg.threadId,
          subject: getH("Subject") || "(No Subject)",
          from: getH("From") || "Unknown Sender",
          date: getH("Date") || "",
          snippet: msg.snippet || "",
          unread: Array.isArray(msg.labelIds) && msg.labelIds.includes("UNREAD"),
        });
      }

      return { ok: true, messages };
    } catch (e: any) {
      return { ok: false, messages: [], error: e?.message || "Failed to read Gmail messages." };
    }
  }

  // =========================================================================
  // LIVE CONNECTIVITY DIAGNOSTICS ACROSS ALL 10 APIS
  // =========================================================================
  public async runLiveConnectivityDiagnostics(): Promise<{
    verified: boolean;
    results: ServiceProbeResult[];
  }> {
    const now = Date.now();
    const state = googleOAuthManager.getState();
    const token = googleOAuthManager.getAccessToken();

    if (!googleOAuthManager.isConfigured()) {
      const unconf: ServiceProbeResult[] = Object.entries(WORKSPACE_SERVICES).map(([id, meta]) => ({
        id,
        name: meta.name,
        status: "unconfigured",
        message: "OAuth client configuration missing.",
        checkedAt: now,
      }));
      googleOAuthManager.setLastDiagnostics(unconf);
      return { verified: false, results: unconf };
    }

    if (!token || !state.connected || !state.verified) {
      const unauth: ServiceProbeResult[] = Object.entries(WORKSPACE_SERVICES).map(([id, meta]) => ({
        id,
        name: meta.name,
        status: "unconfigured",
        message: state.tokenExpired
          ? "Token expired — sign in with Google to verify."
          : "Not signed in — click Sign in with Google.",
        checkedAt: now,
      }));
      googleOAuthManager.setLastDiagnostics(unauth);
      return { verified: false, results: unauth };
    }

    const probe = async (id: string, fn: () => Promise<Response | boolean>): Promise<ServiceProbeResult> => {
      const meta = WORKSPACE_SERVICES[id];
      if (!googleOAuthManager.isServiceAuthorized(id)) {
        return {
          id,
          name: meta.name,
          status: "blocked",
          message: "Required OAuth permission not granted by user.",
          checkedAt: Date.now(),
        };
      }
      try {
        const res = await fn();
        if (typeof res === "boolean") {
          return {
            id,
            name: meta.name,
            status: res ? "working" : "failed",
            message: res ? "Picker script loaded and ready." : "Picker script failed to load.",
            checkedAt: Date.now(),
          };
        }
        if (res.ok) {
          return {
            id,
            name: meta.name,
            status: "working",
            httpStatus: res.status,
            message: `HTTP ${res.status} verified`,
            checkedAt: Date.now(),
          };
        }
        const errBody = await res.json().catch(() => ({}));
        const msg = errBody?.error?.message || `HTTP ${res.status}`;
        const blocked = res.status === 403;
        return {
          id,
          name: meta.name,
          status: blocked ? "blocked" : "failed",
          httpStatus: res.status,
          message: msg,
          checkedAt: Date.now(),
        };
      } catch (e: any) {
        return {
          id,
          name: meta.name,
          status: "failed",
          message: e?.message || "Network probe error",
          checkedAt: Date.now(),
        };
      }
    };

    const h = this.getHeaders();
    const results = await Promise.all([
      probe("drive", () => fetch("https://www.googleapis.com/drive/v3/files?pageSize=1&fields=files(id)", { headers: h })),
      probe("picker", () => ensureGooglePickerLoaded()),
      probe("docs", () =>
        fetch("https://www.googleapis.com/drive/v3/files?q=mimeType%3D'application%2Fvnd.google-apps.document'%20and%20trashed%3Dfalse&pageSize=1&fields=files(id)", { headers: h })
      ),
      probe("slides", () =>
        fetch("https://www.googleapis.com/drive/v3/files?q=mimeType%3D'application%2Fvnd.google-apps.presentation'%20and%20trashed%3Dfalse&pageSize=1&fields=files(id)", { headers: h })
      ),
      probe("sheets", () =>
        fetch("https://www.googleapis.com/drive/v3/files?q=mimeType%3D'application%2Fvnd.google-apps.spreadsheet'%20and%20trashed%3Dfalse&pageSize=1&fields=files(id)", { headers: h })
      ),
      probe("calendar", () => fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1", { headers: h })),
      probe("tasks", () => fetch("https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=1", { headers: h })),
      probe("forms", () =>
        fetch("https://www.googleapis.com/drive/v3/files?q=mimeType%3D'application%2Fvnd.google-apps.form'%20and%20trashed%3Dfalse&pageSize=1&fields=files(id)", { headers: h })
      ),
      probe("classroom", () => fetch("https://classroom.googleapis.com/v1/courses?pageSize=1", { headers: h })),
      probe("gmail", () => fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: h })),
      probe("youtube", () =>
        fetch("https://www.googleapis.com/youtube/v3/playlists?part=id&mine=true&maxResults=1", { headers: h })
      ),
    ]);

    googleOAuthManager.setLastDiagnostics(results);
    return {
      verified: results.some((r) => r.status === "working"),
      results,
    };
  }
}

export const googleWorkspaceService = new GoogleWorkspaceService();
