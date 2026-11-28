# Build status

- [x] App shell, CRM, SQLite migrations and fictional seed data
- [x] Persistent demo debrief and research loop
- [x] Live MediaRecorder, Sarvam/OpenAI adapters, adaptive prompts and spoken review
- [x] Pre-meeting briefing and responsive screens
- [x] Schema, transaction, provenance, research and provider tests
- [x] Run instructions, architecture notes and repeatable demo script

## Limits

The live providers require `SARVAM_API_KEY` and `OPENAI_API_KEY`. The workspace includes fictional seed records in either mode. Source panels show whether an observation came from a synthetic or live debrief. Start with fictional input while experimenting.

Kannada is a preview. Browser speech depends on installed voices and browser playback policy. Live response quality, physical microphone input and a deployed HTTPS environment need verification with real credentials and hardware. The demo includes interactive transcript samples and optional browser speech, and a prerecorded synthetic Lakeview recap.

The SQLite-backed prototype models a single fictional workspace. It has no production authentication. Observations are reported anecdotes, and evidence counts are the number of linked observations. Research assignment uses the next eligible same-product visit and a basic duplicate check. When no visit qualifies, the generated question remains unassigned. Duplicate hypothesis checks rely on normalized title and tag similarity.


## Verification

Lint, TypeScript and the production build passed. The 16 domain/provider tests and three Edge browser tests passed. Browser checks covered demo confirmation, a refresh, traceable source links, pre-meeting briefing, mobile navigation, and microphone consent, recording, release and retry with a simulated device and mocked upstream responses. The demo changed supporting evidence from 4 to 5, assigned Priya's visit, and changed contradictory evidence from 1 to 2 after her debrief.
