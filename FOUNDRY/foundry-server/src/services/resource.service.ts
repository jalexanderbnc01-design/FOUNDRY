/**
 * Foundry Education Server — Learning Resource Manager Service (ES-E02)
 * Manages authorized distribution of files, syllabi, OER, external links,
 * version history, and secure local upload storage confinement.
 */
import fs from "node:fs";
import path from "node:path";
import { db } from "../database/index.js";
import { LearningResourceRecord } from "../database/schema.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

import { config } from "../config/index.js";
const UPLOADS_BASE_DIR = path.resolve(config.database.uploadsDir);

const BLOCKED_EXTENSIONS = new Set(["exe", "sh", "bat", "cmd", "msi", "vbs", "ps1", "dll", "so", "bin", "com", "scr", "jar"]);
const MAX_RESOURCE_BYTES = 52428800; // 50 MB

export function inspectUploadedBuffer(fileName: string, buffer: Buffer): void {
  if (buffer.length === 0) return;

  // Reject common executable binary magic signatures regardless of extension
  if (
    (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) || // PE/MZ Windows executable
    (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) || // ELF
    (buffer.length >= 2 && buffer[0] === 0x23 && buffer[1] === 0x21) // #! script shebang
  ) {
    throw new Error(`Uploaded file content for '${fileName}' contains an unpermitted executable header.`);
  }

  const ext = path.extname(fileName).toLowerCase().replace(".", "");
  if (ext === "pdf") {
    const header = buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-") {
      throw new Error("Invalid PDF file signature: content does not start with %PDF-.");
    }
  } else if (ext === "png") {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(pngSig)) {
      throw new Error("Invalid PNG file signature.");
    }
  } else if (ext === "jpg" || ext === "jpeg") {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      throw new Error("Invalid JPEG file signature.");
    }
  } else if (ext === "docx" || ext === "xlsx" || ext === "pptx" || ext === "zip") {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new Error(`Invalid archive/document signature for '.${ext}' file.`);
    }
  } else if (ext === "txt" || ext === "md" || ext === "csv" || ext === "json") {
    if (buffer.includes(0x00)) {
      throw new Error(`Text resource '.${ext}' contains unexpected binary NUL bytes.`);
    }
  }
}

export class ResourceService {
  private ensureUploadDir(): void {
    if (!fs.existsSync(UPLOADS_BASE_DIR)) {
      fs.mkdirSync(UPLOADS_BASE_DIR, { recursive: true });
    }
  }

  public getUploadBaseDir(): string {
    this.ensureUploadDir();
    return UPLOADS_BASE_DIR;
  }

  public getUploadLimits() {
    return {
      maxResourceBytes: MAX_RESOURCE_BYTES,
      blockedExtensions: Array.from(BLOCKED_EXTENSIONS),
      contentValidation: ["magic_byte_signature", "executable_header_block", "path_confinement", "symlink_rejection"],
      malwareScanning: "not_configured",
    };
  }

  public validateFileMetadata(fileName: string, fileSizeBytes: number): void {
    const baseName = path.basename(fileName);
    if (
      !fileName ||
      fileName.includes("..") ||
      fileName.includes("/") ||
      fileName.includes("\\") ||
      fileName.includes("\0") ||
      baseName !== fileName
    ) {
      throw new Error(`Invalid filename '${fileName}': path traversal is not permitted.`);
    }
    const ext = path.extname(fileName).toLowerCase().replace(".", "");
    if (!ext || BLOCKED_EXTENSIONS.has(ext)) {
      throw new Error(`File type '.${ext || "unknown"}' is not permitted for academic resources.`);
    }
    if (fileSizeBytes < 0 || fileSizeBytes > MAX_RESOURCE_BYTES) {
      throw new Error(`File size ${fileSizeBytes} bytes exceeds maximum allowed limit (${MAX_RESOURCE_BYTES} bytes).`);
    }
  }

