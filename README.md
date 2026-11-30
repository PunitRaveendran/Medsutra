# MedSutra

**Zero-Hallucination Clinical Equipment Troubleshooting for Rural Indian PHCs**  
Built for the **Scaler × Wispr Flow Hackathon**.

MedSutra captures tacit biomedical engineering knowledge spoken in Indian languages or code-switched speech (Hinglish, Tanglish, or **Wispr Flow** dictation), compiles and deterministically safety-validates it into structured fault trees, pre-translates approved steps across Indian languages, and guides rural Primary Health Centre (PHC) nurses step-by-step—with **zero generative LLM calls at runtime during field troubleshooting**.

---

## Core Architecture & Safety Guarantees

MedSutra separates **authoring-time LLM assistance** from **field-time deterministic execution** behind frozen TypeScript contracts (`src/types.ts` and `src/contracts.ts`):

1. **Deterministic Graph Validator (`src/engine/validate.ts`)**  
   Pure, synchronous DAG validation checks every compiled or edited `FaultTree` for:
   - `MISSING_SAFETY_LOCKOUT` — every `Check`, `Action`, or `Escalate` node must follow a `SafetyLockout` on *every* path from `root`
   - `MISSING_YES_BRANCH` / `MISSING_NO_BRANCH` — every `Check` requires both outcomes
   - `DANGLING_REF`, `CYCLE`, `UNREACHABLE` — structural DAG integrity
2. **Strict Number Fidelity (`src/engine/compile.ts` & `src/engine/numbers.ts`)**  
   `NumberFidelityError` rejects any numeric value or threshold (e.g., `20 PSI`, `15 min`, `10 LPM`) in an LLM-generated tree or patch that was not spoken by the biomedical engineer (supporting ASCII digits, 9 Indic digit scripts, and English/Hindi number words).
3. **Zero Generative Runtime in PHC Field Mode (`src/app/field/FieldMode.tsx`)**  
   Every safety lockout, check prompt, and action shown to a nurse comes exclusively from BME-verified, pre-translated `i18n` nodes (`src/engine/verify.ts` or seeded `src/fixtures/seedTrees.ts`) or static UI strings (`src/app/strings.ts`). The only LLM call during Field Mode is an optional closed-set classifier (`matchSymptom` Stage 2) returning a verified `tree_id` or `'NONE'`.
4. **Nurse Kiosk / BME PIN Role Lock (`api/auth.ts` & `src/app/store.ts`)**  
   Defaults to **Nurse Kiosk (Field Only)** so PHC nurses can immediately troubleshoot equipment without a login wall, while **BME Capture Mode** (authoring, publishing, deleting Knowledge Base guides, or resetting demo data) is gated behind server-verified PIN authentication (`POST /api/auth`, rate-limited, default demo PIN `2468` via `BME_ACCESS_PIN`). Unlocked authoring sessions stamp `Approved by <EngineerID>` metadata onto published guides and include a **Lock Kiosk** toggle.
5. **Audio Gate & Mandatory Number Readback (`src/engine/gate.ts`)**  
   Every microphone transcript passes through deterministic gating (`MIN_CONFIDENCE = 0.75`, `MAX_NOISE_DB = -25`):
   - `EMPTY` / `NOISE` / `LOW_CONFIDENCE` → triggers a localized reprompt without advancing steps.
   - `NUMBER_NEEDS_CONFIRM` → any number spoken over the mic triggers a large-type readback confirmation (`YES` / `NO`) before proceeding.

---

## Two-Mode Workflow + Mobile Home

### 1. Mobile Voice Entry (`src/mobile/MobileHome.tsx`)
Phone-first landing view (default on native Capacitor Android, accessible anytime via **Mobile Home**) with language chips (`Hindi`, `Hinglish`, `Tamil`, `Tanglish`), one-tap push-to-record, editable transcript box, and direct routing into **PHC Field Mode** or **BME Capture Mode**.

### 2. BME Capture Mode (`src/app/capture/CaptureMode.tsx`)
State machine: `IDLE → COMPILING → REVIEW_GAPS → (ASK_GAP ↔ ANSWERING → RECORD_CLIP) → READY_TO_VERIFY → VERIFYING → VERIFIED`

