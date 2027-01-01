# SaTa Rush

SaTa Rush is a 3D racing game for Windows and Android with customizable cars, multiple tracks and LAN multiplayer. The Windows edition runs in Electron. The Android edition runs in a WebView with touch controls.

## Quick desktop preview

With Node.js 24 installed, run these commands from the repository root. The preview uses the bundled server and works without installing Electron.

```sh
cd windows
npm run preview
```

Open the local URL it prints in a WebGL 2 browser. Press Ctrl+C in the terminal to stop. Full desktop LAN hosting and the native window require Electron.

## Project layout

Open the entire folder in VS Code or open `android` in Android Studio.

| Edition | Game files | Platform code |
| --- | --- | --- |
| Android 3.9.2 | `android/app/src/main/assets/` | `android/app/src/main/java/com/satarush/racing/` |
| Windows 4.0.0 | `windows/resources/app/game/` | `windows/resources/app/` |

The Android welcome screen says **Saad's Game**. Edit the welcome section of the Android `index.html` to change that text. The app label is in `android/app/src/main/AndroidManifest.xml`. Windows retains its own original welcome screen. The games have independent copies of their scripts and assets. Change both copies if you want a shared feature, keeping their different import paths and control layouts.

Git ignores the installed Windows copy at `SaTaRush/`, generated builds, local SDK settings and signing keys. Keep the Gradle wrapper, npm lockfile and bundled game assets under version control.

## Windows app

Run these commands inside `windows` with Node.js 24 on Windows.

```sh
npm ci
npm start
```

Close the game and run `npm run build` to create `dist/SaTa Rush/` using Electron 45.8.2. Keep the whole output folder together. The first Electron launch needs network access to fetch the runtime. If you already extracted the 3.9 Windows release, you can build offline with Node.js alone. Supply the folder that contains the original executable.

```powershell
node portable.cjs "C:\Games\SaTa Rush 3.9"
```

Use a clean, trusted copy of the extracted game as the runtime. The script copies it into the output directory and installs the edited app files. Move your previous output aside before rebuilding. See `Portable-guide.txt` for controls and LAN setup.

### Mac app

On a Mac, run these inside `windows`. The result is `dist/SaTa Rush.app`, which you can move to Applications. It can host and join LAN races, and it runs on the kind of Mac it was built on (Apple chip or Intel).

```sh
npm ci
npm run build:mac
```

### Releases

Merging a change to `windows/` into `main` publishes a GitHub release with the Windows ZIP (`.github/workflows/release.yml`). It runs the tests, builds the app and opens it once first. Pull requests run the same checks without releasing.

The release takes the version in `windows/package.json`. If that one is already out, it takes the last release plus one: 4.0.0, 4.0.1, 4.0.2. For a bigger step, raise the version in your pull request with `npm version 4.1.0 --no-git-tag-version`, run inside `windows`.

## Android build

Install a JDK (17 or 21), Android SDK Platform 35 and Android SDK Build Tools 35.0.0. Use a current WebView with WebGL 2 on an Android 8+ device. The game ships with local models, scripts and Java runtime dependencies. Run the following inside `android`.

### Direct SDK build

The tested path uses Python 3.10+ and has no Python package dependencies. Set ANDROID_HOME to your own SDK location and put the JDK's bin directory on PATH. A typical PowerShell setup is below.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
python build_debug.py
```

On Linux or macOS with ANDROID_HOME set, run `python3 build_debug.py`. The script compiles Java, packages resources, signs the debug APK and verifies each bundled game file. The result is `build/SaTa-Rush-debug.apk`.

### Android Studio

Open `android` as a Gradle project. Sync with a JDK 17 or 21 Gradle runtime and run the app module. Alternatively run `.\gradlew.bat :app:assembleDebug` on Windows or `./gradlew :app:assembleDebug` on Linux or macOS. This route requires network access on the first build for Gradle 8.9 and the Android Gradle plugin 8.7.3. Output goes to `app/build/outputs/apk/debug/app-debug.apk`. If dependency resolution fails, use the direct SDK build above.

Both debug builds use `com.satarush.racing.dev` so the original installed game and its saved records can stay in place. They have separate saves. The direct build generates a local development key in `build/local-debug.p12`. Keep it for subsequent development installs. Android Studio uses its own debug key. Switching between those methods may require removing the development app, which deletes that copy's saves. Release signing credentials are excluded. An update to the existing release would need its original signing key.

## Where to edit

Paths below are relative to your edition's game folder.

| Files | Purpose |
| --- | --- |
| `index.html`, `style.css` | Welcome, garage, HUD and settings |
| `mobile.js`, `mobile.css` | Android touch input, device layout and native bridge |
| `js/main.js` | Main loop, graphics levels, event handlers, races and camera |
| `js/cars.js` | The cars and what each one changes of the shared values |
| `js/setup.js` | Every tuning value the cars share |
| `js/vehicle.js`, `js/tyre.js`, `js/suspension.js`, `js/drivetrain.js`, `js/steering.js`, `js/road.js` | The player's car: tyres, springs, engine and gearbox, steering, road surface |
| `js/controls.js`, `js/physics.js` | Input, rivals, collisions and the fixed clock |
| `js/chase.js` | Chase camera movement |
| `js/motion.js`, `js/smoke.js`, `js/post.js` | Vibration, effects, tire smoke, bloom and motion blur |
| `js/car.js`, `js/bodywork.js`, `js/garage.js` | Models, car geometry and selection |
| `js/maps.js`, `js/track.js`, `js/world.js` | Tracks, boundaries and scenery |
| `js/net.js`, `js/online.js` | Race state, LAN client and online rooms |
| `js/hand.js`, `js/hand-worker.js`, `js/audio.js` | Hand tracking, worker and audio |
| `assets/`, `vendor/` | Models, fonts, images, Three.js, MediaPipe, Trystero and notices |

Windows uses `main.js`, `preload.js`, `server.js` and `ws.js` one level above the game folder. Android uses `RaceActivity.java` for WebView, permissions and lifecycle, plus `LanRace.java` for hosting and discovery.

## Tests

- Inside `windows`, run `npm test` with Node 24 for handling, motion, collisions and 1–6 player loopback tests. Node may print a module detection warning when importing the original browser modules.
- Inside `android`, run `node QA/lan.mjs` with a JDK and Node 24 for the Java LAN host and the mobile JS client. The JSON jar in QA is for JVM testing only. Android supplies its own JSON classes.
- For browser tests install Python Playwright with `python -m pip install playwright` and `python -m playwright install chromium`. Run `python QA/browser_check.py` inside Windows or `python QA/touch.py` inside Android. Optionally set CHROMIUM to a Chromium executable. The mobile test uses emulated touch input.

## Source history

The game scripts, models and vendor files came directly from the shipped Windows 3.9 release and Android 3.9.2 APK. The Windows Electron app and desktop QA scripts are from that release. The original Android working directory was unavailable. The Java host, activity and manifest were reconstructed from the compiled APK and prior project details. Build scripts, Android tests and project configuration were recreated for this source package. The original development history and private keys are not included. Third-party libraries and assets keep their own licenses and credits.

During packaging a loopback test stalled when several clients disconnected together. The reconstructed Android host releases the room lock before closing peer connections. The Android LAN test also limits each test host to 15 seconds so a teardown failure produces an error.
