// Token plugin — a better port of the Aliucord "Token" plugin.
//
// Shows YOUR OWN account token, privately, in the Plugins panel: masked by default,
// tap to reveal, tap to copy. Plus a "fake token" generator (base64 of your user id +
// random, formatted to look real) for the prank / anti-"send me your token" use.
//
// The real token is only ever rendered in-app on your device and copied to the clipboard
// when you ask. It is never sent to a channel, logged, or transmitted anywhere.
import { definePlugin } from "../pluginManager.js";
import { find, findByProps, findByStoreName } from "../runtime/metro.js";

const C = { card: "#1e1f22", text: "#f2f3f5", muted: "#949ba4", accent: "#5865f2", danger: "#f23f43" };

function readToken() {
  try { const s = findByStoreName("AuthenticationStore"); if (s && typeof s.getToken === "function") { const t = s.getToken(); if (t) return String(t); } } catch {}
  try { const m = findByProps("getToken", "setToken"); if (m && typeof m.getToken === "function") { const t = m.getToken(); if (typeof t === "string" && t) return t; } } catch {}
  return null;
}

function currentUserId() {
  try { const u = findByStoreName("UserStore"); const me = u && u.getCurrentUser && u.getCurrentUser(); if (me && me.id != null) return String(me.id); } catch {}
  return null;
}

function b64(str) {
  try { if (typeof globalThis.btoa === "function") return globalThis.btoa(str).replace(/=+$/, ""); } catch {}
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < str.length; i += 3) {
    const a = str.charCodeAt(i), b = i + 1 < str.length ? str.charCodeAt(i + 1) : 0, c = i + 2 < str.length ? str.charCodeAt(i + 2) : 0;
    out += A[a >> 2] + A[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < str.length ? A[((b & 15) << 2) | (c >> 6)] : "";
    out += i + 2 < str.length ? A[c & 63] : "";
  }
  return out;
}

function genFakeToken() {
  const id = currentUserId() || String(Math.floor(Math.random() * 1e17));
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
  const rand = (n) => { let s = ""; for (let i = 0; i < n; i++) s += alpha[Math.floor(Math.random() * alpha.length)]; return s; };
  return b64(id) + "." + rand(6) + "." + rand(27);
}

function copyToClipboard(text) {
  try { const C1 = find((m) => m && typeof m.setString === "function" && typeof m.getString === "function"); if (C1) { C1.setString(text); return true; } } catch {}
  try { const C2 = findByProps("setString"); if (C2 && C2.setString) { C2.setString(text); return true; } } catch {}
  return false;
}

const token = definePlugin({
  id: "token",
  name: "Token",
  description: "View your account token (private to this device)",
  defaultEnabled: true,
  start() {
    const React = find((m) => m && m.createElement && m.Component);
    const RN = find((m) => m && m.View && m.Text && m.ScrollView) || findByProps("View", "Text");
    if (!React || !RN) return;
    const h = React.createElement;
    const Touchable = RN.Pressable || RN.TouchableOpacity;

    const Btn = (label, onPress, color) =>
      h(Touchable, { onPress, android_ripple: { color: "#ffffff22" }, style: { backgroundColor: color || C.accent, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14, marginRight: 8, marginTop: 8 } },
        h(RN.Text, { style: { color: "#fff", fontWeight: "600", fontSize: 14 } }, label));

    function TokenTool() {
      const [shown, setShown] = React.useState(false);
      const [note, setNote] = React.useState("");
      const flash = (m) => { setNote(m); const st = globalThis.setTimeout; if (st) st(() => setNote(""), 1800); };
      const tk = readToken();
      const masked = tk ? tk.slice(0, 10) + " •••••• " + tk.slice(-6) : null;
      return h(RN.View, {},
        tk
          ? h(RN.View, {},
              h(RN.Text, { selectable: true, style: { color: C.text, fontSize: 13, fontFamily: "monospace", backgroundColor: "#111214", borderRadius: 8, padding: 12 } }, shown ? tk : masked),
              h(RN.View, { style: { flexDirection: "row", flexWrap: "wrap" } },
                Btn(shown ? "Hide" : "Reveal", () => setShown((s) => !s)),
                Btn("Copy", () => flash(copyToClipboard(tk) ? "Copied real token ✓" : "No clipboard — reveal & long-press")),
                Btn("Fake → copy", () => flash(copyToClipboard(genFakeToken()) ? "Copied fake token ✓" : "Fake: " + genFakeToken()), "#4e5058")))
          : h(RN.Text, { style: { color: C.danger, fontSize: 14 } }, "Couldn't read the token on this build."),
        note ? h(RN.Text, { style: { color: C.muted, fontSize: 12, marginTop: 8 } }, note) : null,
        h(RN.Text, { style: { color: C.muted, fontSize: 11, marginTop: 10, lineHeight: 16 } },
          "Your token is full access to this account (bypasses password + 2FA). Never paste it where someone asks for it."));
    }

    token.render = () => h(TokenTool);
  },
});

export default token;
