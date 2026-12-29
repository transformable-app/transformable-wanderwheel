# Trip plan chat and version history

Signed-in trip pages have a persistent bottom chat launcher. Trip owners can ask
Gemini to change the itinerary (including days), rename existing stops, adjust
notes, and reschedule stops. Members can view the version timeline; only the
owner can chat or restore. New or deleted stops are not currently supported
through chat. Ordinary stop creation continues through the existing endpoint.

The portable client exposes `trip(id).planVersions()`, `.chat(message, revision)`,
and `.rollback(versionId, revision)`:

- `GET /api/mobile/v1/trips/:trip/plan/versions`
- `POST /api/mobile/v1/trips/:trip/plan/chat`, body `{ "message": "..." }`
- `POST /api/mobile/v1/trips/:trip/plan/rollback`, body `{ "versionId": "..." }`

Writes require `If-Match: "<revision>"`. They save the trip body, effective stop
overlays, and snapshots together using one MongoDB compare-and-set. This does
not require replica-set transactions. A restore creates a new version and
preserves logged stops, ridden trails, ride records, and current trip progress.
Conflicting dates or stale revisions are rejected without a partial plan save.

Stop overlays are stored in the private trip `planChat` field and keyed by the
underlying stop's revision. Day reads and stop/ride editing resolve these
overlays. Stop edits covered by an overlay use the trip compare-and-set and
return a new stop revision. Do not read raw stop bodies to render an edited plan.

Gemini receives only the plan and recent version messages, uses structured JSON,
and does not use Search Grounding. Configure `GEMINI_API_KEY` and optionally
`GEMINI_MODEL`; Docker Compose forwards both. Route changes use the existing
Directions helper, clearing stale geometry when Directions is unavailable.

Chat edits stop after 40 saved snapshots; additional capacity is reserved for
restores (up to 200 snapshots total). Snapshot storage is limited to 8 MB to
stay below MongoDB's document limit. Versions are never silently discarded.

Free accounts have a lifetime allowance of five AI prompts. Each prompt is
atomically reserved on the user document (`freeAiPromptsUsed`) before Gemini
is invoked, and a request that fails before saving releases its slot, so
failed attempts and retries do not consume the allowance. Question-only
replies that are answered count as usage. When the pool is exhausted the API
responds 402 `FREE_PROMPT_LIMIT_REACHED` and clients direct the user to
upgrade. Rollbacks and version browsing never consume prompts, and paid
accounts are unlimited.
