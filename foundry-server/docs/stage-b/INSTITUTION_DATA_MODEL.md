# Institution Data Model — Foundry Education Server

## Schema Description
The `organizations` table stores institutional metadata:
- `id` (TEXT PK)
- `name` (TEXT)
- `code` (TEXT UNIQUE)
- `domain` (TEXT)
- `status` (`active|suspended|maintenance`)
- `timezone` (TEXT)
- `settings_json` (JSON string)
- `created_at`, `updated_at` (INTEGER)
