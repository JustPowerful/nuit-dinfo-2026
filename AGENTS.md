<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Project concept: The Tomorrow Archive

An interactive 3D museum, built with Three.js, of inventions from 2006 to 2046. Each gallery mixes **archived** objects (real inventions that already exist, `makingYear <= 2026`) with **projected** objects (plausible, grounded science fiction, `makingYear > 2026`). The tone is thoughtful, tactile and quietly science-fictional. Future objects should feel like the next step after a real one, not spectacle: solar glass after the smartphone, a Europa cryobot after the Mars rover.

### Experience

- The home page *is* the museum: a full-screen, **first-person** Three.js scene at eye level (1.62 m), with a compact heads-up display (HUD) layered over it. It is not a scrolling landing page, and there is no orbit camera.
- Three connected galleries (rooms), side by side and joined by doorways:
  1. **The Connected Age**, 2006–2015
  2. **The Intelligent Age**, 2016–2029
  3. **The Living Age**, 2030–2046
- Selectors: a gallery selector (one tab per room; keys `1`–`3`). It glides you there and highlights the room you are currently standing in.
  Also a year slider ("show objects made up to this year", with a TODAY mark), an era toggle (every / archived / projected) and a category dropdown built from the data.
- The galleries are glass-fronted and glass-roofed, set in space: a starfield, nebulae and a ringed planet are visible through the glass. Visitors can never leave the rooms.
- Visual grammar: archived objects sit still in glass vitrines. Projected objects float and turn slowly above a pulsing light ring. Objects that pass the filters but are later than the slider year appear as faint wireframe ghosts. Objects filtered out leave an empty plinth with a dimmed placard.
- Movement:
  - WASD or the arrow keys walk; Shift runs.
  - Drag (mouse or touch) to look around.
  - Click or tap the floor to walk there.
  - The mouse wheel changes the field of view.
  - Collisions use 2D rectangles (`solids`) for walls, the gaps between galleries, plinths and planters; only the doorways are open.
- Guided moves (room tabs, inspecting an object) glide along a path that arcs over the walls when crossing galleries.
- Guide mascot, **Chachou**: a terracotta voxel creature in a red Tunisian chachia. It rides along at the bottom right of the view, drawn on top of the scene so walls never hide it.
  - Clicking it (or the hidden, focusable "Ask Chachou" button) opens a chat backed by `app/api/agent/route.ts`.
  - When the agent decides to show something, the chat closes and the mascot drops to the floor and walks the gallery route. A "Follow me!" bubble shows the whole way, and it says "Follow me" with speech synthesis when it starts and when it stops to wait (visitor more than 3.4 m behind). Once the visitor reaches the spot, it opens that exhibit's card and climbs back to its corner.
  - It can explain the selected or nearest exhibit, explain itself, and answer questions.
- Inspecting: click an object to walk up to it, and a follow-spot lights it.
  - The inspector has prev/next (buttons or the `[` / `]` keys), and Escape closes it.
  - Walking more than about 5.5 m away closes it automatically.

### Data: `data/exhibits.json`

`{ "exhibits": Exhibit[] }`, where each exhibit is a plain, portable object:

| field | type | notes |
| --- | --- | --- |
| `id` | string | stable key, e.g. `exhibit-001`; also selects the procedural model |
| `title`, `description` | string | descriptions are factual for archived objects and plausible for projected ones |
| `category` | string | free text; the category selector is derived from the data |
| `makingYear` | number | decides the gallery (by year range) and archived vs. projected (`PRESENT_YEAR`) |
| `model3D` | string \| null | URL to a `.glb`/`.gltf`; when set, it is loaded and normalized onto the plinth, replacing the procedural model (which remains the fallback on error) |
| `image` | string \| null | shown in the inspector when set |

Do not add fields that the scene depends on. Anything presentational (gallery, era, layout) is derived from the existing fields, so the JSON can later be swapped for an API or CMS without changes.

### Code map

- `app/page.tsx`: server component. Loads the JSON and renders `<Museum>`.
- `app/collection.ts`: framework-free shared module. Holds the `Exhibit` type, `GALLERIES` (names, year ranges, colours), `PRESENT_YEAR`/`FIRST_YEAR`/`LAST_YEAR`, `galleryFor`, `isProjected` and `matchesFilters`. Change gallery boundaries here only.
- `app/exhibit-models.ts`: procedural Three.js models. `BUILDERS` is keyed by exhibit `id`, and there is a category-based `fallback` for unknown ids. Each builder draws on `y = 0` within about 1.2 × 1.6 × 1.2 units, using the shared `Palette` (textured PBR materials) and the `ModelKit` helpers (`add`, `child`, `animate`, `dynamic`).
  - Anything that moves on its own (rotors, arcs, floating parts) must be wrapped in `k.dynamic(...)` (the `spin` helper does it), because every other mesh is merged per material after building.
  - An animation that changes a material must `clone()` it first; palette materials are shared by every exhibit.
