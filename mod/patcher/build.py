#!/usr/bin/env python3
"""Patcher for the personal QoL Discord mod.

Stages:
  build #1 (default)       : extract the split APKs from the .apks and re-sign them
                             with a personal key, nothing else changed. Install with
                             `adb install-multiple`. Isolates the re-sign question
                             (does login / push survive a new signature?).
  build #2 (--drop-phoenix): also remove liblibdiscord_wasm_host.so from the arm64
                             split so the client can't switch to the Rust (Phoenix)
                             client. (Implemented in the next stage.)
  later                    : inject plugins.hbc into base/assets and wrap lo.o.a.

Re-signing only rewrites each APK's signing block + central directory; it does not
move entry data, so Play's 16 KB native-lib alignment is preserved when the signer
runs with --skipZipAlign.

One command, no prior setup:
  python3 build.py --apks "Discordv357.9 - Beta.apks"
It will fetch the signer and generate a persistent keystore on first run.
"""
import argparse
import hashlib
import os
import shutil
import struct
import subprocess
import sys
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
PHOENIX_LIB = "lib/arm64-v8a/liblibdiscord_wasm_host.so"

SIGNER_URL = "https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar"
SIGNER_SHA256 = "e1299fd6fcf4da527dd53735b56127e8ea922a321128123b9c32d619bba1d835"
DEFAULT_SIGNER = os.path.join(HERE, ".cache", "uber-apk-signer.jar")
DEFAULT_KEYSTORE = os.path.join(HERE, ".keystore", "qol.jks")
DEFAULT_ALIAS = "qol"
DEFAULT_PASS = "qolmodpass"  # personal/local key; fine for a self-signed mod key


def ensure_signer(path):
    if os.path.exists(path):
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    print(f"[+] downloading signer -> {path}")
    urllib.request.urlretrieve(SIGNER_URL, path)
    got = hashlib.sha256(open(path, "rb").read()).hexdigest()
    if got != SIGNER_SHA256:
        os.remove(path)
        sys.exit(f"[!] signer sha256 mismatch: {got} != {SIGNER_SHA256}")
    print("[+] signer sha256 OK")
    return path


def ensure_keystore(path, alias, password):
    if os.path.exists(path):
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    keytool = shutil.which("keytool") or os.path.join(os.environ.get("JAVA_HOME", ""), "bin", "keytool")
    print(f"[+] generating keystore -> {path}  (KEEP THIS FILE for in-place updates)")
    subprocess.run(
        [keytool, "-genkeypair", "-keystore", path, "-alias", alias, "-keyalg", "RSA",
         "-keysize", "2048", "-validity", "10000", "-storepass", password, "-keypass",
         password, "-dname", "CN=QoL Mod, O=Personal"],
        check=True,
    )
    return path


def extract_splits(apks_path, outdir):
    if os.path.isdir(outdir):
        shutil.rmtree(outdir)
    os.makedirs(outdir)
    names = []
    with zipfile.ZipFile(apks_path) as z:
        for n in z.namelist():
            if n.endswith(".apk"):
                z.extract(n, outdir)
                names.append(os.path.join(outdir, os.path.basename(n)))
    return sorted(names)


def min_so_alignment(apk_path):
    """Smallest power-of-two alignment shared by all STORED .so data offsets."""
    best = 1 << 30
    with zipfile.ZipFile(apk_path) as z, open(apk_path, "rb") as f:
        for i in z.infolist():
            if not (i.filename.endswith(".so") and i.compress_type == zipfile.ZIP_STORED):
                continue
            f.seek(i.header_offset)
            hdr = f.read(30)
            n, e = struct.unpack("<HH", hdr[26:30])
            data = i.header_offset + 30 + n + e
            best = min(best, data & -data)
    return best if best != (1 << 30) else None


def sign(signer_jar, splits_dir, out_dir, keystore, alias, password, skip_align=True):
    # skip_align=True preserves existing (16 KB) alignment for unchanged splits;
    # pass False for a rebuilt APK (e.g. patched base) so it gets zipaligned.
    os.makedirs(out_dir, exist_ok=True)
    cmd = [
        "java", "-jar", signer_jar,
        "-a", splits_dir,
        "--allowResign",            # re-sign already-signed APKs with our key
        "--ks", keystore,
        "--ksAlias", alias,
        "--ksPass", password,
        "--ksKeyPass", password,
    ]
    if skip_align:
        cmd.append("--skipZipAlign")
    cmd += ["-o", out_dir]
    # NB: do NOT pass -y, it means --onlyVerify
    print("[+] signing", len(os.listdir(splits_dir)), "splits ...")
    subprocess.run(cmd, check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apks", required=True, help="the .apks bundle")
    ap.add_argument("--signer", default=DEFAULT_SIGNER, help="uber-apk-signer jar (auto-fetched if absent)")
    ap.add_argument("--keystore", default=DEFAULT_KEYSTORE, help="keystore (auto-generated if absent)")
    ap.add_argument("--ks-alias", default=DEFAULT_ALIAS)
    ap.add_argument("--ks-pass", default=DEFAULT_PASS)
    ap.add_argument("--work", default=os.path.join(HERE, "build"))
    ap.add_argument("--out", default=os.path.join(HERE, "out"))
    ap.add_argument("--drop-phoenix", action="store_true")
    a = ap.parse_args()

    signer = ensure_signer(a.signer)
    keystore = ensure_keystore(a.keystore, a.ks_alias, a.ks_pass)

    splits_dir = os.path.join(a.work, "splits")
    splits = extract_splits(a.apks, splits_dir)
    print(f"[+] extracted {len(splits)} splits: " + ", ".join(os.path.basename(s) for s in splits))

    if a.drop_phoenix:
        print("[!] --drop-phoenix is deferred to the next stage (needs aligned repack); "
              "run build #1 (resign only) first.")
        return 2

    if os.path.isdir(a.out):
        shutil.rmtree(a.out)
    sign(signer, splits_dir, a.out, keystore, a.ks_alias, a.ks_pass)

    signed = sorted(os.path.join(a.out, f) for f in os.listdir(a.out) if f.endswith(".apk"))
    print(f"\n[+] {len(signed)} signed APKs:")
    for s in signed:
        tag = ""
        if "arm64" in s:
            al = min_so_alignment(s)
            tag = f"   (.so alignment {al} = {'16 KB OK' if al == 16384 else 'NOT 16 KB'})"
        print("     ", s, tag)

    print("\n[TEST] On the device (uninstall any existing Discord first):")
    print("  adb uninstall com.discord   # ignore error if not installed")
    print("  adb install-multiple -r \\\n    " + " \\\n    ".join(f'"{s}"' for s in signed))
    return 0


if __name__ == "__main__":
    sys.exit(main())
