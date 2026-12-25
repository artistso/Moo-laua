# Building the LAUA APK

The Capacitor Android project is already generated and tuned in `android/`
(app id `com.moolaua.laua`, `targetSdk 37`, landscape, hardware-accelerated).
This guide takes you from this repo to an installable APK on a Galaxy Tab
S10 Ultra / S12 Ultra. **You do not need a Mac** — Windows/Linux + Android
Studio is enough.

## 1. Prerequisites (one-time)

| Tool | Version | Notes |
|---|---|---|
| Node.js | **24 LTS** (≥24) | Capacitor 9's CLI requires it. `node -v` must show v24+. |
| JDK | 17 (21 also works) | Android Studio bundles one — if you install Studio, skip this. |
| Android Studio | latest stable | Provides the SDK (platform 37 / Android 17) and `adb`. |
| Android SDK | Platform 37 + Build-Tools | Install via Studio → SDK Manager, or `sdkmanager "platforms;android-37" "build-tools;37.0.0"`. |

No-device alternative: an emulator image for a 14.6" tablet (Pixel Tablet
class, landscape, 120 Hz if your machine allows) works for smoke tests.

## 2. Install & sync the web build

```bash
npm install          # installs @capacitor/core, android, cli (pinned in package-lock)
npm run cap:sync     # builds dist/ from index.html+css+js+icons, copies into the APK assets,
                     # then re-applies scripts/patch-android.mjs
```

`cap:sync` runs: `scripts/build-web.mjs` → `dist/` → `cap sync android` →
`android/app/src/main/assets/public/`. **Always re-run this after changing
anything under `js/`, `css/` or `index.html`** — the APK contains the synced
copy, not the repo files.

## 3. Debug APK (sideload to your Tab)

Fastest path — command line (uses the JDK from Android Studio if `JAVA_HOME`
is unset; set `JAVA_HOME` to your Studio JBR if Gradle complains):

```bash
npm run android:debug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Then copy it to the tablet and open it (allow "install from unknown sources"
for your Files app if prompted), or push it over adb:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell monkey -p com.moolaua.laua -c android.intent.category.LAUNCHER 1
```

Or open the project in Android Studio (`npm run cap:open`) and press **Run**
with your Tab selected — best for debugging WebView content (set
`webContentsDebuggingEnabled: true` is already in `capacitor.config.json`, so
`chrome://inspect` works while developing).

## 4. Release (signed, distributable) APK/AAB

1. Create a signing keystore once (keep it backed up — losing it means a new
   app id forever):
   ```bash
   keytool -genkeypair -v -keystore laua-release.keystore -alias laua \
     -keyalg RSA -keysize 2048 -validity 9125
   ```
2. In `android/app/build.gradle`, under `android.buildTypes.release` add:
   ```gradle
   signingConfigs { release { storeFile file('../../laua-release.keystore'); storePassword '…'; keyAlias 'laua'; keyPassword '…' } }
   buildTypes { release { signingConfig signingConfigs.release /* …existing lines… */ } }
   ```
   (Better: read passwords from env vars / `~/.gradle/gradle.properties` —
   never commit them. The keystore and passwords must stay out of git.)
3. Build:
   ```bash
   cd android && ./gradlew assembleRelease   # signed APK: app/build/outputs/apk/release/app-release.apk
   ./gradlew bundleRelease                   # AAB for Play: app/build/outputs/bundle/release/app-release.aab
   ```

## 5. What the patch script already did for the tablet

`scripts/patch-android.mjs` (runs on every `cap:sync`, idempotent) sets:

- `android:hardwareAccelerated="true"` + `android:largeHeap="true"` on the
  `<application>` — the WebView gets the GPU path and room for 2048² textures.
- `android:screenOrientation="landscape"` on MainActivity.
- `windowSoftInputMode="adjustPan"` (no keyboard in-game, but harmless).
- The template's `configChanges` (orientation/screenSize/density/uiMode…)
  stay intact, so rotating, folding keyboards, or DeX resizing **won't
  recreate the WebView and restart your run**. Auto-pause on hide is handled
  in-game regardless.

## 6. Verifying 120 Hz on the real hardware

1. On the Tab: Settings → Display → Screen refresh rate → **Adaptive/120 Hz**.
2. In LAUA: enable the perf overlay (◉ button or Settings → performance).
   Quality **Auto** should sit at 100% render scale with FPS ≈ panel rate.
   If a heavy scene dips it, adaptive resolution steps down (visible in
   "Render scale") and climbs back — that *is* the feature working.
3. The title-screen device badge shows detected CSS size, backing resolution
   and measured refresh — on an Ultra it should read ~2960×1848 backing and
   ~120 Hz. If it says 60 Hz, the panel refresh setting above is the culprit.

## Troubleshooting

- **`cap` says Node ≥24 required** → upgrade Node (nvm/ volta: `nvm install 24`).
- **Gradle: "JAVA_HOME is not set" / invalid signature** → point `JAVA_HOME`
  at Android Studio's bundled JBR (`…/Android Studio/jbr`) or any JDK 17+.
- **APK runs an old version of the game** → you forgot `npm run cap:sync`
  after editing `js/` (step 2). The APK never reads repo files directly.
- **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`** → uninstall the previous build
  signed with a different key: `adb uninstall com.moolaua.laua`.
- **S Pen hover does nothing in the WebView** on some One UI builds → hover
  aim is a progressive enhancement; pressure-touch firing works regardless.
  The mouse/test path covers desktop preview.

## Updating the game later

Edit `js/`, bump `versionName`/`versionCode` in `android/app/build.gradle`,
`npm run cap:sync`, rebuild. Icons: `python3 scripts/make_icons.py`
(regenerates web + Android densities), then `cap:sync` again.