1. **Dictate or Use Wispr Flow (Primary)**: A biomedical engineer dictates directly into the autofocused **Wispr Flow Primary** box (`#wispr-flow-input`), toggles **Use Mic (Whisper / Browser)** as secondary fallback, or tests with built-in Hinglish/Tanglish samples (`src/fixtures/samples.ts`).
2. **Draft Compilation & Visual Gap Detection**: `compileTranscript()` produces a draft `FaultTree` without inventing unstated safety steps. `<FaultGraph />` (`@xyflow/react` + `dagre`) renders the DAG with **pulsing red `?` ghost nodes** for each gap, interactive node inspection, and a `SPOKEN INPUT` transcript bar above the graph.
3. **Single-Gap Resolution + 4s Nurse Clips**: `gapToQuestion()` asks one gap at a time; `applyAnswer()` patches only the missing node/pointers. After adding a node, the BME can record an optional **4-second voice clip** (`"Now say it in 4 seconds for the nurse"`) stored in IndexedDB.
4. **Verify & Publish**: Once `validate(tree)` returns `[]`, **Verify & Publish** calls `verifyTree()` to batch-translate approved prompts, verifies numeric preservation, locks all nodes green, and saves the tree to the local Knowledge Base.

### 3. PHC Field Mode (`src/app/field/FieldMode.tsx`)
State machine: `IDLE → LISTENING → GATING → (CONFIRM_NUMBER | REPROMPT) → MATCHING → (NO_GUIDE | SAFETY) → CHECK → (ACTION | CHECK | ESCALATE) → TICKET`

