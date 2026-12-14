# Payload Export / Import With Media Migration

This document describes a reusable pattern for adding admin-side export/import tooling to a Payload CMS project, including an optional media migration mode that moves both media documents and uploaded files together.

It is based on the implementation in this repo:

- [src/endpoints/adminMigration.ts](/Users/nicks/Projects/3twenty9cms-starter/src/endpoints/adminMigration.ts)
- [src/components/AdminMigrationPage/index.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/components/AdminMigrationPage/index.tsx)
- [src/MigrationTools/config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/MigrationTools/config.ts)

## Goals

- Export any collection to JSON
- Import JSON into any collection
- Import WordPress or Squarespace XML into a target collection
- Export the `media` collection together with uploaded files
- Re-import media documents and files without breaking existing relationships

## Why Media Needs Special Handling

A normal JSON export/import only moves database rows. That is not enough for Payload uploads because:

- the `media` collection stores document metadata in the database
- the actual files live on disk or in object storage
- other collections often reference `media.id`

If a database is restored from one environment and the media files come from another environment, you need both:

- the file binaries
- the original `media` document IDs

Without preserving both, image references can break.

## Recommended Architecture

Use three pieces:

1. Payload custom endpoints for export/import logic
2. A small admin UI for triggering those endpoints
3. A dedicated media migration mode layered onto the normal import/export flow

In this repo the endpoints are registered in `payload.config.ts` and rendered through a custom admin global page.

## Endpoints

Recommended routes:

- `GET /api/migration/export?collection=<slug>`
- `POST /api/migration/import`
- `POST /api/migration/import-xml`

Optional media migration flag:

- `GET /api/migration/export?collection=media&includeMediaFiles=true`
- `POST /api/migration/import` with multipart field `includeMediaFiles=true`

## Standard JSON Export

For a normal collection export:

- require an authenticated user
- validate the collection slug
- page through the collection with `payload.find`
- use `overrideAccess: false` when passing `user`
- return a JSON payload like:

```json
{
  "collection": "posts",
  "exportedAt": "2026-04-23T12:00:00.000Z",
  "docs": [],
  "totalDocs": 0
}
```

Recommended query settings:

- `depth: 0`
- `pagination: true`
- reasonable `limit` such as `100`

## Standard JSON Import

For a normal JSON import:

- accept multipart form data
- read `collection`
- read uploaded JSON file
- support either:
  - a top-level array of docs
  - an object with a `docs` array
- strip fields like `id`, `createdAt`, and `updatedAt` before create
- create each doc with:

```ts
await req.payload.create({
  collection: slug,
  data,
  overrideAccess: false,
  req,
  user: req.user,
})
```

Return:

- imported count
- failed count
- per-record errors

## Media Migration Export

For media migration, export a tar archive instead of plain JSON.

The tar should contain:

- a manifest JSON file such as `media-export.json`
- a directory of uploaded files such as `media/<filename>`

Recommended manifest shape:

```json
{
  "collection": "media",
  "exportedAt": "2026-04-23T12:00:00.000Z",
  "docs": [],
  "totalDocs": 0,
  "mediaMigration": {
    "missingFiles": [],
    "totalFiles": 0
  }
}
```

### Export Flow

1. Validate that media migration is only allowed for the `media` collection.
2. Export `media` docs the same way as a normal JSON export.
3. Collect filenames from each media document.
4. Add the original uploaded filename plus generated size filenames if your upload config creates derivatives.
5. Read files from your upload storage location.
6. Write a tar archive containing both manifest JSON and files.

In this repo, filenames are collected from:

- `doc.filename`
- `doc.sizes[*].filename`

And files are read from:

- `public/media`

If your project uses S3, GCS, or another adapter, replace the filesystem read step with object storage reads.

## Media Migration Import

For media import:

1. Validate that the target collection is `media`.
2. Parse the tar archive.
3. Read the `media-export.json` manifest.
4. Restore files to the upload storage location.
5. Upsert media documents while preserving their original IDs.

Preserving IDs is the key step. Other collections usually store direct references to `media.id`, so importing the same media record under a new ID will break existing relationships.

### Upsert Strategy

For each media document from the manifest:

- if a media doc with the same ID exists, update it
- otherwise create it with the original ID

In this repo the implementation uses low-level database adapter calls for that reason:

- `req.payload.db.findOne`
- `req.payload.db.updateOne`
- `req.payload.db.create({ customID })`

This avoids losing the original media IDs during import.

### File Restore Strategy

When restoring files:

- create the upload directory if needed
- reject unsafe archive paths
- write each file back using its original filename

Keep archive path validation strict to avoid path traversal issues.

## Admin UI

A simple admin page is enough. Recommended controls:

- collection selector for export
- collection selector for import
- file picker for JSON import
- file picker for XML import
- checkbox to enable media tar export when `media` is selected
- checkbox to enable media tar import when `media` is selected
- result panel showing counts and errors

Helpful UX rules:

- disable the media checkbox unless `media` is selected
- change button labels between `Export JSON` and `Export Media Tar`
- change accepted file types between `.json` and `.tar`
- show a confirmation prompt before import

## Access Control

Follow Payload’s security rules carefully:

- require an authenticated user before export/import
- when using Local API with `user`, always pass `overrideAccess: false`
- for hook-based nested operations, always pass `req`

If this tool is admin-only, also gate it in admin config or collection/global access rules.

## Portability Checklist

When implementing this in another Payload project, update:

- collection slugs
- upload collection slug if it is not `media`
- upload storage path if files are not in `public/media`
- admin navigation location
- XML field mappings
- media field mappings for derivative sizes
- authentication and access restrictions

## Storage Variants

### Local filesystem

Use the same pattern as this repo:

- export files from the upload directory
- import files back into the same directory

### S3 or object storage

Instead of reading/writing local files:

- list objects referenced by the exported media docs
- download them into the tar stream during export
- upload them back during import

The manifest and ID-preserving media document upsert logic stays the same.

## Suggested Response Formats

For JSON import:

```json
{
  "collection": "posts",
  "imported": 18,
  "failed": 2,
  "errors": []
}
```

For media tar import:

```json
{
  "collection": "media",
  "created": 10,
  "updated": 14,
  "failed": 1,
  "filesRestored": 24,
  "errors": []
}
```

## Caveats

- This pattern assumes exported media filenames are stable.
- If your project nests media files in subdirectories, expand the archive path handling accordingly.
- If your media collection has hooks, review whether low-level DB upserts should bypass them or whether you need a hook-safe alternative.
- If your project stores extra file metadata outside the media collection, include it in the manifest.
- If you have versions enabled for `media`, decide whether version documents also need migration.

## Minimal Implementation Checklist

- Add custom Payload endpoints
- Add admin UI to trigger them
- Add JSON export/import support
- Add XML import support if needed
- Add tar-based media export/import support
- Preserve original media IDs on import
- Validate archive paths before file restore
- Return actionable import/export summaries

## Repo Reference

If you want to reuse this exact implementation as a starting point, copy from:

- [src/endpoints/adminMigration.ts](/Users/nicks/Projects/3twenty9cms-starter/src/endpoints/adminMigration.ts:537)
- [src/components/AdminMigrationPage/index.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/components/AdminMigrationPage/index.tsx:61)
- [src/MigrationTools/config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/MigrationTools/config.ts:9)
