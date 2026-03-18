# MagicBedtime — Project Guide for Claude

## What This App Is

A children's storybook generator. A child enters their name, picks a character (Dragon, Fairy, Tiger, etc.), takes a photo of their face (paper doll style — their face replaces the character's face), picks an adventure destination, and receives a personalized animated page-flip storybook. Web-first, targeting a React Native iPad app in a later phase.

---

## Monorepo Structure

```
MagicBedtime/
├── packages/
│   ├── shared/     TypeScript types + Zod schemas (consumed by api and web)
│   ├── api/        Node.js/Express backend
│   └── web/        React + Vite frontend
├── docker-compose.yml   PostgreSQL 16 + Redis 7
├── package.json         npm workspaces root
└── CLAUDE.md            this file
```

### Key commands
```bash
npm install                  # install all workspaces
npm run dev                  # start API dev server (ts-node-dev, port 3000)
npm run dev:web              # start Vite frontend (port 5173, proxies /api to :3000)
npm run typecheck            # typecheck all workspaces
npm run db:migrate           # run Knex migrations
npm run db:seed              # seed initial content
npm run db:rollback          # rollback last migration batch
docker compose up -d         # start Postgres + Redis
```

### Shared package path alias
Both `packages/api` and `packages/web` import from `@magic-bedtime/shared` via a `paths` mapping in their `tsconfig.json` pointing to `../shared/src/index.ts`. The shared package does **not** need to be compiled for dev — `ts-node` and Vite resolve it from source directly.

---

## Tech Stack

| Concern | Choice |
|---|---|
| Frontend | React 18 + Vite + TypeScript |
| Styling | Tailwind CSS v3 (custom palette: primary purple, secondary pink, accent gold) |
| Routing | React Router v6 |
| State | Zustand |
| Data fetching | TanStack Query v5 |
| HTTP client | Axios |
| Backend | Node.js + Express |
| Database | PostgreSQL 16 via Knex |
| Background jobs | BullMQ + Redis |
| Image processing | sharp |
| Face detection | face-api.js (browser, live camera) + @tensorflow/tfjs-node (server, post-capture) |
| Auth | JWT + bcrypt (admin only) |
| Validation | Zod (schemas in packages/shared, shared between api and web) |
| Fonts | Fredoka One (display/headings) + Nunito (body) via Google Fonts |
| Animation | CSS offset-path Motion Path (character path), setInterval (2-frame pose), SMIL (SVG overlays), react-pageflip (page turn) |

---

## Database Schema (Knex migrations in packages/api/src/db/migrations/)

| Table | Purpose |
|---|---|
| `characters` | Character types; `face_void JSONB` stores `{ x, y, width, height, shape, rotation }` in 400×400 SVG coordinate space |
| `character_poses` | 2 SVG frames per pose per character; poses: `standing \| walking \| flying \| swimming \| dancing` |
| `destinations` | Adventure destinations |
| `story_templates` | Story arc templates |
| `story_pages` | Pages within a template; `animation_path JSONB` stores `{ d, duration_ms, timing }`; `narrative_template` is Handlebars with `{{childName}}`, `{{characterName}}`, `{{destinationName}}`, `{{pronoun}}`, `{{possessivePronoun}}`; optional `applies_to_gender/character/destination` for specificity filtering |
| `sessions` | One child's run; stores uploaded photo URLs, face landmarks, manual offset, status |
| `admin_users` | Single-role admin auth |

Sessions expire after 24 hours (GDPR/COPPA — delete photos + rows via cron).

### Seed data (packages/api/src/db/seeds/01_initial_content.ts)
- 6 characters: Dragon, Fairy, Tiger, Unicorn, Knight, Mermaid
- 4 destinations: Candy Kingdom, Under the Sea, Enchanted Forest, Mountain Cave
- 1 story template: "The Magic Potion Adventure" (6 pages)
- Admin user: `admin@magicbedtime.com` / `admin1234`

---

## API Design

All responses use `{ data: T, error: null }` on success and `{ data: null, error: { message, code? } }` on error.

### Public endpoints
```
GET  /api/v1/characters
GET  /api/v1/destinations
POST /api/v1/uploads/face                    multipart photo upload
POST /api/v1/uploads/face/:uploadId/adjust   apply manual offset
POST /api/v1/sessions                        create session + generate story
GET  /api/v1/sessions/:sessionId             poll status
GET  /api/v1/sessions/:sessionId/pages       get generated pages
```