1. **Report Alarm**: Nurse speaks (or uses Wispr Flow / sample buttons). `detectLangFromText()` identifies the language via Unicode script blocks or Hinglish/Tanglish markers (prompting `<LangPicker />` if ambiguous). Switching `<LangPicker />` updates the Field UI and device guides immediately across all 12 supported languages.
2. **Match Verified Guide**: `matchSymptom()` runs Stage 1 deterministic synonym + numeric scoring (e.g., `< 82%` implies low purity) and falls back to Stage 2 closed-list classification if needed.
3. **Mandatory Safety Lockout**: Red emergency banner speaks and displays the lockout; the nurse must say `"Done"` (multilingual `classifyYesNoDone`) or tap **Done**—no skip option exists.
4. **Step-by-Step Triage & Ticket**: Nurse answers `Check` cards (`>= 80px` **YES** / **NO** buttons, plus **Play Engineer's Voice** when a 4s clip is attached) → reaches a green **Action** card (`Fixed` / `Still not working`) or red **Hard Safety Stop** (`Escalate`).
5. **BMMP Maintenance Ticket (`src/app/field/TicketView.tsx`)**: Generates an English-only structured dispatch card (`BMMP-YYYYMMDD-XXXX`) with auto-extracted editable **Ward**, ruled-out checks, suspected spare part, and **Copy text**, **Share**, **Download .txt**, and **Tickets** history drawer.

---

## Voice Processing, Wispr Flow & 12 Indian Languages

- **Supported `LangCode`s (12)**: `en` (English), `hi` (हिन्दी), `ta` (தமிழ்), `te` (తెలుగు), `bn` (বাংলা), `mr` (मराठी), `gu` (ગુજરાતી), `kn` (ಕನ್ನಡ), `ml` (മലയാളം), `pa` (ਪੰਜਾਬੀ), `or` (ଓଡ଼ିଆ), `ur` (اردو). All 12 have full static Field UI translations (`src/app/strings.ts`) and pre-translated steps across all seeded device guides.
- **Push-to-Talk & Adaptive STT Routing (`src/voice/stt.ts`, `src/speech/`)**:
  - Web browsers use Web Speech API (`SpeechRecognition || webkitSpeechRecognition`) with `interimResults = true`, `maxAlternatives = 3`, and `listenTyped()` for Wispr Flow/typed inputs.
  - Native Android / Whisper mode routes through `nativeStt.ts` or `whisperStt.ts` → `/api/stt` (with ISO language hints for all 12 languages).
- **Wispr Flow Primary Integration (`src/voice/components/PushToTalk.tsx`)**: **Wispr Flow** is the primary input by default—an autofocused `#wispr-flow-input` textarea with `Ctrl/Cmd + Enter` submit support so OS-level or mobile keyboard Wispr Flow dictation flows straight into Capture or Field triage, with **Use Mic (Whisper / Browser)** available as a secondary toggle.
- **Pre-Roll Noise Meter (`src/voice/noise.ts`)**: Measures 300ms ambient RMS dBFS via `getUserMedia` + `AudioContext` + `AnalyserNode` *before* starting `SpeechRecognition`, then releases the stream so Android Chrome does not drop recognition (`NOISE_QUIET_DB = -45`, `NOISE_LOUD_DB = -25`).
- **4-Second Clips (`src/voice/clips.ts`)**: Records `audio/webm` (falling back to `audio/mp4`) via `MediaRecorder`, stops at `4000ms`, and persists `Blob`s in IndexedDB (`idb-keyval`) under `clip:<uuid>`.
- **Multilingual TTS (`src/voice/tts.ts`, `src/speech/nativeTts.ts`)**: Loads OS/browser voices (`voiceschanged`), prefers `Google` voices matching `BCP47[lang]`, splits utterances `> 180` chars, speaks at `rate = 0.95`, and returns `{ spoken: false, reason: 'NO_VOICE' }` rather than falling back to English audio. On Windows Desktop browsers, only OS-installed speech packs (typically `en` & `hi`) show `YES`; Android devices natively supply regional Indian voices, and **4-Second Engineer Clips** provide offline regional audio fallback anywhere.
- **Diagnostics (`/voice-lab`)**: Dedicated test page (`src/pages/VoiceLab.tsx`) for STT JSON inspection, ambient noise meter, 4s IndexedDB clip recording/playback, per-language TTS voice coverage, and `/api/stt` Whisper testing.

---

## Pre-Loaded Offline Knowledge Base (`5` Verified Guides)

First load (and versioned demo upgrades in `src/app/store.ts`) seeds **5 DAG-verified, 12-language fault trees** in `localStorage` (`medsutra.trees.v1`) from `src/fixtures/seedTrees.ts`:

1. **`OC-10LPM`** — *10 LPM Oxygen Concentrator* (`ft_oc10lpm_low_purity`)
2. **`SUCT-01`** — *Electric Vacuum Suction Pump* (`ft_suction_no_vacuum`)
3. **`POX-SPO2`** — *Pulse Oximeter (SpO2 Monitor)* (`ft_pulseox_no_reading`)
4. **`AUTOCLAVE-22L`** — *Tabletop Steam Autoclave (22L)* (`ft_autoclave_low_pressure`)
5. **`NEB-COMP`** — *Compressor Piston Nebulizer* (`ft_nebulizer_no_mist`)

- **Maintenance Ticket Store (`medsutra.tickets.v1`)**: Persists generated BMMP tickets locally.
- **Audio Clips Store**: Persisted in browser IndexedDB (`idb-keyval`).
- **Deterministic Offline Replay Fallback (`src/engine/offline.ts`)**: If `/api/llm` fails, returns `503`/`504`, or is offline, sample Hinglish/Tanglish capture and verification flows resolve deterministically from `tests/fixtures/llm/*.json` and show an **`offline replay`** badge.

---

## Project Structure

```text
medsutra/
├── api/
│   ├── auth.ts                        # Server-side RBAC PIN check for BME Capture (GET health, POST verify)
│   ├── auth.test.ts
│   ├── llm.ts                         # Vercel/Vite OpenAI-compatible chat proxy (GET health, POST chat)
│   ├── llm.test.ts
│   ├── stt.ts                         # Whisper STT serverless proxy (/api/stt, 12 language codes)
│   └── stt.test.ts
├── src/
│   ├── types.ts                       # Frozen data contracts (LangCode, FTNode, FaultTree, Gap, Ticket, etc.)
│   ├── contracts.ts                   # Frozen VoiceAPI & EngineAPI interfaces
│   ├── schema.ts                      # Zod schemas derived from types.ts
│   ├── main.tsx                       # App entrypoint
│   ├── index.css                      # Tailwind base + mic ripple animation
│   ├── config/
│   │   └── api.ts                     # Remote/relative API URL + X-App-Key helper for web & Capacitor APK
│   ├── app/
│   │   ├── App.tsx                    # Clinical shell, mode tabs, LangPicker, /voice-lab & Mobile Home routes
│   │   ├── store.ts                   # Versioned localStorage persistence (trees, tickets, tab, lang)
│   │   ├── strings.ts                 # Static clinical UI strings across all 12 Indian languages
│   │   ├── yesno.ts                   # Multilingual YES / NO / DONE classifier
│   │   ├── yesno.test.ts
│   │   ├── capture/
│   │   │   └── CaptureMode.tsx        # BME Capture state machine + Knowledge Base drawer
│   │   └── field/
│   │       ├── FieldMode.tsx          # PHC Field state machine + 4-step progress strip
│   │       └── TicketView.tsx         # Official BMMP Maintenance Ticket card + copy/share/.txt
│   ├── mobile/
│   │   ├── MobileHome.tsx             # Phone-first voice triage & capture launcher
│   │   ├── MobileHome.test.tsx
│   │   └── components/                # LanguageChips, ModeButtons, RecordButton, TranscriptBox
│   ├── speech/
│   │   ├── index.ts                   # Web / Capacitor Native / Whisper STT & TTS router
│   │   ├── types.ts                   # LangChip & locale mappings
│   │   ├── webStt.ts / nativeStt.ts / whisperStt.ts / nativeTts.ts
│   │   └── *.test.ts
│   ├── components/
│   │   └── FaultGraph.tsx             # @xyflow/react + dagre DAG renderer, ghost nodes & node inspector
│   ├── engine/
│   │   ├── index.ts                   # EngineAPI export
│   │   ├── llm.ts / prompts.ts / compile.ts / validate.ts / gaps.ts
│   │   ├── verify.ts / match.ts / numbers.ts / gate.ts / ticket.ts / offline.ts
│   │   └── *.test.ts
│   ├── fixtures/
│   │   ├── o2_low_purity.json         # Seeded OC-10LPM guide (12 languages)
│   │   ├── seedTrees.ts               # All 5 seeded verified guides (12 languages)
│   │   ├── o2_low_purity.test.ts / seedTrees.test.ts
│   │   └── samples.ts                 # Hinglish/Tanglish BME & Tamil/Hindi nurse demo scripts
│   ├── pages/
│   │   └── VoiceLab.tsx               # /voice-lab diagnostics page
│   └── voice/
│       ├── index.ts                   # VoiceAPI export
│       ├── stt.ts / noise.ts / clips.ts / tts.ts / lang.ts
│       └── components/                # PushToTalk, NoiseMeter, LangPicker
├── tests/
│   ├── e2e/medsutra.spec.ts           # Playwright E2E suite (12 tests)
│   └── fixtures/llm/*.json            # Deterministic offline replay payloads
├── .dockerignore
├── .env.example
├── capacitor.config.ts
├── docker-compose.yml                 # One-command zero-key Docker startup (port 5173)
├── Dockerfile
├── package.json
├── playwright.config.ts
├── tailwind.config.js
├── tsconfig.json
├── vercel.json
├── vite.config.ts                     # Mounts /api/llm & /api/stt automatically in npm run dev
└── vitest.config.ts
```

---

## Quick Start with Docker (Zero Secret Keys Required)

Start the entire app (frontend + `/api/llm`, `/api/stt`, `/api/auth`) with one command—no `.env` file or API keys needed:

```bash
docker compose up --build
```

Open **`http://localhost:5173`**.
- **PHC Field Mode** loads immediately with all 5 pre-verified device guides across 12 Indian languages (**\$0 AI cost, 100% offline-ready**).
- If `LLM_API_KEY` is not set, custom BME Studio compilations return a clear `"LLM_API_KEY is not configured on the server"` notice, while built-in sample flows use deterministic offline replay.

---

## Dependencies, Cost Control & Fallback Architecture

| Layer | What MedSutra Uses | If Costly or Unavailable (Fallback) |
| --- | --- | --- |
| **Voice Input (Primary)** | **Wispr Flow** (`#wispr-flow-input` primary box) | Zero lock-in: users can type directly or switch to secondary **Use Mic** |
| **Voice Input (Secondary)** | **Groq Whisper** (`whisper-large-v3-turbo`) + **Browser / Android Native STT** | OpenAI-compatible env swap (or self-hosted Whisper); Android native STT runs offline at \$0 |
| **AI Authoring (BME Only)** | **Groq LLM** (`openai/gpt-oss-120b`) via `/api/llm` | Provider-agnostic (swap model/Ollama in 3 env vars); auto-retries `429` rate limits + offline replay fallback |
| **Field Execution (Nurses)** | **Deterministic DAG Engine + IndexedDB** (Zero LLM runtime) | **\$0 per nurse session** — works 100% offline even if all AI APIs are down |
| **Audio & Hosting** | **OS TTS + 4s Local Engineer Clips** • **Vercel + Capacitor APK** | Local IndexedDB clips work without OS voice packs; standard Node/Vite bundle runs anywhere |

---

## Environment Variables & Setup

Create `.env` from `.env.example`:

### Option A — Groq (Recommended Fast Free/Production Tier)

```env
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=gsk_your_groq_key_here
LLM_MODEL=openai/gpt-oss-120b

WHISPER_BASE_URL=https://api.groq.com/openai/v1
WHISPER_API_KEY=
WHISPER_MODEL=whisper-large-v3-turbo

APP_SECRET_KEY=
BME_ACCESS_PIN=2468
```

*(Note: when `WHISPER_API_KEY` is blank, `/api/stt` reuses `LLM_API_KEY`. Use a model enabled on your Groq organization—e.g., `openai/gpt-oss-120b` or `openai/gpt-oss-20b`.)*

### Option B — OpenAI / OpenAI-Compatible Provider

```env
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=sk_your_key_here
LLM_MODEL=gpt-4o-mini

WHISPER_BASE_URL=https://api.openai.com/v1
WHISPER_API_KEY=
WHISPER_MODEL=whisper-1
```

`LLM_API_KEY` and `WHISPER_API_KEY` stay strictly server-side in `api/llm.ts` and `api/stt.ts`.

### Install & Run Locally

```bash
npm install
npm run dev
```

`vite.config.ts` mounts `/api/llm` and `/api/stt` automatically during `npm run dev` using variables from `.env`.

---

## Deployment & Android Phone APK

1. **Deploy Web + Serverless Backend to Vercel**:
   - Push/deploy with Vercel (`vercel` or GitHub integration; `vercel.json` is pre-configured).
   - Add `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`, `WHISPER_BASE_URL`, and `WHISPER_MODEL` in **Vercel Project → Settings → Environment Variables**.
   - Opening the deployed `https://...vercel.app` URL on any mobile browser unlocks live microphone APIs (`getUserMedia` / `SpeechRecognition`) that browsers block over plain `http://` LAN IPs.
2. **Build Native Android APK (Capacitor)**:
   - Set `VITE_API_BASE_URL=https://your-app.vercel.app` in `.env` before building.
   - Run `npm run build`, then `npx cap add android` (first time) and `npx cap sync android`, and open Android Studio (`npx cap open android`) to build the APK.

---

## Testing & Verification

| Check | Command | Coverage |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | Strict typecheck across `src`, `api`, and `tests` |
| Unit Tests | `npx vitest run` | 17 test files, 74 tests (`validate`, `numbers`, `gate`, `match`, `ticket`, `lang`, `yesno`, `pipeline`, `seedTrees`, `MobileHome`, `speech`, `api/llm`, `api/stt`, `api/auth`) |
| Production Build | `npm run build` | `tsc -b && vite build` → `dist/` |
| E2E Suite | `npx playwright test --reporter=list` | 12 tests: Field Mode (5 cases), Capture → Field loop, offline replay, `360px` zero-overflow, `/api/llm` + `/api/stt` + `/api/auth` health, Mobile Home routing, Malayalam UI + 5-guide KB, RBAC Nurse Kiosk → BME PIN unlock |