- `app/textures.ts`: cached, seeded canvas textures (parquet, terrazzo, plaster, metals, fabrics, screens, planets) with grayscale bump maps. Keep bump scales small (≈ .05–.4).
- `app/museum-scene.ts`: framework-free `createMuseum(root, …)` that returns a dispose function.
  - Builds the sky (twinkling star shader, nebulae, a ringed planet), the galleries (textured floors, plaster walls, glass front walls and roofs, doorways), lighting (hemisphere, a shadow-casting sun, per-room spot washes and accent lights, bloom), plinths, placards, vitrines and halos.
  - Loads `model3D` with GLTFLoader + DRACOLoader (decoder in `public/draco/`).
  - `mergeStatic` collapses static meshes by material to keep draw calls low; shadows render on demand (`shadowMap.needsUpdate`), so set it after changing what is visible.
  - Owns the first-person walker: collisions against `solids` (walls, glass fronts, plinths, planters; only doorways are open), guided routes through the doorways, and the pointer look/inspect/walk logic. It reports the current room and the first movement through callbacks.
- `app/museum.tsx`: client component. `MuseumScene` mounts `createMuseum` once per exhibit list and passes React state to it through refs synced in effects. `Museum` owns the HUD state: year, category, era, selection, current room, and `travel` requests (`{ room, n }`; bumping `n` triggers a glide). Room tabs and keys `1`–`3` pick a gallery.
- `app/mascot.ts`: framework-free `createMascot(host)`. It builds Chachou and runs its companion, drop and walk modes, the "Follow me" bubble and speech, the overlay pass (`renderOverlay`) and hit testing.
- `app/mascot-chat.tsx`: the chat panel (client). It posts `{ messages, context: { room, year, selectedId, nearestId } }` to `/api/agent` and passes any `{ type: "guide", id }` action to `Museum`. `Museum` then resets the filters if they hide the target, and bumps `SceneView.guide` (`{ id, n }`, the same pattern as `travel`).
- `app/api/agent/route.ts`: the POST route handler.
  - Uses Chat Completions (`openai` SDK), not the Responses API, so any OpenAI-compatible provider works (currently NVIDIA NIM). The system message holds the catalogue and the visitor's context. There are two tools, `show_exhibit(exhibit_id)` and `show_random_exhibit(year?, from_year?, to_year?, category?, era?)`, kept to plain JSON Schema for provider compatibility. The tools run on the server, and randomness is real (not left to the model). Markdown is stripped from replies.
  - Environment variables: `OPENAI_API_KEY` is required for AI answers. `OPENAI_BASE_URL` is optional (e.g. `https://integrate.api.nvidia.com/v1`; unset means api.openai.com). `OPENAI_MODEL` is optional and defaults to `gpt-5-mini`; a non-OpenAI provider needs its own model id, e.g. `nvidia/...`.
  - Without a key, or when the API fails, a keyword-based offline mode still guides ("surprise me", "show me X", "something from 2035"), explains exhibits, and introduces the mascot. The response then carries `offline: true`.
  - Put keys in `.env.local`, which is git-ignored. Never send the key to the client.
- `app/components/museum-loader.tsx`: the loading screen. It renders the interactive `CoffeeLoader` (`app/components/coffee-loader.tsx` and `coffee/`; the Litha coffee machine) with a museum progress card on top.
  - Progress comes from `SceneCallbacks.onLoad(progress, label)`. `createMuseum` reports: building, compiling shaders, GLTF download progress, and the first frame. It reaches 1 only when shaders are compiled, the first frame has rendered and the models are in, or after a 15 s cap so a slow model can't block entry.
  - It never skips itself: when ready, the visitor must press "Enter the museum" (focused automatically). The loader then fades out and unmounts to free its WebGL context.
  - `Museum` sets `SceneView.active` once the visitor enters; until then keys don't walk or switch rooms. `MuseumScene` starts building after a 450 ms delay so the loader paints first, because the build blocks the main thread.
