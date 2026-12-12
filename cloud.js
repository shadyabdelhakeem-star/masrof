/* ============================================================
   cloud.js — طبقة المزامنة المشتركة (تسجيل دخول بجوجل + Firestore)
   مسار البيانات: apps/{APP_ID}/users/{uid}
   التخزين المحلي منفصل لكل حساب: <BASE>.u.<uid> — وبيانات من غير حساب في <BASE>
   ============================================================ */
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged,
  signInWithPopup, signInWithRedirect, getRedirectResult, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const firebaseConfig = window.FIREBASE_CONFIG || {};
const APP_ID = window.CLOUD_APP_ID || "masrof";
const BASE_KEY = window.CLOUD_BASE_KEY || "masrof.v2";     // بيانات من غير حساب
const UID_KEY = APP_ID + ".activeUid";                      // الحساب المسجل على الجهاز
const LABEL = window.CLOUD_APP_LABEL || document.title || "البرنامج";
const keyFor = (u) => (u ? BASE_KEY + ".u." + u : BASE_KEY);

let KEY = window.CLOUD_KEY || BASE_KEY;

let app = null, auth = null, db = null;
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (e) { db = getFirestore(app); }
} catch (e) { console.error("cloud init failed", e); }

/* ---------- واجهة ---------- */
const css = `
#cg-gate{position:fixed;inset:0;z-index:9999;background:rgba(12,20,28,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:18px;font-family:inherit}
#cg-card{background:#fff;border-radius:20px;max-width:370px;width:100%;padding:24px 20px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.28)}
#cg-card h2{margin:0 0 6px;font-size:19px;color:#12324a}
#cg-card p{margin:0 0 16px;font-size:13.5px;line-height:1.85;color:#4a5b68}
#cg-google{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:12px;border:1px solid #dadce0;border-radius:12px;background:#fff;font:inherit;font-size:14.5px;font-weight:800;color:#1f2937;cursor:pointer}
#cg-google:hover{background:#f7f8f9}
#cg-google svg{width:18px;height:18px;flex:none}
#cg-skip{display:block;margin:14px auto 0;font-size:12px;color:#6b7c8a;text-decoration:underline;cursor:pointer;background:none;border:0;font-family:inherit;padding:4px}
#cg-msg{margin-top:12px;font-size:12px;color:#b42318;min-height:16px;line-height:1.7}
#cg-chip{position:fixed;left:10px;bottom:10px;z-index:9998;display:flex;align-items:center;gap:6px;background:#0f2f45;color:#fff;border:0;border-radius:99px;padding:7px 12px;font:inherit;font-size:11.5px;font-weight:800;box-shadow:0 6px 18px rgba(0,0,0,.25);cursor:pointer;opacity:.92}
#cg-chip.err{background:#8a1c1c}
#cg-ask{position:fixed;left:10px;right:10px;bottom:52px;z-index:9999;background:#fff;border:1px solid #d8e2e8;border-radius:16px;padding:14px;box-shadow:0 12px 34px rgba(0,0,0,.22);font-family:inherit;max-width:420px;margin:0 auto}
#cg-ask p{margin:0 0 10px;font-size:13px;line-height:1.8;color:#24404f}
#cg-ask .row{display:flex;gap:8px}
#cg-ask button{flex:1;padding:10px;border-radius:11px;border:1px solid #d8e2e8;background:#fff;font:inherit;font-size:13px;font-weight:800;cursor:pointer}
#cg-ask button.yes{background:#0f766e;border-color:#0f766e;color:#fff}
#cg-toast{position:fixed;left:0;right:0;bottom:64px;z-index:10000;display:flex;justify-content:center;pointer-events:none;font-family:inherit}
#cg-toast span{background:#0f2f45;color:#fff;font-size:12.5px;padding:9px 14px;border-radius:99px;box-shadow:0 8px 24px rgba(0,0,0,.25);max-width:88vw}
`;
const style = document.createElement("style");
style.textContent = css;
document.head.appendChild(style);

const GOOGLE_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.5 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.4 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-2.8-.4-4.1H24v8.1h12.7c-.3 2.1-1.7 5.2-4.8 7.3l7.6 5.9c4.4-4.1 7-10.1 7-17.2z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-2.9-.8-4.7s.3-3.3.8-4.7l-7.8-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.2-5.5l-7.6-5.9c-2.1 1.4-4.8 2.4-7.6 2.4-6.3 0-11.7-3.9-13.6-9.3l-7.8 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';

let gate = null, chip = null, askBox = null, toastBox = null, toastTimer = null;

