#!/usr/bin/env python3
"""Build #2: inject the loader + disable Phoenix, in base.apk only.

Flow:
  extract splits -> baksmali base classes.dex + classes3.dex -> apply the two smali
  edits -> smali reassemble -> rebuild base.apk (swap the 2 dex, add plugins.hbc as a
  STORED asset) -> sign base (zipaligned) + the 3 config splits (alignment preserved).

One command:
  (cd mod/loader && npm i && HERMESC=.../hermesc node build.mjs)   # build plugins.hbc
  python3 mod/patcher/inject.py --apks "Discordv357.9 - Beta.apks"

Needs: JDK, Python 3, Maven (to resolve smali/baksmali 2.5.2 once). The signer and a
keystore are auto-provisioned by build.py. Install the output with SAI / install-multiple.
"""
import argparse
import glob
import os
import shutil
import subprocess
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build as b          # shared helpers (ensure_signer/keystore, extract_splits, sign)
import smali_patches as sp

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_HBC = os.path.join(HERE, "..", "loader", "dist", "plugins.hbc")
SMALI_CACHE = os.path.join(HERE, ".cache", "smali")
SMALI_POM = """<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>local</groupId><artifactId>smali-cli</artifactId><version>1</version>
  <dependencies>
    <dependency><groupId>org.smali</groupId><artifactId>smali</artifactId><version>2.5.2</version></dependency>
    <dependency><groupId>org.smali</groupId><artifactId>baksmali</artifactId><version>2.5.2</version></dependency>
  </dependencies>
</project>
"""


def ensure_smali():
    libdir = os.path.join(SMALI_CACHE, "lib")
    if glob.glob(os.path.join(libdir, "baksmali*.jar")):
        return libdir
    os.makedirs(SMALI_CACHE, exist_ok=True)
    pom = os.path.join(SMALI_CACHE, "pom.xml")
    open(pom, "w").write(SMALI_POM)
    print("[+] resolving smali/baksmali 2.5.2 via Maven ...")
    subprocess.run(["mvn", "-q", "-f", pom, "dependency:copy-dependencies",
                    "-DoutputDirectory=" + libdir], check=True)
    return libdir


def _java(libdir, main, *args):
    subprocess.run(["java", "-cp", os.path.join(libdir, "*"), main, *args], check=True)


def rebuild_base(src, dst, patched_dex, hbc):
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", compresslevel=9) as zout:
        for it in zin.infolist():
            if it.filename == "assets/plugins.hbc":
                continue
            data = (open(patched_dex[it.filename], "rb").read()
                    if it.filename in patched_dex else zin.read(it.filename))
            zi = zipfile.ZipInfo(it.filename, date_time=it.date_time)
            zi.compress_type = it.compress_type
            zi.external_attr = it.external_attr
            zout.writestr(zi, data)
        zi = zipfile.ZipInfo("assets/plugins.hbc")
        zi.compress_type = zipfile.ZIP_STORED  # RN/Hermes reads the bytecode asset raw
        zout.writestr(zi, open(hbc, "rb").read())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apks", required=True)
    ap.add_argument("--hbc", default=DEFAULT_HBC)
    ap.add_argument("--signer", default=b.DEFAULT_SIGNER)
    ap.add_argument("--keystore", default=b.DEFAULT_KEYSTORE)
    ap.add_argument("--ks-alias", default=b.DEFAULT_ALIAS)
    ap.add_argument("--ks-pass", default=b.DEFAULT_PASS)
    ap.add_argument("--work", default=os.path.join(HERE, "build2"))
    ap.add_argument("--out", default=os.path.join(HERE, "out2"))
    a = ap.parse_args()

    hbc = os.path.abspath(a.hbc)
    if not os.path.exists(hbc):
        sys.exit(f"[!] missing {hbc}\n    build it first: (cd mod/loader && npm i && "
                 f"HERMESC=<hermesc> node build.mjs)")

    signer = b.ensure_signer(a.signer)
    keystore = b.ensure_keystore(a.keystore, a.ks_alias, a.ks_pass)
    libdir = ensure_smali()

    if os.path.isdir(a.work):
        shutil.rmtree(a.work)
    splits_dir = os.path.join(a.work, "splits")
    splits = b.extract_splits(a.apks, splits_dir)
    base = next(s for s in splits if os.path.basename(s) == "base.apk")
    configs = [s for s in splits if s != base]

    # disassemble the two dex we touch
    rawdex = os.path.join(a.work, "dex")
    os.makedirs(rawdex)
    with zipfile.ZipFile(base) as z:
        for n in ("classes.dex", "classes3.dex"):
            z.extract(n, rawdex)
    sm1, sm3 = os.path.join(a.work, "smali1"), os.path.join(a.work, "smali3")
    print("[+] baksmali classes.dex, classes3.dex ...")
    _java(libdir, "org.jf.baksmali.Main", "d", os.path.join(rawdex, "classes.dex"), "-o", sm1)
    _java(libdir, "org.jf.baksmali.Main", "d", os.path.join(rawdex, "classes3.dex"), "-o", sm3)

    # apply the two edits
    sp.patch_phoenix_off(os.path.join(sm1, "ii", "h.smali"))
    ca = glob.glob(os.path.join(sm3, "**", "JSBundleLoader$Companion$createAssetLoader$1.smali"),
                   recursive=True)
    if not ca:
        sys.exit("[!] createAssetLoader$1 smali not found")
    sp.patch_inject(ca[0])
    print("[+] applied Phoenix-off + injection edits")

    # reassemble
    d1, d3 = os.path.join(a.work, "classes.dex"), os.path.join(a.work, "classes3.dex")
    print("[+] smali reassemble ...")
    _java(libdir, "org.jf.smali.Main", "a", "-a", "24", sm1, "-o", d1)
    _java(libdir, "org.jf.smali.Main", "a", "-a", "24", sm3, "-o", d3)

    # rebuild base + add our bundle
    base_patched = os.path.join(a.work, "base.patched.apk")
    rebuild_base(base, base_patched, {"classes.dex": d1, "classes3.dex": d3}, hbc)
    print("[+] rebuilt base.apk with patched dex + plugins.hbc")

    # sign: base (zipalign) then config splits (preserve alignment), same out dir
    if os.path.isdir(a.out):
        shutil.rmtree(a.out)
    basein = os.path.join(a.work, "basein")
    os.makedirs(basein)
    shutil.copy(base_patched, os.path.join(basein, "base.apk"))
    b.sign(signer, basein, a.out, keystore, a.ks_alias, a.ks_pass, skip_align=False)
    cfgin = os.path.join(a.work, "cfgin")
    os.makedirs(cfgin)
    for c in configs:
        shutil.copy(c, cfgin)
    b.sign(signer, cfgin, a.out, keystore, a.ks_alias, a.ks_pass, skip_align=True)

    signed = sorted(glob.glob(os.path.join(a.out, "*.apk")))
    print(f"\n[+] {len(signed)} signed APKs in {a.out}:")
    for s in signed:
        tag = f"  (.so align {b.min_so_alignment(s)})" if "arm64" in s else ""
        print("     ", os.path.basename(s), tag)
    print("\nInstall all four together (SAI on phone, or adb install-multiple).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
