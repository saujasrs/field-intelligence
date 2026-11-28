# Field Intelligence

Field Intelligence turns a field-sales meeting recap into a reviewed CRM update, deal diagnosis, traceable observations and research assignments. The local workspace uses Aster Diagnostic Systems, a fictional diagnostic equipment vendor.

## Hackathon quick start

From a fresh clone, run `docker compose up --build` and open [the representative home screen](http://localhost:3001). Compose maps host port 3001 to the application on container port 3000. The first visit initialises the synthetic SQLite dataset in a named volume. Demo startup requires only Docker with Compose and internet access for the first build. All provider settings are optional. Stop the app with `docker compose down`.

## Run locally

Install Node.js 24 and npm. From this directory run:

```sh
npm ci
npm run db:init
npm run db:seed
npm run dev -- --hostname 127.0.0.1
```

Open [Field Intelligence](http://127.0.0.1:3000). The default mode is the synthetic demo and needs no API keys. The app also migrates and seeds a fresh database on first access. `npm run db:seed` and the **Reset demo** action delete saved sample debriefs and restore the starting data. For the guided workflow, open [DEMO.md](DEMO.md).

## Enable live voice and reasoning

Copy `.env.example` to `.env.local`, set `APP_MODE=live` and provide these two server credentials.

| Variable | Purpose |
| --- | --- |
| `SARVAM_API_KEY` | Sarvam speech recognition and audio playback |
| `OPENAI_API_KEY` | Adaptive questions, CRM extraction and intelligence analysis |

Set the keys in the file and restart Next.js. Keep that file out of source control. The model defaults are Saaras v4, Bulbul v3 with Shubh and GPT‑4.1 mini. The app supports English, Hindi, Hinglish and a Kannada preview. Use localhost or HTTPS with a MediaRecorder-capable browser and a permitted microphone.

Choose the language, start a debrief and consent to recording your own recap. Tap **Push to talk**, speak, then tap **Stop and send**. Review the proposed update aloud or onscreen. Say **“Yes, save it”** to confirm or say what to correct. Hindi supports **“हाँ, सेव करें”** and Kannada supports **“ಹೌದು ಉಳಿಸಿ.”** The confirmation button is also available. Correct an earlier transcript with its edit button.

The configurable recording window defaults to 28 seconds per turn because Sarvam's synchronous endpoint accepts up to 30 seconds per request. A debrief can span multiple turns. Uploads default to 4 MiB and provider calls are capped per process. If speech recognition fails, retry the recorded clip or use a text transcript. If reasoning fails, the editor keeps the transcript for retry. If synthesis or playback fails, the app identifies browser speech where available and retains the text. Live reasoning only uses the configured provider.

Provider contracts consulted while implementing the adapters. [Sarvam recognition](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api) · [Sarvam synthesis](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api) · [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) · [GPT‑4.1 mini](https://developers.openai.com/api/docs/models/gpt-4.1-mini)

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

On Windows the browser suite uses installed Microsoft Edge. Set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome. On other platforms install the Playwright browser with `npx playwright install chromium`. The browser suite uses its own SQLite file and resets that file. Unit and integration tests use in-memory SQLite or mocked provider HTTP responses.

## Persistent deployment

Use a long-running Node.js 24 service such as Railway with a persistent volume. Run `npm ci` and `npm run build` in the project root. Mount a writable volume at `/data`, set `FIELD_DB_PATH=/data/field-intelligence.sqlite`, and run `npm run start` with the platform's port. Run one instance per database file. Keep the project migrations in the deployment image, use HTTPS for browser audio and protect the demo environment with private access. Back up SQLite through a SQLite-aware snapshot or while the service is stopped. An ephemeral serverless filesystem will lose writes. A multi-instance deployment would need a shared database such as PostgreSQL on Supabase and real authentication.

The representative selector is a demo profile switch in a single organisation. The app is a prototype and comes with no production authentication, tenant isolation policy or compliance certification. Route requests can forward voice or text to configured external services. The app stores confirmed transcripts and conversation text in SQLite, with no raw audio retained on disk. Use only fictional scenarios or your own commercially appropriate recaps. Keep identifiable patient data out of all recording and text input.

See [ARCHITECTURE.md](ARCHITECTURE.md) for internals and [STATUS.md](STATUS.md) for verification and limitations.

