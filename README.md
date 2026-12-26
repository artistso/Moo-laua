# LAUA — Legends of the Azure Luau

**A 120 Hz tropical arena twin-stick game built for the Galaxy Tab S10 Ultra & Tab S12 Ultra, wrapped into an APK with Capacitor.**

Moo the cow is hosting the island's biggest luau — but storm spirits, coconut crabs and one extremely dramatic crab king want to crash it. Hold the beach through escalating waves, stack luau upgrades, and unleash the Sun Special.

![icon](icons/icon-192.png)

## Target hardware

|  | Galaxy Tab S10 Ultra | Galaxy Tab S12 Ultra |
|---|---|---|
| Display | 14.6" Dynamic AMOLED 2X, 2960×1848, 120 Hz, HDR10+ | 14.6" Dynamic AMOLED 2X, 2960×1848, 120 Hz, HDR10+ |
| Chip | MediaTek Dimensity 9300+ / Immortalis-G720 MC12 | MediaTek Dimensity 9500 / Mali-G1-Ultra MC12 |
| RAM | 12 / 16 GB | 12 / 16 GB |
| OS at launch | Android 14 | Android 17 |

Both tablets share the same 16:10 panel, so LAUA is designed landscape-first around it: HUD clusters sit left/right of the top-center notch (safe-area aware), the minimap lives top-right, and quality **Auto** starts at native resolution and adapts only if frame time slips.

## Also inside: Dice Milk 🥛

**A RimWorld-style colony-survival sim** (`dice-milk.html`, linked from the LAUA title screen), sharing the same zero-dependency WebGL/Capacitor pipeline and the same APK.

Colonists are stranded on a procedurally generated frontier planet in a distant-future-past where nothing outruns light and societies sit anywhere from Neolithic to machine-god. Direct them indirectly: set job priorities, order chopping/farming/hunting/building, and draft them for combat behind cover. Feed, rest, clothe and entertain them or watch the mood meter (and the fire-starting) spiral. Tame grazers, boars — and the cats Sonshine & Orbit — who follow, haul and breed.

