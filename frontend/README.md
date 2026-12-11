# Voice RX frontend

Next.js 15 / React 18 / Tailwind 3 / TypeScript workspace for dictating prescriptions: record or type, review an editable draft, pass safety checks, sign, and export (print, FHIR R4 JSON).

![Desktop dark](../docs/screenshots/desktop-dark.png)

## Setup

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_URL defaults to http://localhost:8000
npm install
npm run dev                  # http://localhost:3000
```

Checks: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.

The browser calls the backend directly (`POST /api/v2/process-dictation`, `GET /health`), so the backend CORS origins must include `http://localhost:3000`.

## Features

- Recorder: real MediaRecorder capture with a live canvas waveform, timer, pause/resume, stop, discard, playback before sending, re-record; handles permission prompt, denied and unsupported states. "Type instead" text dictation.
- Backend status pill (polls `/health`). If the server is unreachable or the AI is not configured, **Demo mode** (a narrow local rule-based parser, clearly labelled) can be enabled from the banner or header toggle. Demo mode cannot transcribe audio.
- Editable medication cards (inline edit, confirm, remove, add manually), vitals grid with normal-range flags, symptoms, diagnoses, notes/plan/follow-up.
- "Needs review" banner when AI confidence is below 50% or the server returns warnings.
- Safety checks: allergy conflicts (direct and drug class, e.g. penicillin to amoxicillin) and duplicate drugs. Signing is blocked until every medication is confirmed and every alert acknowledged.
- Patients sidebar (search, add patient, waiting/drafting/signed), History (localStorage, search, read-only reopen, delete).
- FHIR R4 bundle is built in the browser from the current edited draft; inspector panel with copy/download. Exports: print prescription, FHIR JSON, copy transcript, copy summary.
- Light/dark theme (system default, header toggle), responsive (drawers below lg/xl), print stylesheet for the prescription.
- Data lives in `localStorage` on this device only. Every screen shows "AI-generated draft: clinician must verify".

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `R` | Start / stop recording (not while typing in a field) |
| `Esc` | Cancel recording / close dialog |
| `Ctrl/Cmd + Enter` | Sign the prescription (or process typed dictation) |
| `Ctrl/Cmd + K` | Focus patient search |
| `?` | Show shortcuts |

## Layout

`src/lib` holds types, API client, response normalisation, demo parser, safety checks, FHIR builder, zustand store and the recorder hook (unit tests next to them). `src/components` holds the UI.