function buildGate() {
  gate = document.createElement("div");
  gate.id = "cg-gate";
  gate.setAttribute("dir", "rtl");
  gate.innerHTML =
    '<div id="cg-card">' +
      '<h2>' + LABEL + '</h2>' +
      '<p>ادخل بحساب جوجل، وبياناتك هتتحفظ على النت وتظهر على أي جهاز تفتح منه البرنامج.</p>' +
      '<button id="cg-google" type="button">' + GOOGLE_SVG + '<span>الدخول بحساب جوجل</span></button>' +
      '<button id="cg-skip" type="button">متابعة بدون حساب (البيانات على الجهاز بس)</button>' +
      '<div id="cg-msg"></div>' +
    '</div>';
  document.body.appendChild(gate);
  gate.querySelector("#cg-google").addEventListener("click", doSignIn);
  gate.querySelector("#cg-skip").addEventListener("click", () => { skipped = true; hideGate(); setChip("من غير حساب — البيانات على الجهاز بس", false); });
}
function showGate() { if (!gate) buildGate(); gate.style.display = "flex"; }
function hideGate() { if (gate) gate.style.display = "none"; }
function setMsg(t) { const m = document.getElementById("cg-msg"); if (m) m.textContent = t || ""; }

function setChip(text, isErr) {
  if (!chip) {
    chip = document.createElement("button");
    chip.id = "cg-chip";
    chip.type = "button";
    chip.setAttribute("dir", "rtl");
    chip.addEventListener("click", onChipClick);
    document.body.appendChild(chip);
  }
  chip.className = isErr ? "err" : "";
  chip.textContent = "☁ " + text;
  chip.title = currentEmail ? ("الحساب: " + currentEmail + " — اضغط لتسجيل الخروج") : text;
}

function showToast(txt) {
  if (!toastBox) {
    toastBox = document.createElement("div");
    toastBox.id = "cg-toast";
    toastBox.innerHTML = "<span></span>";
    document.body.appendChild(toastBox);
  }
  toastBox.firstChild.textContent = txt;
  toastBox.style.display = "flex";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.style.display = "none"; }, 3500);
}

/* ---------- نقل بيانات الجهاز لحساب (بموافقة صريحة) ---------- */
function askMigrate(onYes) {
  if (askBox) askBox.remove();
  askBox = document.createElement("div");
  askBox.id = "cg-ask";
  askBox.setAttribute("dir", "rtl");
  askBox.innerHTML =
    '<p>في بيانات على الجهاز ده من غير حساب. تحب تنقلها لحسابك الحالي؟ لو مش بياناتك، اختار «مش دلوقتي».</p>' +
    '<div class="row"><button class="yes" type="button">انقلها لحسابي</button><button class="no" type="button">مش دلوقتي</button></div>';
  document.body.appendChild(askBox);
  askBox.querySelector(".yes").addEventListener("click", () => { askBox.remove(); askBox = null; onYes(); });
  askBox.querySelector(".no").addEventListener("click", () => { askBox.remove(); askBox = null; });
}

/* ---------- حالة ---------- */
let uid = null, currentEmail = "", unsub = null, pushTimer = null, suppress = false, skipped = false, ready = false;

function localAt(key) {
  try { const o = JSON.parse(localStorage.getItem(key || KEY) || "{}"); return String(o && o.at ? o.at : ""); } catch (e) { return ""; }
}

const origSetItem = Storage.prototype.setItem;
Storage.prototype.setItem = function (k, v) {
  const r = origSetItem.call(this, k, v);
  if (k === KEY && !suppress && ready) schedulePush();
  return r;
};

function schedulePush() { clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 900); }

async function pushNow() {
  if (!db || !uid) return;
  const raw = localStorage.getItem(KEY);
  if (!raw) return;
  try {
    await setDoc(doc(db, "apps", APP_ID, "users", uid), {
      data: raw, at: localAt() || new Date().toISOString(), updatedAt: serverTimestamp()
    }, { merge: true });
    if (askBox) { askBox.remove(); askBox = null; }
    setChip(navigator.onLine ? "متزامن" : "هيتزامن أول ما النت يرجع", !navigator.onLine);
  } catch (e) { setChip("المزامنة متوقفة — البيانات محفوظة على الجهاز", true); }
}

function applyCloud(raw) {
  const prev = localStorage.getItem(KEY);
  if (prev && prev !== raw) {
    try { origSetItem.call(localStorage, KEY + ".conflict." + (localAt() || Date.now()), prev); } catch (e) {}
  }
  suppress = true;
  try { origSetItem.call(localStorage, KEY, raw); } catch (e) {}
  suppress = false;
  showToast("جبت آخر نسخة من السحابة، الصفحة هتتحدث");
  setTimeout(() => location.reload(), 800);
}

