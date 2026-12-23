# Flutter mobile app

This Flutter app replaces the client at `apps/mobile`. The previous Expo React Native source is preserved in `apps/mobile-react-native.zip` for comparison. Flutter calls the existing API and does not require web or server changes.

## Local setup

From this folder, run:

```sh
flutter pub get
flutter analyze
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3001
```

For an iOS simulator, set the API URL to `http://localhost:3001`. For a physical device, use the development machine's LAN address. Production builds must use HTTPS:

For Android App Bundle verification, install Android SDK command-line tools (including `apkanalyzer`) and check `flutter doctor -v` first.

```sh
flutter build appbundle --release --dart-define=API_BASE_URL=https://your-api.example
```

## Current feature scope

Implemented flows include email sign-in/registration and refresh, password reset, optional Google OAuth through Supabase, city discovery, itinerary planning and job polling, detailed itinerary rendering (days, weather, stay/dining, transport, budget and safe links), saved trips, trip comparison, a profile with opt-in prompt history, privacy/learning consent, feedback and consent-gated filtered JSONL file export through the native share sheet (with a copy option), Supabase account confirmation/resend and Google identity linking when configured, trip workspace (members/roles, invites, share links, checklist, accommodation, host review queue, and data-quality signals), expenses with custom splits and settlement, manual bill text entry and analysis, activity/transport creation and editing, attendance, itinerary revisions, server-managed translations, invite joining, public itinerary viewing, and notifications. Public shared itineraries open from `travelplanner://shared/{token}` on native apps. The guide page matches the web page's current “coming soon” state. These flows use the existing API contracts; the web and server projects were not changed.

This is not yet full production-web parity. English/Vietnamese selection is available in Profile and authentication screens, with Vietnamese labels added to home/navigation/guides, planning, itinerary detail, discovery, notifications, workspace, logistics, finance, bills, and learning settings; some secondary labels and API-provided descriptions still use their source language. On Android and iOS 15.0+, users can capture or select a bill image; OCR runs on-device, fills an editable text field, and sends only reviewed text to the existing API. Android uses the smaller Play Services model, which can download on first use; if Play Services or the model is unavailable, manual entry remains available. Unsupported mobile platforms retain manual text entry. Exact trip dates use native date pickers, currency changes use the server quote API with source/expiry validation, and planner drafts restore from OS-backed secure storage. City, country, and manually entered destinations resolve through the existing catalog API; manual destination resolution requires sign-in. Country planning uses the API's country suggestion metadata and produces a typed country destination reference. The planner shows recent authenticated requests, polls queued/processing jobs in bounded batches while active, and opens saved results or job status. Failed generation jobs can use the existing retry route with a validated idempotency key and confirmation. When budget validation fails, the app shows the server's estimated cost breakdown and labels AI prices as unverified. Public itineraries use the existing share-token API and can be opened from the reachable Guides screen with a public share link or token. Native custom-scheme links are handled on cold start and while the app is open; pasted HTTPS share links also work. HTTPS universal links need domain association configuration from the web/API host, which is outside this mobile-only change. The production server has no public demo-list endpoint, so mobile does not bundle the web demo's static itinerary and price claims. Remaining gaps include a featured demo source/token, Google linking for local-auth accounts, and live device verification for native email-reset callbacks. The local reset screen can prefill a valid token from `travelplanner://auth-reset?recovery_token=...` and retains manual paste as a fallback. The current email link targets the web reset page and is not associated with the native app, so tapping it on a device opens the web flow. The existing server Google-link route is browser-cookie-bound and cannot be used safely by the native bearer-token client without a server contract change. Supabase password recovery has a mobile route, but native callback behavior has not been verified on a device. Flutter analyzer and all 38 Flutter tests pass; root type-check, 926 unit tests, 98 security tests, 4 auth security E2E tests, and the 28 server E2E tests (including separately enabled web/V2 fixtures) also pass. Android APK and App Bundle builds and an iOS release build without code signing pass; the bundle contains Flutter and Dart debug symbols. Android SDK licenses remain unaccepted. The debug iOS Simulator app launched and displayed the planner; opening its custom scheme surfaced iOS's first-use confirmation, which could not be accepted because Simulator UI controls were unavailable. Android release install, live deep-link handling and authenticated business flows, and camera/gallery OCR remain unverified. The temporary PostgreSQL instance used for repository E2E was stopped and removed.

## Mobile checks and CI

Run the Flutter checks from this directory:

```sh
flutter pub get
flutter analyze --fatal-infos
flutter test --reporter expanded
```

