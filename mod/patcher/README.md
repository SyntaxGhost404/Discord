# Patcher

Builds an installable, re-signed Discord from the `.apks` bundle in the repo root.

## Requirements (on the machine where your phone connects)

- JDK (provides `java` + `keytool`)
- Python 3
- `adb` (Android platform-tools), USB debugging enabled on the phone

## Build

```bash
# from the repo root
python3 mod/patcher/build.py --apks "Discordv357.9 - Beta.apks"
```

First run auto-downloads the signer (`.cache/`) and generates a persistent keystore
(`.keystore/qol.jks`). **Keep `.keystore/qol.jks`** — in-place updates require the
same key. Both dirs are git-ignored.

Output: four re-signed split APKs under `mod/patcher/out/`, and the exact `adb`
commands to install them.

## Stages

- **build #1 (default)** — re-sign the four splits, nothing else changed. Use this
  first to confirm a re-signed Discord installs, logs in, and gets notifications.
- **build #2 (`--drop-phoenix`)** — also remove the Rust Phoenix core so the client
  can't switch clients. *(next stage)*
- **injection** — add `plugins.hbc` to `base/assets` and wrap `lo.o.a` so the loader
  runs. *(after build #2)*

## Install / test (build #1)

```bash
adb uninstall com.discord        # different signature can't update the Play install
adb install-multiple -r mod/patcher/out/base-signed.apk \
  mod/patcher/out/split_config.arm64_v8a-signed.apk \
  mod/patcher/out/split_config.en-signed.apk \
  mod/patcher/out/split_config.xhdpi-signed.apk
```

Then on the phone, check: it opens, you can **log in**, and you **receive a push
notification**. Those are the things re-signing is most likely to break (Play
Integrity / FCM are tied to the original signature). Expect the age-assurance Play
Integrity check and Google sign-in to fail on a re-signed build.

> Same `com.discord` package as the official app, so the device holds only one at a
> time. Use a separate device / profile / your alt.
