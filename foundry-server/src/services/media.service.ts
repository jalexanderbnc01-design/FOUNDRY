/**
 * Foundry Education Server — Educational Media Resource Manager (ES-E03)
 * Prepares educational media, transcripts, captions, chapters, and Kaltura-compatible metadata
 * without claiming unimplemented streaming servers or running paid AI transcription.
 */
import { db } from "../database/index.js";
import { MediaResourceRecord } from "../database/schema.js";
import { syncService } from "./sync.service.js";

export class MediaService {
  public async registerMedia(data: {
    organizationId: string;
    sectionId?: string | null;
    educatorId: string;
    title: string;
    description?: string;
    durationSeconds?: number;
    mediaType?: string;
    storageLocation?: string;
    externalProvider?: string;
    externalUrl?: string;
    thumbnailRef?: string;
    sourceAttribution?: string;
    licenseInfo?: string;
    status?: "draft" | "published" | "archived";
    accessRestrictions?: any;
    transcript?: { language?: string; format?: string; content: string; chapters?: any[] };
    captions?: { language?: string; format?: string; content: string };
  }): Promise<MediaResourceRecord> {
    const id = `med_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO media_resources (
          id, organization_id, section_id, educator_id, title, description,
          duration_seconds, media_type, storage_location, external_provider,
          external_url, thumbnail_ref, source_attribution, license_info,
          status, access_restrictions_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          data.organizationId,
          data.sectionId || null,
          data.educatorId,
          data.title,
          data.description || null,
          data.durationSeconds ?? 0,
          data.mediaType || "lecture_recording",
          data.storageLocation || null,
          data.externalProvider || null,
          data.externalUrl || null,
          data.thumbnailRef || null,
          data.sourceAttribution || null,
          data.licenseInfo || null,
          data.status || "draft",
          JSON.stringify(data.accessRestrictions || {}),
          now,
          now,
        ]
      );

      if (data.transcript) {
        await db.execute(
          `INSERT INTO media_transcripts (
            id, organization_id, media_id, language, format, content, chapters_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            `mtrans_${now}_${Math.random().toString(36).substring(2, 6)}`,
            data.organizationId,
            id,
            data.transcript.language || "en",
            data.transcript.format || "text",
            data.transcript.content,
            JSON.stringify(data.transcript.chapters || []),
            now,
            now,
          ]
        );
      }

      if (data.captions) {
        await db.execute(
          `INSERT INTO media_captions (
            id, organization_id, media_id, language, format, content, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            `mcap_${now}_${Math.random().toString(36).substring(2, 6)}`,
            data.organizationId,
            id,
            data.captions.language || "en",
            data.captions.format || "vtt",
            data.captions.content,
            now,
          ]
        );
      }
    });

    return (await this.getMediaById(data.organizationId, id))!;
  }

  public async publishMedia(organizationId: string, id: string): Promise<MediaResourceRecord | null> {
    const existing = await this.getMediaById(organizationId, id);
    if (!existing) return null;

    await db.execute(
      `UPDATE media_resources SET status = 'published', updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [Date.now(), id, organizationId]
    );
    const updated = (await this.getMediaById(organizationId, id))!;
    if (updated.sectionId) {
      await syncService.recordEvent({
        organizationId,
        entityType: "media_resource",
        entityId: updated.id,
        action: "upsert",
        payload: updated,
        accessScope: "section",
        scopeId: updated.sectionId,
      });
    }
    return updated;
  }

  public async getMediaById(organizationId: string, id: string): Promise<MediaResourceRecord | null> {
    return db.queryOne<MediaResourceRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId, educator_id as educatorId,
              title, description, duration_seconds as durationSeconds, media_type as mediaType,
              storage_location as storageLocation, external_provider as externalProvider,
              external_url as externalUrl, thumbnail_ref as thumbnailRef,
              source_attribution as sourceAttribution, license_info as licenseInfo,
              status, access_restrictions_json as accessRestrictionsJson,
              created_at as createdAt, updated_at as updatedAt
       FROM media_resources WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listSectionMedia(
    organizationId: string,
    sectionId: string,
    publishedOnly = false
  ): Promise<MediaResourceRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, section_id as sectionId, educator_id as educatorId,
             title, description, duration_seconds as durationSeconds, media_type as mediaType,
             storage_location as storageLocation, external_provider as externalProvider,
             external_url as externalUrl, thumbnail_ref as thumbnailRef,
             source_attribution as sourceAttribution, license_info as licenseInfo,
             status, access_restrictions_json as accessRestrictionsJson,
             created_at as createdAt, updated_at as updatedAt
      FROM media_resources WHERE organization_id = ? AND section_id = ?
    `;
    if (publishedOnly) {
      query += ` AND status = 'published'`;
    }
    query += ` ORDER BY created_at DESC;`;
    return db.query<MediaResourceRecord>(query, [organizationId, sectionId]);
  }

  public async getTranscript(organizationId: string, mediaId: string): Promise<any | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, media_id as mediaId, language, format,
              content, chapters_json as chaptersJson, created_at as createdAt, updated_at as updatedAt
       FROM media_transcripts WHERE organization_id = ? AND media_id = ?;`,
      [organizationId, mediaId]
    );
    if (!row) return null;
    return { ...row, chapters: JSON.parse(row.chaptersJson || "[]") };
  }

  public async getCaptions(organizationId: string, mediaId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, media_id as mediaId, language, format, content, created_at as createdAt
       FROM media_captions WHERE organization_id = ? AND media_id = ?;`,
      [organizationId, mediaId]
    );
  }
}

export const mediaService = new MediaService();