  private writeConfinedUpload(fileName: string, buffer: Buffer): string {
    this.ensureUploadDir();
    const cleanBase = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeKey = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}_${cleanBase}`;
    const resolvedPath = path.resolve(UPLOADS_BASE_DIR, safeKey);
    const realBase = fs.realpathSync(UPLOADS_BASE_DIR);
    if (!resolvedPath.startsWith(UPLOADS_BASE_DIR + path.sep) || !path.resolve(realBase, safeKey).startsWith(realBase + path.sep)) {
      throw new Error("Invalid storage path.");
    }
    fs.writeFileSync(resolvedPath, buffer);
    return safeKey;
  }

  public async createResource(data: {
    organizationId: string;
    courseId?: string | null;
    sectionId?: string | null;
    curriculumModuleId?: string | null;
    title: string;
    description?: string;
    resourceType: string;
    authorName?: string;
    educatorId: string;
    externalUrl?: string;
    fileName?: string;
    fileSizeBytes?: number;
    mimeType?: string;
    fileContentBase64?: string;
    sourceAttribution?: string;
    licenseInfo?: string;
    status?: "draft" | "published" | "archived";
    availableFrom?: string;
    availableUntil?: string;
    sourceSystemId?: string;
    externalRecordId?: string;
    provenance?: any;
  }): Promise<LearningResourceRecord> {
    let storageKey: string | null = null;
    let sizeBytes = data.fileSizeBytes ?? 0;

    if (data.fileName) {
      if (data.fileContentBase64) {
        const buffer = Buffer.from(data.fileContentBase64, "base64");
        sizeBytes = data.fileSizeBytes ?? buffer.length;
        this.validateFileMetadata(data.fileName, sizeBytes);
        inspectUploadedBuffer(data.fileName, buffer);
        storageKey = this.writeConfinedUpload(data.fileName, buffer);
      } else {
        this.validateFileMetadata(data.fileName, sizeBytes);
        storageKey = `meta_${Date.now()}_${path.basename(data.fileName)}`;
      }
    }

    const id = `res_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const status = data.status || "draft";

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO learning_resources (
          id, organization_id, course_id, section_id, curriculum_module_id,
          title, description, resource_type, author_name, educator_id,
          storage_key, external_url, file_name, file_size_bytes, mime_type,
          source_attribution, license_info, status, available_from, available_until,
          version, source_system_id, external_record_id, provenance_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?);`,
        [
          id,
          data.organizationId,
          data.courseId || null,
          data.sectionId || null,
          data.curriculumModuleId || null,
          data.title,
          data.description || null,
          data.resourceType || "document",
          data.authorName || null,
          data.educatorId,
          storageKey,
          data.externalUrl || null,
          data.fileName || null,
          sizeBytes,
          data.mimeType || null,
          data.sourceAttribution || null,
          data.licenseInfo || null,
          status,
          data.availableFrom || null,
          data.availableUntil || null,
          data.sourceSystemId || null,
          data.externalRecordId || null,
          JSON.stringify(data.provenance || {}),
          now,
          now,
        ]
      );

      await db.execute(
        `INSERT INTO resource_versions (
          id, organization_id, resource_id, version, storage_key, external_url,
          file_name, file_size_bytes, mime_type, change_summary, created_by, created_at
        ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, 'Initial version', ?, ?);`,
        [
          `rver_${now}_${Math.random().toString(36).substring(2, 6)}`,
          data.organizationId,
          id,
          storageKey,
          data.externalUrl || null,
          data.fileName || null,
          sizeBytes,
          data.mimeType || null,
          data.educatorId,
          now,
        ]
      );
    });

    const record = (await this.getResourceById(data.organizationId, id))!;
    if (status === "published" && record.sectionId) {
      await notificationService.notifySectionEnrolledStudents(data.organizationId, record.sectionId, {
        category: "material",
        eventType: "material.published",
        title: `New Learning Resource: ${record.title}`,
        description: record.description || "A new course material has been published.",
        sourceType: "learning_resource",
        sourceId: record.id,
        dedupePrefix: `res:${record.id}:v1`,
      });
      await syncService.recordEvent({
        organizationId: data.organizationId,
        entityType: "learning_resource",
        entityId: record.id,
        action: "upsert",
        version: record.version,
        payload: record,
        accessScope: "section",
        scopeId: record.sectionId,
      });
    }

    return record;
  }

  public async updateResource(
    organizationId: string,
    id: string,
    actorId: string,
    updates: {
      title?: string;
      description?: string;
      externalUrl?: string;
      fileName?: string;
      fileSizeBytes?: number;
      mimeType?: string;
      fileContentBase64?: string;
      sourceAttribution?: string;
      licenseInfo?: string;
      changeSummary?: string;
      status?: "draft" | "published" | "archived";
    }
  ): Promise<LearningResourceRecord | null> {
    const existing = await this.getResourceById(organizationId, id);
    if (!existing) return null;

    let newStorageKey = existing.storageKey || null;
    let newSizeBytes = existing.fileSizeBytes;
    if (updates.fileName) {
      if (updates.fileContentBase64) {
        const buffer = Buffer.from(updates.fileContentBase64, "base64");
        newSizeBytes = updates.fileSizeBytes ?? buffer.length;
        this.validateFileMetadata(updates.fileName, newSizeBytes);
        inspectUploadedBuffer(updates.fileName, buffer);
        newStorageKey = this.writeConfinedUpload(updates.fileName, buffer);
      } else {
        newSizeBytes = updates.fileSizeBytes ?? existing.fileSizeBytes;
        this.validateFileMetadata(updates.fileName, newSizeBytes);
      }
    }

    const nextVersion = existing.version + 1;
    const now = Date.now();

    await db.transaction(async () => {
      await db.execute(
        `UPDATE learning_resources
         SET title = COALESCE(?, title),
             description = COALESCE(?, description),
             external_url = COALESCE(?, external_url),
             file_name = COALESCE(?, file_name),
             file_size_bytes = ?,
             mime_type = COALESCE(?, mime_type),
             storage_key = ?,
             source_attribution = COALESCE(?, source_attribution),
             license_info = COALESCE(?, license_info),
             status = COALESCE(?, status),
             version = ?,
             updated_at = ?
         WHERE id = ? AND organization_id = ?;`,
        [
          updates.title ?? null,
          updates.description ?? null,
          updates.externalUrl ?? null,
          updates.fileName ?? null,
          newSizeBytes,
          updates.mimeType ?? null,
          newStorageKey,
          updates.sourceAttribution ?? null,
          updates.licenseInfo ?? null,
          updates.status ?? null,
          nextVersion,
          now,
          id,
          organizationId,
        ]
      );

      await db.execute(
        `INSERT INTO resource_versions (
          id, organization_id, resource_id, version, storage_key, external_url,
          file_name, file_size_bytes, mime_type, change_summary, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          `rver_${now}_${Math.random().toString(36).substring(2, 6)}`,
          organizationId,
          id,
          nextVersion,
          newStorageKey,
          updates.externalUrl ?? existing.externalUrl ?? null,
          updates.fileName ?? existing.fileName ?? null,
          newSizeBytes,
          updates.mimeType ?? existing.mimeType ?? null,
          updates.changeSummary || `Updated to version ${nextVersion}`,
          actorId,
          now,
        ]
      );
    });

    const updated = (await this.getResourceById(organizationId, id))!;
    if (updated.sectionId) {
      await syncService.recordEvent({
        organizationId,
        entityType: "learning_resource",
        entityId: updated.id,
        action: updated.status === "archived" ? "archive" : "upsert",
        version: updated.version,
        payload: updated,
        accessScope: "section",
        scopeId: updated.sectionId,
      });
    }
    return updated;
  }

  public async setStatus(
    organizationId: string,
    id: string,
    status: "draft" | "published" | "archived"
  ): Promise<LearningResourceRecord | null> {
    const existing = await this.getResourceById(organizationId, id);
    if (!existing) return null;

    await db.execute(
      `UPDATE learning_resources SET status = ?, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [status, Date.now(), id, organizationId]
    );

    const updated = (await this.getResourceById(organizationId, id))!;
    if (status === "published" && updated.sectionId) {
      await notificationService.notifySectionEnrolledStudents(organizationId, updated.sectionId, {
        category: "material",
        eventType: "material.published",
        title: `New Course Material: ${updated.title}`,
        description: updated.description || "New material is available in your course.",
        sourceType: "learning_resource",
        sourceId: updated.id,
        dedupePrefix: `res:${updated.id}:pub`,
      });
    }
    if (updated.sectionId) {
      await syncService.recordEvent({
        organizationId,
        entityType: "learning_resource",
        entityId: updated.id,
        action: status === "archived" ? "archive" : "upsert",
        version: updated.version,
        payload: updated,
        accessScope: "section",
        scopeId: updated.sectionId,
      });
    }
    return updated;
  }

  public async getResourceById(organizationId: string, id: string): Promise<LearningResourceRecord | null> {
    return db.queryOne<LearningResourceRecord>(
      `SELECT id, organization_id as organizationId, course_id as courseId, section_id as sectionId,
              curriculum_module_id as curriculumModuleId, title, description,
              resource_type as resourceType, author_name as authorName, educator_id as educatorId,
              storage_key as storageKey, external_url as externalUrl, file_name as fileName,
              file_size_bytes as fileSizeBytes, mime_type as mimeType,
              source_attribution as sourceAttribution, license_info as licenseInfo,
              status, available_from as availableFrom, available_until as availableUntil,
              version, source_system_id as sourceSystemId, external_record_id as externalRecordId,
              provenance_json as provenanceJson, created_at as createdAt, updated_at as updatedAt
       FROM learning_resources WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listSectionResources(
    organizationId: string,
    sectionId: string,
    publishedOnly = false
  ): Promise<LearningResourceRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, course_id as courseId, section_id as sectionId,
             curriculum_module_id as curriculumModuleId, title, description,
             resource_type as resourceType, author_name as authorName, educator_id as educatorId,
             storage_key as storageKey, external_url as externalUrl, file_name as fileName,
             file_size_bytes as fileSizeBytes, mime_type as mimeType,
             source_attribution as sourceAttribution, license_info as licenseInfo,
             status, available_from as availableFrom, available_until as availableUntil,
             version, source_system_id as sourceSystemId, external_record_id as externalRecordId,
             provenance_json as provenanceJson, created_at as createdAt, updated_at as updatedAt
      FROM learning_resources
      WHERE organization_id = ? AND section_id = ?
    `;
    if (publishedOnly) {
      query += ` AND status = 'published'`;
    }
    query += ` ORDER BY created_at DESC;`;
    return db.query<LearningResourceRecord>(query, [organizationId, sectionId]);
  }

  public async getStudentResources(organizationId: string, studentProfileId: string): Promise<LearningResourceRecord[]> {
    return db.query<LearningResourceRecord>(
      `SELECT lr.id, lr.organization_id as organizationId, lr.course_id as courseId, lr.section_id as sectionId,
              lr.curriculum_module_id as curriculumModuleId, lr.title, lr.description,
              lr.resource_type as resourceType, lr.author_name as authorName, lr.educator_id as educatorId,
              lr.storage_key as storageKey, lr.external_url as externalUrl, lr.file_name as fileName,
              lr.file_size_bytes as fileSizeBytes, lr.mime_type as mimeType,
              lr.source_attribution as sourceAttribution, lr.license_info as licenseInfo,
              lr.status, lr.available_from as availableFrom, lr.available_until as availableUntil,
              lr.version, lr.created_at as createdAt, lr.updated_at as updatedAt
       FROM learning_resources lr
       INNER JOIN enrollments en ON en.section_id = lr.section_id
       WHERE lr.organization_id = ? AND en.student_id = ? AND en.status = 'enrolled'
         AND lr.status = 'published'
       ORDER BY lr.created_at DESC;`,
      [organizationId, studentProfileId]
    );
  }

  public async getResourceVersions(organizationId: string, resourceId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, resource_id as resourceId, version, storage_key as storageKey,
              external_url as externalUrl, file_name as fileName, file_size_bytes as fileSizeBytes,
              mime_type as mimeType, change_summary as changeSummary, created_by as createdBy,
              created_at as createdAt
       FROM resource_versions
       WHERE organization_id = ? AND resource_id = ?
       ORDER BY version DESC;`,
      [organizationId, resourceId]
    );
  }

  public readResourceFile(resource: LearningResourceRecord): Buffer | null {
    if (!resource.storageKey || resource.storageKey.startsWith("meta_")) {
      return Buffer.from(`Foundry Resource: ${resource.title}\nFile: ${resource.fileName || "external"}\n`);
    }
    const resolved = path.resolve(UPLOADS_BASE_DIR, resource.storageKey);
    if (!resolved.startsWith(UPLOADS_BASE_DIR + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    const lstat = fs.lstatSync(resolved);
    if (lstat.isSymbolicLink() || !lstat.isFile()) {
      throw new Error("Refusing to serve symbolic link or non-regular file from upload storage.");
    }
    const realBase = fs.realpathSync(UPLOADS_BASE_DIR);
    const realTarget = fs.realpathSync(resolved);
    if (!realTarget.startsWith(realBase + path.sep)) {
      throw new Error("Refusing to serve file outside confined upload storage.");
    }
    return fs.readFileSync(realTarget);
  }

  public getUploadStorageStats(): { directory: string; fileCount: number; totalBytes: number } {
    this.ensureUploadDir();
    let fileCount = 0;
    let totalBytes = 0;
    for (const entry of fs.readdirSync(UPLOADS_BASE_DIR, { withFileTypes: true })) {
      if (entry.isFile()) {
        const stat = fs.statSync(path.join(UPLOADS_BASE_DIR, entry.name));
        fileCount += 1;
        totalBytes += stat.size;
      }
    }
    return {
      directory: UPLOADS_BASE_DIR,
      fileCount,
      totalBytes,
    };
  }
}

export const resourceService = new ResourceService();