- **3 scenarios** (Crashlanded ×3, Tribal ×5, Rich Explorers ×2), **3 storytellers** (Sister Cassandra's classic tension curve, Monica Meadows' gentle downtime, Randy Ramble's pure chaos), **7 difficulties** incl. fully custom, and **Commitment permadeath** vs reload-anytime saves.
- **Research tree** from Planting to Shipbuilding/Astrogation; electricity, turrets, hospitals, tailoring.
- **Events**: raids, traders (buy Hotfudge map pieces!), wanderer rescues, meteor debris, disease, cold snaps, volcanic winters, gifts, wildfire.
- **Five endings**: build & defend your own spaceship through a 15-day startup · repair a broken ship with the help of a friendly cookie · host the High Stellarch of the Dunkening for 3 days · sell/compile map pieces for the HOTFUDGE AI and defend the upload · wake Lloyd at the southern monolith and hold the crater.

Run it with `npm run dev`, then open `http://localhost:8080/dice-milk.html`.

## Play it

### Instant (desktop or tablet browser)

```bash
npm install   # only needed for the APK tooling; the game itself has zero deps
npm run dev   # http://localhost:8080  (binds 0.0.0.0 — open from your tablet on LAN)
```

### Controls

| Action | Touch | S Pen | Mouse + keyboard | Gamepad |
|---|---|---|---|---|
| Move | Left-thumb stick (dynamic origin) | — | WASD / arrows | Left stick |
| Aim & fire | Right-thumb stick | Hover aims; touch fires | Mouse aim, hold click | Right stick |
| Charged shot | — | **Pressure = damage + poi size** | — | — |
| Dash (i-frames) | DASH button | DASH button | Shift / K | A / RB |
| Sun Special | ☀ button (when full) | ☀ button | E / L | X / Y / LB |
| Pause | ❚❚ button | | P / Esc | |
| Upgrade pick | Tap card | Tap card | 1 / 2 / 3 | |

Other shortcuts: `M` mute, `F` fullscreen, `Enter` start/restart.

### The loop

- **Waves** escalate crab → spirit → roller compositions; every 5th wave is **King Coconut** (radial bursts, telegraphed charges, enrage summons).
- **Combo multiplier** up to ×8 for chaining kills inside 3 s windows.
- **Between waves** pick 1 of 3 upgrades (Twin Poi, Piercing Pineapple, Sun-Fired Soul…) and optionally spend coconuts (the brown-dot counter in the HUD) on a heal.
- **Day cycle**: each wave shifts the palette — morning → noon → golden hour → dusk → torch-lit night — driven by a custom water shader and a global light tint.
- **Sun Special**: a 470-unit nova ring + slow-mo when the meter fills.

## Performance architecture (the "push it as far as possible" part)

- **Custom WebGL sprite-batch renderer** (`js/renderer.js`): every entity, particle and damage glyph is a quad in one atlas texture, batched into a handful of draw calls per frame. WebGL2 preferred, WebGL1 + Canvas2D fallbacks included.
- **Procedural everything**: all sprites (Moo, crabs, spirits, palms, bosses…) are drawn in code into a 2048² atlas at boot (`js/sprites.js`) — zero image assets, infinitely scalable, tiny APK.
- **Animated water shader** fullscreen pass (swell bands, sun-glint sparkle) under a single-quads island.
- **Object pools** for bullets/enemies/particles/floaters — no hot-loop allocation; swap-remove alive lists.
- **Adaptive resolution (Auto quality)**: FPS monitor steps render scale 100% → 50% and back to hold the target refresh; particle budget scales with it. Toggle the ◉ perf overlay in-game to watch it hunt (shows FPS, ms, scale, backing res, sprite count, GPU string).
- **120 Hz loop**: rAF-driven with clamped dt, display-refresh detection caps the target at what the panel actually runs.
- **Tablet niceties**: wake-lock while playing, auto-pause on hide, fullscreen, safe-area/notch-aware HUD, ≥48 px touch targets, huge action buttons.
- **Procedural audio** (`js/audio.js`): a ukulele-pluck music sequencer (C–G–Am–F) that intensifies per wave, plus fully synthesized SFX through a compressor — made for those quad speakers.
- **Minimap** on the big screen (top-right, ~11 Hz canvas redraws).

Settings screen: quality (Auto/Ultra/High/Balanced), target fps (120/90/60/30), adaptive resolution, shake/flashes, perf overlay, music/SFX volume — persisted in `localStorage`.

## APK (Capacitor → Android)

The Android project is **already scaffolded** in `android/` (app id `com.moolaua.laua`, target SDK 37, landscape-locked, hardware-accelerated, large-heap, WebView kept alive across DeX/resize — see `scripts/patch-android.mjs`). Full step-by-step: **[docs/APK_BUILD.md](docs/APK_BUILD.md)**. Short version:

```bash
npm install                 # Node 24 LTS + JDK 17 + Android SDK 37 (Android Studio easiest)
npm run cap:sync            # rebuild dist/ and sync WebView assets
npm run android:debug       # → android/app/build/outputs/apk/debug/app-debug.apk
# or: npm run cap:open      # open in Android Studio and hit Run
```

> The sandbox this was built in has no JDK/Android SDK, so the `.apk` binary itself is produced by the command above on your machine — everything it needs is committed and pre-synced.

## Project structure

```
index.html          shell + HUD/menus (DOM stays crisp at native res)
css/main.css        tablet-first UI, safe areas, big targets
js/main.js          boot, device profiling, adaptive quality, main loop
js/game.js          waves, combat, bosses, upgrades, camera, minimap
js/renderer.js      WebGL batch renderer + water shader (+ fallbacks)
js/sprites.js       procedural atlas art + island ground texture
js/input.js         multi-touch sticks, mouse, S Pen (hover+pressure), keys, gamepad
js/audio.js         procedural music sequencer + synthesized SFX
js/ui.js            screens, HUD caching, banners, upgrade cards
scripts/serve.mjs   zero-dep dev server · build-web.mjs → dist/ for Capacitor
scripts/make_icons.py  icon generator (web + Android densities)
scripts/patch-android.mjs  landscape/120Hz tuning for the generated project
android/            Capacitor Android project (pre-generated & patched)
docs/APK_BUILD.md   the full APK walkthrough
```

## Roadmap ideas (where this goes next)

- Native shell (Godot/Unity) or Vulkan WebGPU renderer if we want HDR10+ output and console-grade post FX on the Dimensity 9500.
- Cloud saves / leaderboards, daily luau seeds, co-op (that's what the 14.6" screen deserves).
- Fingerprint-unlock profiles, DeX mouse-and-keyboard mode polish, S Pen button (`eraser` pointer event) as a secondary special.

Built with zero runtime dependencies. Moo insists the feast was worth it.