- `app/slot-machine.ts`: "Tomorrow Jackpot", a framework-free American slot machine with three reels showing a 3×3 grid.
  - Each reel strip has 12 symbols, with a run of three 7s. The first jackpot (nine 7s) is staged but eventual: spin 1 teaches (Chachou explains the goal), then near-misses with two reels of 7s, a 35% chance from spin 2, and certain on spin 4.
  - That jackpot switches **coins** on (100 starter coins, held in `Museum` state, not persisted). After it, spins are free and random; each matching row or diagonal pays `PAYS` by symbol, and nine 7s pay `JACKPOT_PAY`. Every finished spin reports a `SlotResult` through `SceneCallbacks.onSlot`.
  - Also: lever, SPIN button, chasing marquee bulbs, coin burst (`InstancedMesh`) and a small WebAudio synth.
  - It stands in the Living Age's empty back-right corner, against the east wall. Clicking it walks the visitor up to it and spins.
- Secret room (`SECRET = GALLERIES.length` in `museum-scene.ts`): east of the last gallery, behind a vault door in its east wall.
  - The first jackpot opens it: the wheel turns, the door slides into the wall, the collision block is removed, and `SceneCallbacks.onUnlock` fires. `Museum` then shows a jackpot toast and adds a 4th room tab ("The Team", key `4`).
  - The room shows `public/team/team-photo.jpg` (the team photo, unlit so its colours stay true) under "Avengers assemble! The team behind the work". Keep the photo and the quote.
  - It is also the Avengers lounge: casino tables in front of the photo, played with the slot machine's coins (`app/casino-tables.ts` for the 3D tables, `app/casino-games.tsx` for the game panels).
    - American roulette (0 and 00): the panel picks the pocket, then bumps `SceneView.roulette` (`{ pocket, n }`) so the 3D wheel and ball land on it. Pays 1:1 outside bets, 17:1 on 0/00, 35:1 on a number.
    - Blackjack: four-deck shoe, pays 3:2, dealer stands on 17, double down allowed.
    - Clicking a table walks the visitor to it, then `SceneCallbacks.onCasino(game)` opens the panel. The coin counter shows in the HUD once coins are on.
  - `roomAt`/`nearestRoom`/`BOUNDS` include it, so routes and the room tab work there. Not a gallery: no exhibits, not in `GALLERIES`.
- `app/mascot-skins.ts`: Chachou's wardrobe. `SKINS` is the catalogue (classic is free; then Deal With It shades 50, Top Banana 120, Site Foreman hard hat 250, Grand Wizard hat and star wand 450, Black Tie tuxedo 700, Solid Gold 1200). `createSkins(parts)` builds every accessory hidden on the mascot and `apply(id)` shows one: headwear hides the chachia, gold swaps the clay material, the tuxedo blackens the arms, the wand rides in the right hand.
  - `app/wardrobe.tsx` is the shop, opened from the coin counter. `Museum` holds `skin` and the owned list (not persisted) and passes `SceneView.skin`; the scene calls `mascot.setSkin`, and Chachou says the skin's line.
- `app/mascot-voice.ts`: Chachou's WebAudio voice: `babble(text)` (a chirp per syllable), `giggle()`, `footstep()`. It's unlocked on the first user gesture (`armVoice`).
  - The mascot babbles when a bubble appears; repeated "Follow me!" refreshes are silent, and speech synthesis still says "Follow me". It pitter-patters while walking, and on hover it grows ×1.18 and says "Click me!".
  - The chat babbles each reply.
- `app/globals.css`: HUD styling and responsive layouts, at 850px and 560px.
- `app/layout.tsx`: site metadata and fonts.
- `public/models/ingenuity-mars-helicopter.glb`: NASA's Ingenuity model (credit "NASA/JPL-Caltech", from science.nasa.gov/3d-resources; no NASA endorsement implied), used by `exhibit-011`.

### Adding an exhibit

1. Append an object to `data/exhibits.json` with the next `id`.
2. Optionally add a builder under the same `id` in `app/exhibit-models.ts`. Without one, the category fallback is used.
3. Each room holds three objects per row, ordered by year. About 12 objects per room still fit; beyond that, enlarge the rooms (`ROOM_*` constants in `museum.tsx`). Keep at least about 1.3 m of walkway between plinths, so visitors can stand in front of each one.

### Conventions

- This repository uses Next.js 16.5.0. Before changing Next.js conventions or APIs, read the relevant installed documentation under `node_modules/next/dist/docs/`.
- Keep browser APIs, event handlers, state and Three.js in client components. Keep page composition and local data loading in server components.
- Three.js r187: use `THREE.Timer` (not `Clock`) and `PCFShadowMap` (`PCFSoftShadowMap` was removed). Import addons from `three/addons/...`.
- Dispose of geometries, materials and textures on unmount (`disposeTree`).
- Preserve the generated Next.js instruction blocks in this file; `next dev` restores them automatically.