### Admin endpoints (JWT Bearer)
```
POST /api/v1/admin/auth/login
GET  /api/v1/admin/auth/me
CRUD /api/v1/admin/characters + /:id/poses/:pose
CRUD /api/v1/admin/destinations
CRUD /api/v1/admin/story-templates
CRUD /api/v1/admin/story-templates/:templateId/pages
PATCH /api/v1/admin/story-templates/:templateId/pages/reorder
```

---

## Frontend Architecture

### Wizard flow (child-facing, route `/`)
```
WizardShell
├── Step1_NameGender       name input + boy/girl selector
├── Step2_CharacterSelect  character grid (API fetch)
├── Step3_FaceCapture      camera + overlay OR file upload; manual adjust modal
└── Step4_DestinationSelect destination grid → createSession → poll → navigate to storybook
```

### Storybook player (route `/storybook/:sessionId`) — Phase 3
```
StorybookPlayer
└── PageFlip (react-pageflip)
    └── BookPage
        ├── BackgroundSVG
        ├── AnimatedOverlay   inline SVG + SMIL
        ├── CharacterSprite   CSS offset-path + 2-frame setInterval + FaceCutout
        └── NarrativeText
```

### Admin panel (route `/admin`) — Phase 5
```
AdminShell
├── CharacterEditor      upload SVG frames, set face_void drag handles
├── DestinationEditor
├── StoryTemplateEditor
└── PageEditor           + PathDrawingCanvas (Fabric.js bezier pen tool)
```

### Zustand store (`packages/web/src/store/wizardStore.ts`)
Flat state: step, childName, gender, selectedCharacterId, selectedDestinationId, uploadId, processedFaceUrl, faceLandmarks, manualOffset, sessionId.

---

## Animation Model

### Character sprite
- **Path motion**: CSS `offset-path: path("…")` + `offset-distance` animated via WAAPI. The path `d` string is stored in `story_pages.animation_path.d` and used directly.
- **2-frame pose**: `setInterval` at `frame_duration_ms` alternates between `frame1_svg_url` and `frame2_svg_url` image sources. Deliberately simple — 100% React Native portable.
- **Face cutout**: child's photo PNG absolutely positioned over the character SVG using `face_void` coordinates. SVG assets never change per-session (CDN-cacheable).

### Animated page overlays
Self-contained inline SVG with SMIL `<animateTransform>` / `<animate>`. Admin uploads the SVG; it plays automatically when inserted into the DOM. No JS needed.

### Page flip
`react-pageflip` — CSS 3D perspective hardware-accelerated flip. For React Native, replaced with a swipe + `Animated` approximation; page content components are identical.

---

## Face Detection Pipeline (Phase 4)

1. **Live camera** (browser): `face-api.js` TinyFaceDetector runs on each video frame → renders guide overlay dots
2. **Post-capture** (server): `@tensorflow/tfjs-node` + `face-api.js` detects landmarks on the uploaded photo → returns `faceLandmarks` JSON
3. **Compositing**: `sharp` crops face bounding box, resizes to fit `face_void`, outputs alpha-masked PNG
4. **Manual adjust**: `POST /uploads/face/:uploadId/adjust` re-runs sharp with `manualOffset: { dx, dy, scale }`

---

## Phased Development Plan

### Phase 1 — Foundation ✅ COMPLETE
- npm workspaces monorepo, TypeScript project references, shared types + Zod schemas
- Docker Compose (PostgreSQL + Redis)
- All Knex migrations (7 tables)
- Seed data (characters, destinations, story template, admin user)
- Full Admin REST API (CRUD for all entities, JWT auth)
- Public read endpoints (`GET /characters`, `GET /destinations`)
- `storyGenerationService` — Handlebars rendering + page specificity filtering
- Stub `faceDetectionService` and `imageProcessingService`
- `POST /sessions`, `GET /sessions/:id`, `GET /sessions/:id/pages`

### Phase 2 — Wizard Frontend ✅ COMPLETE
- Vite + React + Tailwind + React Router + Zustand + TanStack Query
- API client layer (axios, unwraps `{ data, error }` envelope)
- All 4 wizard steps (name/gender, character select, face capture, destination select)
- `useCamera` hook (getUserMedia, capture to File)
- `Step3_ManualAdjust` with `@use-gesture/react` pan/pinch
- Session creation + polling until ready → navigate to storybook
- Child-friendly styling: Fredoka One headers, warm parchment background, large touch targets