The native integration smoke test launches the Flutter app, opens Explore, and verifies destination results fetched from a deterministic mock API. Start the repository mock server from the repo root, then run the test on a simulator/device:

```sh
PORT=3301 node e2e/mock-api-server.mjs
```

In another terminal, from `apps/mobile`:

```sh
# iOS simulator
flutter test integration_test/mobile_smoke_test.dart -d <ios-device-id> \
  --dart-define=API_BASE_URL=http://127.0.0.1:3301

# Android emulator
flutter test integration_test/mobile_smoke_test.dart -d <android-device-id> \
  --dart-define=API_BASE_URL=http://10.0.2.2:3301
```

CI runs analyzer, unit/widget tests, an Android release compile check, and the native integration smoke test with this mock API. It does not use production data or model quota. The integration test covers app launch → Explore → API-backed destinations; it does not yet cover authenticated planning through saved-trip reopening. Playwright mobile-web specs are no longer treated as Flutter E2E.

The root shortcut `pnpm test:e2e:mobile` runs the same Flutter integration test after the mock API is already listening on port 3301. Set `FLUTTER_E2E_API_URL=http://10.0.2.2:3301` when targeting an Android emulator; the default URL is for iOS Simulator.

## Security notes

- Credentials are sent directly to the existing auth endpoints; no credential or token is logged.
- Access and refresh tokens are persisted through OS-backed Keychain/Keystore storage; protected requests refresh tokens before expiry, with concurrent refreshes coalesced.
- Supabase sessions use Supabase's Keychain/Keystore adapter; `AuthService` does not persist a second copy of the Supabase session. Local-auth sessions use the separate app-owned secure key.
- API requests use bearer auth only for protected calls. Server-side auth and authorization remain authoritative.
- The native password-reset token is accepted only when it matches the server's 64-character hexadecimal format and stays in the reset screen's in-memory controller until submission.
- `API_BASE_URL` is build configuration, not a secret. Never ship production credentials in the app.
- Release traffic must use HTTPS. Local HTTP is intended only for emulator or local development.
- Input values have client-side bounds and are still expected to be validated by the server.
- Dataset export requires explicit server-side training consent and a per-export warning. The user chooses the destination from the native share sheet or uses the clipboard option.
- A shared JSONL file is staged by `share_plus` in the app's temporary cache for the OS share sheet; the app does not log its contents, and the destination is chosen by the user.
- External itinerary destinations must use HTTPS. Invitation tokens are hidden until explicitly revealed.
- Bill images are processed by native on-device OCR, are limited to 20 MiB, are accepted only from the app cache or temporary directory, and are deleted after recognition with a second best-effort cleanup call from Dart. A force-stop can still leave a temporary file for OS cleanup. Only the user's reviewed text is sent to the bill API. Android may download the OCR model through Google Play Services; it does not send image data.

## Comparing build output

On the authoring machine (Apple Silicon macOS, Flutter 3.50.1), clean builds of the current source took 58.10 seconds for the Android APK (58,060,557 bytes), 50.58 seconds for the Android App Bundle (57,372,201 bytes), and 34.60 seconds for the iOS device app without code signing (20.2 MB). The App Bundle was measured from its own clean Flutter state; each Android artifact was then regenerated and verified. All were built with the user-provided production API base URL and the Gradle heap capped at 4 GB with parallel workers disabled to avoid AOT memory pressure. `apkanalyzer` verified the current APK application id as `com.travelplanner.app`.

For the same-machine clean Android comparison, React Native `./gradlew clean assembleRelease` took 189.52 seconds and produced a 75,668,970-byte APK. In this one measurement, Flutter completed about 3.3 times sooner and produced an APK about 23.3% smaller. RN and Flutter package different ABIs and feature sets, so this is a build-output comparison rather than a controlled runtime or reliability result. RN required temporary native project generation, placeholder icons, and a Gradle import correction to build; the archived source was not modified for that measurement.

The current Android App Bundle is 57,372,201 bytes. ZIP integrity passes, and the bundle contains stripped debug symbols for libapp.so and libflutter.so across arm64-v8a, armeabi-v7a, and x86_64. Android SDK licenses remain unaccepted, which does not affect this local bundle build. These are single local measurements, not controlled averages, and they do not establish runtime reliability.

To reproduce:

```sh
/usr/bin/time -p flutter build apk --release --dart-define=API_BASE_URL=https://your-api.example
du -sh build/app/outputs/flutter-apk/app-release.apk
```

Keep secrets out of `--dart-define`; the base URL is configuration and release builds reject non-HTTPS URLs.