function attachListener() {
  if (!db || !uid) return;
  if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
  unsub = onSnapshot(doc(db, "apps", APP_ID, "users", uid), (snap) => {
    if (!snap.exists() || snap.metadata.hasPendingWrites) return;
    const cloud = snap.data() || {};
    const cloudRaw = typeof cloud.data === "string" ? cloud.data : "";
    const cur = localStorage.getItem(KEY) || "";
    if (!cloudRaw) return;
    if (cloudRaw === cur) { setChip("متزامن", false); return; }
    if (String(cloud.at || "") > localAt()) applyCloud(cloudRaw);
  }, () => setChip("المزامنة متوقفة — البيانات محفوظة على الجهاز", true));
}

async function reconcile() {
  if (!db || !uid) return;
  const ref = doc(db, "apps", APP_ID, "users", uid);
  const localRaw = localStorage.getItem(KEY);
  let snap = null, failed = false;
  try { snap = await getDoc(ref); } catch (e) { failed = true; }
  if (failed) { setChip("من غير نت — هيزامن أول ما يرجع", false); attachListener(); return; }

  if (snap && snap.exists()) {
    const cloud = snap.data() || {};
    const cloudRaw = typeof cloud.data === "string" ? cloud.data : "";
    const cloudAt = String(cloud.at || "");
    if (cloudRaw) {
      if (!localRaw) { applyCloud(cloudRaw); return; }
      if (cloudRaw !== localRaw && cloudAt && cloudAt > localAt()) { applyCloud(cloudRaw); return; }
      if (cloudRaw !== localRaw) { await pushNow(); }
    } else if (localRaw) { await pushNow(); }
  } else if (localRaw) {
    /* أول مرة للحساب ده على الجهاز ده: بيانات المتجر بتاعه هو، تنرفع عادي */
    await pushNow();
    showToast("بيانات حسابك على الجهاز اترفعت");
  } else {
    /* مفيش بيانات للحساب. لو في بيانات ضيف على الجهاز، منرفعهاش لوحدنا */
    const guestRaw = localStorage.getItem(BASE_KEY);
    if (guestRaw) {
      setChip("فيه بيانات على الجهاز من غير حساب", false);
      askMigrate(async () => {
        suppress = true;
        try { origSetItem.call(localStorage, KEY, guestRaw); } catch (e) {}
        suppress = false;
        await pushNow();
        location.reload();
      });
    }
  }
  setChip("متزامن", false);
  attachListener();
}

async function doSignIn() {
  if (!auth) { setMsg("مش قادر أوصل لخدمة الدخول. جرّب تحدّث الصفحة."); return; }
  setMsg("");
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    const code = (e && e.code) || "";
    if (code === "auth/popup-blocked" || code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" || code === "auth/operation-not-supported-in-this-environment") {
      try { await signInWithRedirect(auth, provider); } catch (e2) { setMsg("مش قادر أفتح صفحة الدخول: " + ((e2 && e2.code) || "")); }
    } else if (code === "auth/unauthorized-domain") { setMsg("الدومين ده مش مصرّح بيه في Firebase (Authorized domains)."); }
    else if (code === "auth/network-request-failed") { setMsg("النت واقف. جرّب تاني لما يرجع."); }
    else { setMsg("حصلت مشكلة في الدخول: " + (code || (e && e.message) || "")); }
  }
}

function onChipClick() {
  if (!uid) { showGate(); return; }
  if (confirm("تسجيل الخروج من الحساب؟ بياناتك هتفضل على النت، والجهاز هيرجع لبيانات من غير حساب.")) {
    signOut(auth).catch(() => {});
  }
}

/* ---------- تشغيل ---------- */
if (auth) {
  onAuthStateChanged(auth, async (user) => {
    const stored = localStorage.getItem(UID_KEY) || "";
    if (user) {
      if (stored !== user.uid) {
        /* حساب مختلف عن اللي الجهاز كان عليه: نثبته ونعيد التحميل عشان البرنامج يقرأ متجره */
        try { origSetItem.call(localStorage, UID_KEY, user.uid); } catch (e) {}
        location.reload();
        return;
      }
      uid = user.uid; currentEmail = user.email || ""; KEY = keyFor(uid); skipped = false;
      hideGate(); setChip("بفتح بياناتك…", false);
      try { await reconcile(); } catch (e) { window.__cloudLastError = String((e && e.stack) || e); setChip("المزامنة متوقفة — البيانات محفوظة على الجهاز", true); }
      ready = true;
    } else {
      uid = null; currentEmail = ""; ready = false;
      if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
      if (stored) { try { localStorage.removeItem(UID_KEY); } catch (e) {} location.reload(); return; }
      if (!skipped) showGate();
    }
  });
  getRedirectResult(auth).catch(() => {});
} else {
  showToast("المزامنة مش متاحة دلوقتي — البرنامج شغال على بيانات الجهاز");
}

window.addEventListener("online", () => { if (uid) pushNow(); });
window.addEventListener("offline", () => { if (uid) setChip("من غير نت — البيانات محفوظة وهتترفع لوحدها", true); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && uid && pushTimer) { clearTimeout(pushTimer); pushNow(); }
});
