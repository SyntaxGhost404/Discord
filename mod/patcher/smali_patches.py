"""The two surgical smali edits for build #2, applied to baksmali output.

1) Phoenix off: ii/h->a()Z (the cached "has Phoenix" accessor) returns false, so the
   launcher never switches to the Rust client.
2) Loader injection: in JSBundleLoader$Companion$createAssetLoader$1->loadScript, right
   after the main bundle is loaded, load our plugins.hbc into the same RN runtime via
   the same delegate (AssetManager = v0, delegate = p1 are already in scope).
"""
import re

INJECT_ANCHOR = (
    "invoke-interface {p1, v0, v1, v2}, "
    "Lcom/facebook/react/bridge/JSBundleLoaderDelegate;->"
    "loadScriptFromAssets(Landroid/content/res/AssetManager;Ljava/lang/String;Z)V"
)


def patch_phoenix_off(ii_h_smali_path):
    s = open(ii_h_smali_path).read()
    new = (".method public static a()Z\n    .registers 1\n\n"
           "    const/4 v0, 0x0\n\n    return v0\n.end method")
    s2 = re.sub(r"\.method public static a\(\)Z.*?\.end method", new, s, count=1, flags=re.S)
    if s2 == s or "const/4 v0, 0x0" not in s2:
        raise RuntimeError("phoenix-off: method ii/h->a()Z not found")
    open(ii_h_smali_path, "w").write(s2)


def patch_inject(create_asset_loader_smali_path, asset_url="assets://plugins.hbc"):
    t = open(create_asset_loader_smali_path).read()
    n = t.count(INJECT_ANCHOR)
    if n != 1:
        raise RuntimeError(f"inject: expected 1 loadScriptFromAssets anchor, found {n}")
    added = (
        INJECT_ANCHOR
        + f'\n\n    const-string v1, "{asset_url}"'
        + "\n\n    const/4 v2, 0x1\n\n    "  # loadSynchronously=true: evaluate now
        + INJECT_ANCHOR
    )
    open(create_asset_loader_smali_path, "w").write(t.replace(INJECT_ANCHOR, added, 1))
