# FISSILE on iOS (TestFlight)

The iOS app is the same web build as Android, wrapped by Capacitor (`ios/`).
It is built on a GitHub-hosted Mac by `.github/workflows/ios-testflight.yml`
and uploaded straight to TestFlight. No Mac needed.

## One-time setup (Apple side, ~15 minutes)

1. **App ID / app record.** In [App Store Connect](https://appstoreconnect.apple.com)
   > Apps > **+ New App**: platform iOS, name FISSILE, bundle ID
   `com.designdynastystudios.fissile` (register it first under Certificates,
   Identifiers & Profiles > Identifiers if it is not offered), SKU anything.
2. **API key.** App Store Connect > Users and Access > **Integrations** >
   App Store Connect API > Team Keys > **+**. Access: **Admin** (automatic
   signing has to create the distribution certificate and profile). Download
   the `.p8` (only downloadable once). Note the **Key ID** and **Issuer ID**.
3. **Team ID.** [developer.apple.com/account](https://developer.apple.com/account)
   > Membership details > Team ID.
4. **GitHub secrets.** Repo > Settings > Secrets and variables > Actions >
   New repository secret, four of them:
   - `APPLE_TEAM_ID` = Team ID
   - `ASC_KEY_ID` = Key ID
   - `ASC_ISSUER_ID` = Issuer ID
   - `ASC_KEY_P8_BASE64` = the .p8 file, base64. In PowerShell:
     `[Convert]::ToBase64String([IO.File]::ReadAllBytes("AuthKey_XXXX.p8")) | Set-Clipboard`
     then paste. Keep the .p8 out of the repo.

## Each build

Push to the `ios-testflight` branch (or Actions > iOS TestFlight > Run
workflow). About 15 to 20 minutes later the build appears in App Store Connect
> TestFlight. The first one waits a few minutes in "Processing". Add yourself
under Internal Testing, install the TestFlight app on the iPhone, and open it.

Version comes from `package.json`; the build number is 1000 + the workflow run
number, so every upload is new.

## What differs from Android

- **Local play over Wi-Fi** uses the Android-only `Lan` plugin. On iOS it is
  unavailable for now (online and pass-and-play work).
- Icon and splash: `node scripts/make-ios-assets.mjs`.
- After changing the web app locally: `npm run build && npx cap sync ios`.