### Phase 3 — Storybook Player
- `StorybookPlayer` + `react-pageflip` integration
- `BookPage` component (background SVG, animated overlay, narrative text)
- `CharacterSprite` — CSS Motion Path + 2-frame setInterval + FaceCutout overlay
- `AnimatedOverlay` — inline SVG SMIL
- `NarrativeText` — readable typography
- Connect `GET /sessions/:sessionId/pages` to the player

### Phase 4 — Face Detection & Compositing
- Integrate `@tensorflow/tfjs-node` + `face-api.js` into API
- `POST /uploads/face` — real landmark detection, returns `faceLandmarks`
- `sharp` pipeline: crop → resize → alpha-mask PNG to fit `face_void`
- `POST /uploads/face/:uploadId/adjust` — re-composite with manual offset
- Browser: `face-api.js` TinyFaceDetector on live video frames → guide overlay dots
- Auto-position character overlay on camera feed using detected face bounds

### Phase 5 — Admin Panel UI
- Login + JWT-protected admin routes
- `CharacterEditor` — upload Frame 1/2 SVGs per pose, visual `face_void` drag handles
- `DestinationEditor`, `StoryTemplateEditor`
- `PageEditor` — background/overlay SVG upload, narrative template editor, pose selector
- `PathDrawingCanvas` (Fabric.js) — bezier pen tool → exports SVG `d` string to DB, previews character animation on page background
- SVG uploads to S3/local storage

### Phase 6 — Polish & Production
- Replace polling with WebSocket push for session ready status
- Session expiry cron job (delete photos + rows after 24h)
- Performance: lazy-load TF model, preload next page assets during flip
- Error states: camera denied, face not detected, upload failure, session timeout
- Playwright E2E tests (full wizard → storybook flow)
- Production Docker image, env-based config, health check
- Responsive CSS targeting iPad landscape (1024px primary breakpoint)

### Phase 7 — React Native iPad App
- New `packages/native` workspace (Expo managed workflow)
- Import `packages/shared` types and `packages/web/src/api/` unchanged
- Replace `getUserMedia` → `expo-camera`
- Replace `face-api.js` browser → `expo-face-detector`
- Replace `react-pageflip` → swipe-based `Animated` + `react-native-reanimated`
- Replace inline SVG → `react-native-svg`
- Replace Tailwind → StyleSheet / NativeWind
- Submit to App Store as iPad-only app

---

## Critical Files Reference

| File | Purpose |
|---|---|
| `packages/shared/src/types/index.ts` | All TypeScript interfaces — source of truth for data shapes |
| `packages/shared/src/schemas/index.ts` | Zod schemas for all API request bodies |
| `packages/api/src/db/migrations/` | Database schema (run in order 001–007) |
| `packages/api/src/db/seeds/01_initial_content.ts` | Initial characters, destinations, story template, admin user |
| `packages/api/src/services/storyGenerationService.ts` | Handlebars rendering + page specificity scoring |
| `packages/api/src/services/faceDetectionService.ts` | Face detection stub → real implementation in Phase 4 |
| `packages/web/src/store/wizardStore.ts` | All wizard state (must remain React Native portable — no DOM) |
| `packages/web/src/hooks/useCamera.ts` | getUserMedia camera management |
| `packages/web/src/components/wizard/Step3_FaceCapture.tsx` | Camera + upload + overlay state machine |
| `packages/web/src/components/storybook/CharacterSprite.tsx` | Phase 3 — CSS Motion Path + 2-frame pose + FaceCutout |
| `packages/web/src/components/admin/PathDrawingCanvas.tsx` | Phase 5 — Fabric.js bezier path tool |

---

## React Native Portability Rules

These rules ensure the web app ports cleanly to React Native:

1. **No DOM APIs in hooks or stores** — `useCamera`, Zustand stores, and API clients must not use `document`, `window`, or DOM-specific APIs
2. **Business logic lives in hooks** — component files should be thin wrappers; logic goes in `src/hooks/`
3. **API client is pure axios** — no `FormData` browser assumptions; use explicit content-type headers
4. **SVG assets are URLs, never inline** — the API always returns `svg_url` strings; the client renders `<img src={url} />` (swaps to `<Image>` in RN)
5. **2-frame animation uses setInterval** — never CSS animations for the pose flip; keep it a plain JS timer
6. **Zustand stores import nothing from React DOM** — safe to import in React Native as-is
