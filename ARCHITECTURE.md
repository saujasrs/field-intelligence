# Architecture

Next.js App Router serves five responsive screens and JSON routes. The browser uses MediaRecorder for turn-based capture, sends one bounded audio clip at a time, and releases microphone tracks before requesting playback. Speech uses Sarvam REST endpoints with browser synthesis available as identified fallback. A text editor supports corrected transcripts and provider recovery.

## Debrief lifecycle

1. A representative opens a session in demo or live mode. The server fixes the mode and language for the session.
2. Conversation turns use optimistic revisions. The demo uses two labelled fixtures. Live dialogue uses OpenAI Responses Structured Outputs with schemas in `src/lib/schemas.ts` and prompts in `src/server/prompts`. Dialogue receives the conversation and a limited set of account, opportunity, product and assignment hints.
3. A grounded account and opportunity or named product unlock a spoken and visible CRM review. The model returns proposals. An explicit spoken approval or button confirms the current revision.
4. At confirmation, ranked tags and keyword matches select up to eight colleague observations, and relevant registry entries go to the intelligence prompt. Returned source IDs and hypothesis IDs must be in the candidate sets. Every new observation’s excerpt must be a literal substring of a representative turn.
5. One SQLite transaction saves or updates the account, product, contact and opportunity as appropriate, writes the meeting, tasks, observations, evidence, assignment and audit event, and marks the session saved. Unique session-to-meeting and evidence-link constraints complement the revision check.
6. Evidence categories are counted from stored rows. Status updates use a deterministic rule. Mixed directional evidence takes precedence. A neutral question is assigned to a different selectable representative with the next relevant upcoming same-product visit when available. Questions without an eligible visit remain in the registry.

## Boundaries

- `src/server/providers.ts` defines interchangeable reasoning, recognition and synthesis interfaces. Provider errors can be retried independently, and malformed or refused output fails validation.
- `src/server/repository.ts`, `db.ts` and `save-debrief.ts` own database access. SQL is parameterised, with internal table names in the migration and seed reset. Foreign keys, indexing, WAL and a busy timeout support the single-process prototype.
- `src/server/retrieval.ts` provides ranked keyword and tag retrieval. No generated aggregate statement is presented as a verified market fact. Observations and evidence remain attributable to representatives and their meeting transcripts.
- `migrations/` defines SQLite storage, and `seed.ts` creates relative visit dates so a fresh demonstration has future visits. A PostgreSQL migration would replace the repository driver, SQL migration dialect and transaction adapter while preserving provider and domain contracts.
