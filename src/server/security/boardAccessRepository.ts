/**
 * Owner and grant storage for board read authorization.
 *
 * Adds two tables to the SAME SQLite file that the board store already uses (no second database).
 * The canonical boards/elements tables are not altered. Creating these tables is additive and does not
 * change any existing row.
 */
import { DatabaseSync } from "node:sqlite";
import type { BoardGrant, ResourceGrant } from "./viewInspectorAccess";

export const ACCESS_SCHEMA = `
CREATE TABLE IF NOT EXISTS board_owners (
  board_id TEXT PRIMARY KEY,
  owner_student_id TEXT NOT NULL,
  assigned_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS board_grants (
  grant_id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL,
  grantee_student_id TEXT NOT NULL,
  scopes TEXT NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_board_grants_board ON board_grants(board_id);
CREATE INDEX IF NOT EXISTS idx_board_grants_grantee ON board_grants(grantee_student_id);
CREATE TABLE IF NOT EXISTS student_session_revocations (
  token_hash TEXT PRIMARY KEY,
  revoked_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS student_accounts (
  student_id TEXT PRIMARY KEY,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  disabled_at INTEGER
);
CREATE TABLE IF NOT EXISTS assistant_credentials (
  credential_id TEXT PRIMARY KEY,
  assistant_kind TEXT NOT NULL,
  label TEXT NOT NULL,
  owner_student_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS assistant_scopes (
  scope_id TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  resource_kind TEXT NOT NULL,
  resource_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assistant_scopes_credential ON assistant_scopes(credential_id);
`;

export interface AssistantCredentialRecord {
  credentialId: string;
  assistantKind: string;
  label: string;
  ownerStudentId: string;
  tokenHash: string;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
}

export interface StudentAccountRecord {
  studentId: string;
  passwordSalt: string;
  passwordHash: string;
  disabledAt: number | null;
}

const STUDENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export class BoardAccessRepository {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec(ACCESS_SCHEMA);
    this.migrate();
  }

  /**
   * Phase 9E: resource-scoped grants. Adds two columns to board_grants. Existing rows become board-level grants
   * (resource_kind 'board'), so no existing share changes meaning. Additive only.
   */
  private migrate(): void {
    const columns = (this.db.prepare("PRAGMA table_info(board_grants)").all() as Array<{ name: string }>).map((c) => c.name);
    if (!columns.includes("resource_kind")) {
      this.db.exec("ALTER TABLE board_grants ADD COLUMN resource_kind TEXT NOT NULL DEFAULT 'board'");
    }
    if (!columns.includes("resource_id")) {
      this.db.exec("ALTER TABLE board_grants ADD COLUMN resource_id TEXT NOT NULL DEFAULT ''");
    }
  }

  setOwner(boardId: string, ownerStudentId: string, nowMs: number): void {
    if (!STUDENT_ID.test(ownerStudentId)) throw new TypeError("Invalid owner student id.");
    this.db
      .prepare(
        "INSERT INTO board_owners (board_id, owner_student_id, assigned_at) VALUES (?, ?, ?) " +
          "ON CONFLICT(board_id) DO UPDATE SET owner_student_id = excluded.owner_student_id, assigned_at = excluded.assigned_at"
      )
      .run(boardId, ownerStudentId, nowMs);
  }

  ownerOf(boardId: string): string | null {
    const row = this.db.prepare("SELECT owner_student_id FROM board_owners WHERE board_id = ?").get(boardId) as
      | { owner_student_id: string }
      | undefined;
    return row ? row.owner_student_id : null;
  }

  createGrant(input: {
    grantId: string;
    boardId: string;
    granteeStudentId: string;
    expiresAt: number | null;
    nowMs: number;
    /** Omit for a board-level grant. */
    resource?: { kind: "page" | "component"; id: string };
  }): void {
    if (!STUDENT_ID.test(input.granteeStudentId)) throw new TypeError("Invalid grantee student id.");
    const kind = input.resource ? input.resource.kind : "board";
    const resourceId = input.resource ? input.resource.id : "";
    if (kind !== "board" && (kind !== "page" && kind !== "component")) throw new TypeError("Invalid resource kind.");
    this.db
      .prepare(
        "INSERT INTO board_grants (grant_id, board_id, grantee_student_id, scopes, expires_at, revoked_at, created_at, resource_kind, resource_id) " +
          "VALUES (?, ?, ?, 'read', ?, NULL, ?, ?, ?)"
      )
      .run(input.grantId, input.boardId, input.granteeStudentId, input.expiresAt, input.nowMs, kind, resourceId);
  }

  /** Active and past resource grants (page or component) on one board. Board-level grants are not included. */
  resourceGrantsForBoard(boardId: string): ResourceGrant[] {
    const rows = this.db
      .prepare(
        "SELECT board_id, grantee_student_id, resource_kind, resource_id, expires_at, revoked_at FROM board_grants " +
          "WHERE board_id = ? AND resource_kind <> 'board'"
      )
      .all(boardId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      boardId: String(row.board_id),
      granteeStudentId: String(row.grantee_student_id),
      kind: String(row.resource_kind) as "page" | "component",
      id: String(row.resource_id),
      expiresAt: row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
      revokedAt: row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at),
    }));
  }

  revokeGrant(grantId: string, nowMs: number): boolean {
    const result = this.db
      .prepare("UPDATE board_grants SET revoked_at = ? WHERE grant_id = ? AND revoked_at IS NULL")
      .run(nowMs, grantId);
    return Number(result.changes) > 0;
  }

  grantsForBoard(boardId: string): BoardGrant[] {
    const rows = this.db
      .prepare("SELECT board_id, grantee_student_id, scopes, expires_at, revoked_at FROM board_grants WHERE board_id = ? AND resource_kind = 'board'")
      .all(boardId) as Array<Record<string, unknown>>;
    return rows.map(toGrant);
  }

  /** Grant rows for one board with their ids, for the owner's share list and revocation. Additive read. */
  grantRecordsForBoard(boardId: string): Array<{
    grantId: string;
    granteeStudentId: string;
    resourceKind: "board" | "page" | "component";
    resourceId: string;
    createdAt: number;
    expiresAt: number | null;
    revokedAt: number | null;
  }> {
    const rows = this.db
      .prepare(
        "SELECT grant_id, grantee_student_id, resource_kind, resource_id, created_at, expires_at, revoked_at FROM board_grants WHERE board_id = ? ORDER BY created_at"
      )
      .all(boardId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      grantId: String(row.grant_id),
      granteeStudentId: String(row.grantee_student_id),
      resourceKind: String(row.resource_kind) as "board" | "page" | "component",
      resourceId: String(row.resource_id ?? ""),
      createdAt: Number(row.created_at),
      expiresAt: row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
      revokedAt: row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at),
    }));
  }

  grantsForStudent(studentId: string): BoardGrant[] {
    const rows = this.db
      .prepare("SELECT board_id, grantee_student_id, scopes, expires_at, revoked_at FROM board_grants WHERE grantee_student_id = ? AND resource_kind = 'board'")
      .all(studentId) as Array<Record<string, unknown>>;
    return rows.map(toGrant);
  }

  createStudentAccount(input: { studentId: string; passwordSalt: string; passwordHash: string; nowMs: number }): void {
    if (!STUDENT_ID.test(input.studentId)) throw new TypeError("Invalid student id.");
    this.db
      .prepare(
        "INSERT INTO student_accounts (student_id, password_salt, password_hash, created_at, disabled_at) VALUES (?, ?, ?, ?, NULL)"
      )
      .run(input.studentId, input.passwordSalt, input.passwordHash, input.nowMs);
  }

  revokeSession(tokenHash: string, expiresAt: number, nowMs: number): void {
    this.db
      .prepare("INSERT OR REPLACE INTO student_session_revocations (token_hash, revoked_at, expires_at) VALUES (?, ?, ?)")
      .run(tokenHash, nowMs, expiresAt);
  }

  isSessionRevoked(tokenHash: string): boolean {
    const row = this.db.prepare("SELECT 1 AS hit FROM student_session_revocations WHERE token_hash = ?").get(tokenHash);
    return row !== undefined;
  }

  accountFor(studentId: string): StudentAccountRecord | null {
    const row = this.db
      .prepare("SELECT student_id, password_salt, password_hash, disabled_at FROM student_accounts WHERE student_id = ?")
      .get(studentId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      studentId: String(row.student_id),
      passwordSalt: String(row.password_salt),
      passwordHash: String(row.password_hash),
      disabledAt: row.disabled_at === null || row.disabled_at === undefined ? null : Number(row.disabled_at),
    };
  }

  /**
   * Phase 9H: stores an assistant credential and its scopes in one transaction. Only the token hash is stored.
   */
  createAssistantCredential(input: {
    credentialId: string;
    assistantKind: string;
    label: string;
    ownerStudentId: string;
    tokenHash: string;
    createdAt: number;
    expiresAt: number;
    scopes: ReadonlyArray<{ boardId: string; resource: { kind: "page" | "component"; id: string } | null }>;
  }): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "INSERT INTO assistant_credentials (credential_id, assistant_kind, label, owner_student_id, token_hash, created_at, expires_at, revoked_at) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, NULL)"
        )
        .run(input.credentialId, input.assistantKind, input.label, input.ownerStudentId, input.tokenHash, input.createdAt, input.expiresAt);
      const insertScope = this.db.prepare(
        "INSERT INTO assistant_scopes (scope_id, credential_id, board_id, resource_kind, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      );
      input.scopes.forEach((scope, index) => {
        insertScope.run(
          `${input.credentialId}:${index}`,
          input.credentialId,
          scope.boardId,
          scope.resource ? scope.resource.kind : "board",
          scope.resource ? scope.resource.id : "",
          input.createdAt
        );
      });
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  assistantCredentialByTokenHash(tokenHash: string): AssistantCredentialRecord | null {
    const row = this.db.prepare("SELECT * FROM assistant_credentials WHERE token_hash = ?").get(tokenHash) as Record<string, unknown> | undefined;
    return row ? this.mapCredential(row) : null;
  }

  assistantCredential(credentialId: string): AssistantCredentialRecord | null {
    const row = this.db.prepare("SELECT * FROM assistant_credentials WHERE credential_id = ?").get(credentialId) as Record<string, unknown> | undefined;
    return row ? this.mapCredential(row) : null;
  }

  assistantCredentialsForOwner(ownerStudentId: string): AssistantCredentialRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM assistant_credentials WHERE owner_student_id = ? ORDER BY created_at DESC")
      .all(ownerStudentId) as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapCredential(row));
  }

  /** Scopes of one credential. Each is a whole board (resource null) or one named page or component. */
  scopesForAssistantCredential(credentialId: string): Array<{ boardId: string; resource: { kind: "page" | "component"; id: string } | null }> {
    const rows = this.db
      .prepare("SELECT board_id, resource_kind, resource_id FROM assistant_scopes WHERE credential_id = ? ORDER BY scope_id")
      .all(credentialId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      boardId: String(row.board_id),
      resource: row.resource_kind === "board" ? null : { kind: String(row.resource_kind) as "page" | "component", id: String(row.resource_id) },
    }));
  }

  /** Revokes one assistant credential. Immediate: the next request with its token is refused. */
  revokeAssistantCredential(credentialId: string, nowMs: number): boolean {
    const result = this.db
      .prepare("UPDATE assistant_credentials SET revoked_at = ? WHERE credential_id = ? AND revoked_at IS NULL")
      .run(nowMs, credentialId);
    return Number(result.changes) > 0;
  }

  private mapCredential(row: Record<string, unknown>): AssistantCredentialRecord {
    return {
      credentialId: String(row.credential_id),
      assistantKind: String(row.assistant_kind),
      label: String(row.label),
      ownerStudentId: String(row.owner_student_id),
      tokenHash: String(row.token_hash),
      createdAt: Number(row.created_at),
      expiresAt: Number(row.expires_at),
      revokedAt: row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at),
    };
  }

  close(): void {
    this.db.close();
  }
}

function toGrant(row: Record<string, unknown>): BoardGrant {
  return {
    boardId: String(row.board_id),
    granteeStudentId: String(row.grantee_student_id),
    scopes: String(row.scopes).split(",").filter((s): s is "read" => s === "read"),
    expiresAt: row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
    revokedAt: row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at),
  };
}
