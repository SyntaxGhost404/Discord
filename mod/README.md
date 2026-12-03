# QoL Mod (personal Discord Android client mod)

A personal, quality-of-life plugin loader for the Discord **Android** app, patched
locally from a copy of the APK you already have. For use on your own device / alt
account. Not affiliated with Discord. Not for distribution.

## Scope / limits (deliberate)

This project is a personal customization layer, in the same vein as a browser
extension or userscript. It intentionally does **not** include, and will not grow
to include:

- faking Nitro / paid features, or anything touching payments
- automating the account (selfbots) or spam
- reading, logging, or exfiltrating the auth token or other credentials
- hiding the mod from Discord or evading bans / detection
- mass scraping

If a feature idea crosses one of those lines, it doesn't belong here.

## How it works (mapped from the 357.9 beta APK)

Discord Android is React Native (0.86) running **Hermes bytecode v98**. That VM in
this build is bytecode-only — it cannot run plain JS or `eval` — so our loader must
be compiled to real v98 bytecode.

Pipeline:

1. **Merge** the 4 split APKs (`base`, `arm64_v8a`, `en`, `xhdpi`) into one install
   APK; strip the split-only manifest/stamp metadata; keep native libs uncompressed
   and 16 KB-aligned (all 45 already are).
2. **Loader** (`loader/`): our JS, bundled and compiled to `plugins.hbc` (v98),
   added to `assets/`.
3. **Injection**: Discord creates its JS bundle loader in one method (obfuscated
   `lo.o.a`, which calls `JSBundleLoader$Companion.createAssetLoader` /
   `createFileLoader`). We wrap that loader so our `plugins.hbc` is evaluated in the
   **same** RN runtime, right alongside Discord's bundle — the standard non-hooking
   approach, no root / Xposed / Frida.
4. **Phoenix off**: drop `liblibdiscord_wasm_host.so` so the client never switches
   to the Rust client out from under the mod (and saves ~99 MB).
5. **Re-sign** with your own keystore; re-align.

### Known re-sign side effects to verify on-device

Re-signing breaks anything pinned to Discord's signing cert:

- Play Integrity (used by the age-assurance module) will reject the re-signed app.
- Google sign-in / passkeys may fail.
- Push (FCM) may need the re-signed cert registered, or may not work.

These are acceptable on an alt but must be checked in the device test.

## The "Plugins" settings entry (milestone 1)

Discord builds its settings screen from per-setting "def" modules under
`modules/user_settings/defs/native/*Setting.tsx`. Each def exposes a shape like
`{ screenName, useTrailing, usePredicate, renderScreen }` (confirmed against
`PhoenixSetting` / `ReactCompilerSetting`). Our `settingsPlugins` plugin appends a
def for a native-looking **Plugins** row that opens a screen listing plugins with
on/off switches.

## Layout

```
mod/
  loader/
    package.json        # esbuild bundle -> hermesc compile
    build.mjs           # bundle src/entry.js, compile to plugins.hbc (v98)
    src/
      entry.js          # injected bundle entry: install capture, run plugins when ready
      runtime/
        metro.js        # Metro module registry capture + finder + "after main bundle"
        patcher.js      # before/after/instead function patching
        logger.js
      storage.js        # persisted plugin enable/disable state
      pluginManager.js  # plugin registry, start enabled, toggle
      plugins/
        settingsPlugins.js  # the "Plugins" settings entry + screen
  patcher/              # APK merge / inject / re-sign scripts (next milestone)
```

## Build

Toolchains (Hermes v98 compiler, etc.) are fetched outside the repo; see
`loader/build.mjs` for the `HERMESC` path. `node build.mjs` bundles and compiles
`plugins.hbc`.

## Status

- [x] APK verified genuine; internals mapped; injection point + toolchain confirmed
- [~] Loader source (this scaffold)
- [ ] Compile `plugins.hbc` (v98) — blocked on a permission approval, see chat
- [ ] APK patcher (merge / inject / re-sign)
- [ ] Device test over ADB

> Reverse-engineering / modifying the Discord client is against Discord's Terms of
> Service; account risk is the user's own. This is a personal, non-distributed tool.
