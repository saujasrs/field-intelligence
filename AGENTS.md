# Project instructions

Use Node.js 24 and npm. Run lint, typecheck, tests and a production build for code changes. Run the browser suite for changes to the debrief or research workflow.

Demo data must stay fictional and all fixture turns must carry a demo label. The profile selector is for a single organisation demonstration. Keep API keys out of source and UI. Never store raw audio. Ask for consent before recording. Patient information and customer recordings are outside project scope.

Keep provider prompts in src/server/prompts, database migrations in migrations and SQLite access in the repository. Validate provider output before use. Save CRM and derived intelligence in one idempotent transaction. Evidence must reference its original meeting and transcript. Keep confirmed history immutable.
