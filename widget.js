/* Eco Pharma assistant widget: floating chat bubble + quote tray.
   Embed: <script src="https://eco-api-nu.vercel.app/widget.js" async></script>
   Browsing and chat are open to everyone, prices are never shown. Sending a quote needs a logged-in, approved customer;
   others can send the list through WhatsApp. A sent quote lands in the staff review queue (never confirmed automatically). */
(function () {
  if (window.__ecoAssistantWidget) return;
  window.__ecoAssistantWidget = true;

  const BASE = "https://eco-api-nu.vercel.app";
  const WA_NUM = "201010400221";
  const LOGO = "https://ecopharma.cc/web/image/6670-66c2a0e4/%D9%84%D9%88%D8%AC%D9%88.jpg";
  const LS_TOKEN = "eco_widget_token", LS_TRAY = "eco_widget_tray";

  const host = document.createElement("div");
  host.setAttribute("dir", "rtl");
  host.style.cssText = "position:fixed;bottom:0;right:0;z-index:2147483000;font-family:'Segoe UI',Tahoma,Arial,sans-serif;";
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `<style>
*{box-sizing:border-box;margin:0;padding:0;font-family:inherit}
.bubble{position:fixed;bottom:18px;right:18px;width:58px;height:58px;border-radius:50%;border:none;cursor:pointer;background:linear-gradient(135deg,#0d5c3f,#128a5c);box-shadow:0 4px 14px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;transition:transform .15s}
.bubble:hover{transform:scale(1.06)}
.bubble svg{width:28px;height:28px;fill:#fff}
.bubble .closeic{display:none}
:host(.open) .bubble .chatic{display:none}:host(.open) .bubble .closeic{display:block}
.dot{position:absolute;top:-2px;left:-2px;background:#e5484d;color:#fff;font-size:11px;font-weight:700;min-width:20px;height:20px;border-radius:10px;display:none;align-items:center;justify-content:center;padding:0 5px}
.panel{position:fixed;bottom:86px;right:14px;width:min(380px,calc(100vw - 28px));height:min(580px,calc(100dvh - 120px));background:#eef3f0;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden}
:host(.open) .panel{display:flex}
header{background:linear-gradient(135deg,#0d5c3f,#128a5c);color:#fff;padding:10px 12px;display:flex;align-items:center;gap:8px}
header img{width:34px;height:34px;border-radius:50%;background:#fff;object-fit:contain}
header .t{flex:1;min-width:0}header h1{font-size:15px;font-weight:700}header .sub{font-size:11px;opacity:.85;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hbtn{position:relative;background:rgba(255,255,255,.18);border:none;color:#fff;border-radius:16px;font-size:12px;padding:6px 10px;cursor:pointer;white-space:nowrap}
.hbtn .n{background:#ffd166;color:#4d3800;border-radius:9px;padding:0 6px;font-weight:700;margin-inline-start:4px}
.note{background:#fff8e1;color:#6d5b00;font-size:11px;line-height:1.6;padding:6px 12px;border-bottom:1px solid #f0e3b0}
.view{display:none;flex:1;min-height:0;flex-direction:column}
.panel[data-view=chat] .v-chat,.panel[data-view=tray] .v-tray,.panel[data-view=auth] .v-auth{display:flex}
.chat{flex:1;overflow-y:auto;padding:12px 10px;display:flex;flex-direction:column;gap:8px}
.msg{max-width:88%;padding:8px 11px;border-radius:12px;font-size:13.5px;line-height:1.75;white-space:pre-wrap;word-break:break-word}
.msg.user{align-self:flex-start;background:#128a5c;color:#fff;border-bottom-left-radius:4px}
.msg.bot{align-self:flex-end;background:#fff;border:1px solid #dde7e1;border-bottom-right-radius:4px}
.chips{align-self:flex-end;max-width:96%;display:flex;flex-direction:column;gap:5px;width:96%}
.chip{background:#fff;border:1px solid #cfe0d6;border-radius:9px;padding:6px 9px;font-size:12px;display:flex;flex-direction:column;gap:5px}
.chip .top{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.chip .nm{font-weight:600}.chip .cd{color:#7a8a80;font-size:11px}.chip .ok{color:#0d7a45;font-size:11px;font-weight:700}.chip .no{color:#b3402e;font-size:11px;font-weight:700}
.chip .add{display:flex;align-items:center;gap:6px}
.q{display:flex;align-items:center;border:1px solid #cfe0d6;border-radius:14px;overflow:hidden}
.q button{background:#f3f8f5;border:none;width:26px;height:26px;font-size:15px;cursor:pointer;color:#0d5c3f}
.q span{min-width:28px;text-align:center;font-size:12.5px;font-weight:600}
.addbtn{background:#128a5c;color:#fff;border:none;border-radius:14px;font-size:12px;padding:5px 12px;cursor:pointer}
.addbtn.done{background:#0d7a45}
.typing{align-self:flex-end;display:none;gap:4px;padding:8px 12px;background:#fff;border-radius:12px;border:1px solid #dde7e1;margin:0 10px 6px}
.typing span{width:6px;height:6px;border-radius:50%;background:#9db5a8;animation:b 1.2s infinite}
.typing span:nth-child(2){animation-delay:.2s}.typing span:nth-child(3){animation-delay:.4s}
@keyframes b{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-4px)}}
.sugg{display:flex;gap:5px;flex-wrap:wrap;padding:0 10px 6px}
.sugg button{background:#fff;border:1px solid #cfe0d6;color:#0d5c3f;border-radius:15px;font-size:11.5px;padding:5px 10px;cursor:pointer}
.review{display:none;margin:0 10px 6px;background:#0d5c3f;color:#fff;text-align:center;border:none;font-weight:700;font-size:13px;padding:9px;border-radius:10px;cursor:pointer}
.bar{display:flex;gap:7px;padding:8px 10px calc(8px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #dde7e1}
.bar textarea{flex:1;border:1px solid #cfe0d6;border-radius:18px;padding:9px 13px;font-size:13.5px;outline:none;resize:none;max-height:90px}
.bar textarea:focus{border-color:#128a5c}
.bar .send{background:#128a5c;color:#fff;border:none;border-radius:50%;width:40px;height:40px;font-size:16px;cursor:pointer;flex-shrink:0}
.bar .send:disabled{background:#9db5a8}
.pg{flex:1;overflow-y:auto;padding:12px}
.pg h2{font-size:15px;color:#0d5c3f;margin-bottom:8px}
.row{background:#fff;border:1px solid #dde7e1;border-radius:10px;padding:8px 10px;margin-bottom:7px;display:flex;align-items:center;gap:8px}
.row .nm{flex:1;font-size:12.5px;font-weight:600}.row .cd{font-size:11px;color:#7a8a80}
.row .rm{background:none;border:none;color:#b3402e;font-size:18px;cursor:pointer}
.pg textarea,.pg input{width:100%;border:1px solid #cfe0d6;border-radius:10px;padding:9px 11px;font-size:13.5px;outline:none;margin-bottom:8px}
.btn{display:block;width:100%;border:none;border-radius:10px;padding:10px;font-weight:700;font-size:13.5px;cursor:pointer;text-align:center;text-decoration:none;margin-top:6px;color:#fff;background:#0d5c3f}
.btn.wa{background:#25d366}.btn.ghost{background:#fff;color:#0d5c3f;border:1px solid #cfe0d6}
.hint{font-size:11.5px;color:#4a5c52;line-height:1.7;margin:4px 0 8px}
.err{color:#b3402e;font-size:12px;margin-bottom:6px;min-height:0}
.okbox{background:#e6f6ec;border:1px solid #b6e2c6;color:#0d5c3f;border-radius:10px;padding:12px;font-size:13px;line-height:1.8}
.tabs{display:flex;gap:6px;margin-bottom:10px}.tabs button{flex:1;padding:7px;border-radius:9px;border:1px solid #cfe0d6;background:#fff;font-size:12.5px;cursor:pointer}.tabs button.on{background:#128a5c;color:#fff;border-color:#128a5c}
</style>
<button class="bubble" aria-label="مساعد إيكو فارما">
<svg class="chatic" viewBox="0 0 24 24"><path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm-9 9H7V9h4zm6 0h-4V9h4z"/></svg>
<svg class="closeic" viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>
<span class="dot"></span></button>
<div class="panel" data-view="chat">
<header><img src="${LOGO}" alt="" onerror="this.style.display='none'">
<div class="t"><h1>مساعد إيكو فارما</h1><div class="sub">مستلزمات وأجهزة المعامل الطبية</div></div>
<button class="hbtn h-tray">طلبي<span class="n">0</span></button><button class="hbtn h-acc">دخول</button></header>
<div class="note">مساعد آلي تجريبي: يجيب عن المنتجات والتوفر. بلا أسعار وبلا استشارات طبية. التأكيد النهائي من فريق المبيعات.</div>
<div class="view v-chat"><div class="chat"></div><div class="typing"><span></span><span></span><span></span></div>
<div class="sugg"></div><button class="review">راجع طلبك وأرسله</button>
<div class="bar"><textarea rows="1" placeholder="اكتب سؤالك هنا…"></textarea><button class="send" title="إرسال">➤</button></div></div>
<div class="view v-tray"><div class="pg"></div></div>
<div class="view v-auth"><div class="pg"></div></div>
</div>`;
  document.body ? document.body.appendChild(host) : document.documentElement.appendChild(host);

  const $ = (s) => root.querySelector(s);
  const panel = $(".panel"), chat = $(".chat"), typing = $(".typing"), input = $("textarea"), sendBtn = $(".send");
  const trayPg = $(".v-tray .pg"), authPg = $(".v-auth .pg"), dot = $(".dot"), hTray = $(".h-tray .n"), hAcc = $(".h-acc"), reviewBtn = $(".review");
  let token = localStorage.getItem(LS_TOKEN) || "";
  let me = null; // {lab,name,status}
  let tray = []; try { tray = JSON.parse(localStorage.getItem(LS_TRAY) || "[]"); } catch (e) { tray = []; }
  const history = [];

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const view = (v) => { panel.setAttribute("data-view", v); if (v === "tray") renderTray(); if (v === "auth") renderAuth(); };

  async function api(path, body, auth) {
    const headers = { "Content-Type": "application/json" };
    if (auth && token) headers.Authorization = "Bearer " + token;
    const r = await fetch(BASE + path, { method: "POST", headers, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch (e) {}
    return { status: r.status, body: j };
  }

  // ---------- tray ----------
  const approved = () => token && me && me.status === "approved";
  function saveLocal() { localStorage.setItem(LS_TRAY, JSON.stringify(tray)); }
  function refreshCounts() {
    const n = tray.length;
    hTray.textContent = n; dot.textContent = n; dot.style.display = n ? "flex" : "none";
    reviewBtn.style.display = n ? "block" : "none";
    reviewBtn.textContent = "راجع طلبك وأرسله (" + n + ")";
    hAcc.textContent = me ? "حسابي" : "دخول";
  }
  async function syncUp() {
    if (!approved()) return;
    const r = await api("/api/tray", { action: "set", lines: tray.map((l) => ({ id: l.id, qty: l.qty })) }, true);
    if (r.status === 401) { me = me ? Object.assign(me, { status: "pending" }) : me; }
  }
  function changeQty(id, delta) {
    const l = tray.find((x) => x.id === id); if (!l) return;
    l.qty = Math.max(1, Math.min(9999, l.qty + delta)); saveLocal(); refreshCounts(); syncUp(); renderTray();
  }
  function removeLine(id) { tray = tray.filter((x) => x.id !== id); saveLocal(); refreshCounts(); syncUp(); renderTray(); }
  function addToTray(p, qty) {
    const l = tray.find((x) => x.id === p.id);
    if (l) l.qty = Math.min(9999, l.qty + qty); else tray.push({ id: p.id, name: p.name, code: p.code || "", qty });
    saveLocal(); refreshCounts(); syncUp();
  }
  const waText = () => "مرحبًا، أريد عرض سعر للأصناف دي:\n" + tray.map((l) => "- " + l.name + " × " + l.qty).join("\n");
  const waHref = () => "https://wa.me/" + WA_NUM + "?text=" + encodeURIComponent(tray.length ? waText() : "مرحبًا، أريد الاستفسار عن منتجاتكم");

  function qtyBox(initial, onChange) {
    const wrap = el("div", "q"); let v = initial;
    const minus = el("button", "", "−"), num = el("span", "", String(v)), plus = el("button", "", "+");
    minus.onclick = () => { v = Math.max(1, v - 1); num.textContent = v; onChange(v); };
    plus.onclick = () => { v = Math.min(9999, v + 1); num.textContent = v; onChange(v); };
    wrap.append(minus, num, plus); return wrap;
  }

  function renderTray() {
    trayPg.textContent = "";
    trayPg.append(el("h2", "", "طلب عرض السعر"));
    if (!tray.length) {
      trayPg.append(el("div", "hint", "الطلب فاضي. اسأل المساعد عن منتج واضغط \"أضف\"."));
      const b = el("button", "btn ghost", "رجوع للمحادثة"); b.onclick = () => view("chat"); trayPg.append(b); return;
    }
    tray.forEach((l) => {
      const row = el("div", "row"); const info = el("div", "nm", l.name);
      if (l.code) info.append(el("div", "cd", "كود " + l.code));
      const q = el("div", "q"); const m = el("button", "", "−"), n = el("span", "", String(l.qty)), p = el("button", "", "+");
      m.onclick = () => changeQty(l.id, -1); p.onclick = () => changeQty(l.id, 1); q.append(m, n, p);
      const rm = el("button", "rm", "×"); rm.title = "حذف"; rm.onclick = () => removeLine(l.id);
      row.append(info, q, rm); trayPg.append(row);
    });
    trayPg.append(el("div", "hint", "الأسعار مش بتظهر هنا. فريق المبيعات هيراجع الطلب ويرد عليك بعرض السعر."));
    if (approved()) {
      const note = el("textarea"); note.rows = 2; note.placeholder = "ملاحظة للفريق (اختياري)"; trayPg.append(note);
      const err = el("div", "err");
      const go = el("button", "btn", "تأكيد وإرسال لفريق المبيعات");
      go.onclick = async () => {
        go.disabled = true; go.textContent = "جاري الإرسال…"; err.textContent = "";
        await syncUp();
        const r = await api("/api/tray", { action: "submit", note: note.value }, true);
        if (r.status === 200 && r.body.ok) {
          tray = []; saveLocal(); refreshCounts(); trayPg.textContent = "";
          const ok = el("div", "okbox", "تم إرسال طلبك ✅\nرقم الطلب: " + r.body.ref + "\nفريق المبيعات هيراجعه ويرد عليك بعرض السعر. مفيش حاجة اتأكدت لسه.");
          ok.style.whiteSpace = "pre-wrap"; trayPg.append(ok);
          const b = el("button", "btn ghost", "رجوع للمحادثة"); b.onclick = () => view("chat"); trayPg.append(b);
        } else {
          go.disabled = false; go.textContent = "تأكيد وإرسال لفريق المبيعات";
          err.textContent = r.status === 429 ? "وصلت للحد اليومي للطلبات. كلمنا واتساب." : r.status === 401 ? "حسابك مش مفعّل لسه." : "حصل خطأ. جرب تاني أو ابعت الطلب واتساب.";
        }
      };
      trayPg.append(err, go);
      const wa = el("a", "btn wa", "💬 أو ابعت القايمة واتساب"); wa.href = waHref(); wa.target = "_blank"; wa.rel = "noopener"; trayPg.append(wa);
    } else {
      trayPg.append(el("div", "hint", me && me.status !== "approved" ? "حسابك في انتظار موافقة الفريق. لحد ما يتفعل تقدر تبعت القايمة واتساب." : "لإرسال الطلب هنا لازم تسجل دخول. ولو مش عايز تسجل تقدر تطلب واتساب."));
      if (!me) { const l = el("button", "btn", "تسجيل الدخول / حساب جديد"); l.onclick = () => view("auth"); trayPg.append(l); }
      const wa = el("a", "btn wa", "💬 اطلب عبر واتساب"); wa.href = waHref(); wa.target = "_blank"; wa.rel = "noopener"; trayPg.append(wa);
    }
    const back = el("button", "btn ghost", "رجوع للمحادثة"); back.onclick = () => view("chat"); trayPg.append(back);
  }

  // ---------- account ----------
  function renderAuth(mode) {
    authPg.textContent = "";
    if (me) {
      authPg.append(el("h2", "", "حسابي"));
      authPg.append(el("div", "hint", me.lab + " - " + me.name + "\n" + (me.status === "approved" ? "الحساب مفعّل ✅" : "في انتظار موافقة الفريق")));
      authPg.lastChild.style.whiteSpace = "pre-wrap";
      const out = el("button", "btn ghost", "تسجيل خروج"); out.onclick = () => { token = ""; me = null; localStorage.removeItem(LS_TOKEN); refreshCounts(); view("chat"); };
      const back = el("button", "btn ghost", "رجوع للمحادثة"); back.onclick = () => view("chat");
      authPg.append(out, back); return;
    }
    mode = mode || "login";
    const tabs = el("div", "tabs"); const a = el("button", mode === "login" ? "on" : "", "دخول"), b = el("button", mode === "register" ? "on" : "", "حساب جديد");
    a.onclick = () => renderAuth("login"); b.onclick = () => renderAuth("register"); tabs.append(a, b); authPg.append(tabs);
    const f = {};
    const field = (k, ph, type) => { const i = el("input"); i.placeholder = ph; if (type) i.type = type; i.setAttribute("autocomplete", "off"); f[k] = i; authPg.append(i); };
    if (mode === "register") { field("lab", "اسم المعمل"); field("name", "اسمك"); }
    field("phone", "رقم الموبايل", "tel"); field("pin", "كلمة السر (6 أرقام)", "password"); f.pin.inputMode = "numeric"; f.pin.maxLength = 6;
    if (mode === "register") authPg.append(el("div", "hint", "بعد التسجيل الفريق بيفعّل حسابك، وبعدها تقدر تبعت الطلبات."));
    const err = el("div", "err"); authPg.append(err);
    const go = el("button", "btn", mode === "login" ? "دخول" : "تسجيل");
    go.onclick = async () => {
      err.textContent = ""; go.disabled = true;
      const body = { action: mode, phone: f.phone.value, pin: f.pin.value };
      if (mode === "register") { body.lab = f.lab.value; body.name = f.name.value; }
      const r = await api("/api/widget-auth", body);
      go.disabled = false;
      if (r.status !== 200) { const m = { bad_phone: "رقم الموبايل مش صحيح", bad_pin: "كلمة السر لازم 6 أرقام", bad_fields: "اكتب اسم المعمل واسمك", phone_exists: "الرقم ده مسجل. ادخل بدل التسجيل", bad_credentials: "الرقم أو كلمة السر غلط", locked: "محاولات كتير. جرب بعد 15 دقيقة" }; err.textContent = m[r.body.error] || "حصل خطأ، جرب تاني"; return; }
      if (mode === "register") { renderAuth("login"); authPg.insertBefore(el("div", "okbox", "تم التسجيل ✅ الفريق هيفعّل حسابك. بعدها ادخل بنفس الرقم."), authPg.firstChild.nextSibling); return; }
      token = r.body.token; localStorage.setItem(LS_TOKEN, token); me = r.body.user; await afterLogin(); view(tray.length ? "tray" : "chat");
    };
    authPg.append(go);
    const back = el("button", "btn ghost", "رجوع"); back.onclick = () => view("chat"); authPg.append(back);
  }
  async function afterLogin() {
    refreshCounts();
    if (!approved()) return;
    const g = await api("/api/tray", { action: "get" }, true);
    if (g.status === 200) {
      const merged = new Map();
      (g.body.lines || []).concat(tray).forEach((l) => { const o = merged.get(l.id); merged.set(l.id, o ? { id: l.id, name: l.name, code: l.code, qty: Math.min(9999, o.qty + l.qty) } : { id: l.id, name: l.name, code: l.code, qty: l.qty }); });
      tray = Array.from(merged.values()); saveLocal();
      const s = await api("/api/tray", { action: "set", lines: tray.map((l) => ({ id: l.id, qty: l.qty })) }, true);
      if (s.status === 200) { tray = s.body.lines; saveLocal(); }
    }
    refreshCounts();
  }
  async function restore() {
    if (!token) { refreshCounts(); return; }
    const r = await api("/api/widget-auth", { action: "me" }, true);
    if (r.status === 200) { me = r.body.user; await afterLogin(); } else { token = ""; localStorage.removeItem(LS_TOKEN); }
    refreshCounts();
  }

  // ---------- chat ----------
  function addMsg(text, who) { const d = el("div", "msg " + who, text); chat.append(d); chat.scrollTop = chat.scrollHeight; }
  function addChips(products) {
    if (!products || !products.length) return;
    const box = el("div", "chips");
    products.forEach((p) => {
      const c = el("div", "chip"); const top = el("div", "top"); top.append(el("span", "nm", p.name));
      if (p.code) top.append(el("span", "cd", "كود " + p.code));
      if (p.available === true) top.append(el("span", "ok", "متوفر")); else if (p.available === false) top.append(el("span", "no", "غير متوفر"));
      let qty = 1; const add = el("div", "add"); const ab = el("button", "addbtn", "+ أضف للطلب");
      add.append(qtyBox(1, (v) => { qty = v; }), ab);
      ab.onclick = () => { addToTray(p, qty); ab.textContent = "✓ اتضاف (" + (tray.find((x) => x.id === p.id) || { qty }).qty + ")"; ab.classList.add("done"); };
      c.append(top, add); box.append(c);
    });
    chat.append(box); chat.scrollTop = chat.scrollHeight;
  }
  function send() {
    const text = input.value.trim(); if (!text) return;
    input.value = ""; addMsg(text, "user"); history.push({ role: "user", text });
    typing.style.display = "flex"; sendBtn.disabled = true;
    fetch(BASE + "/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, history: history.slice(-6) }) })
      .then((r) => r.json())
      .then((j) => { const reply = j.reply || j.error || "حصل خطأ، جرب تاني."; addMsg(reply, "bot"); history.push({ role: "assistant", text: reply }); addChips(j.products); })
      .catch(() => addMsg("مفيش اتصال دلوقتي. جرب تاني أو كلمنا واتساب.", "bot"))
      .finally(() => { typing.style.display = "none"; sendBtn.disabled = false; input.focus(); });
  }

  ["عندكم جوانتيات؟", "كحول إيثيلي متوفر؟", "إيه منتجات الميكروبيولوجي؟"].forEach((s) => {
    const b = el("button", "", s); b.onclick = () => { input.value = s; send(); }; $(".sugg").append(b);
  });
  $(".bubble").onclick = () => { host.classList.toggle("open"); if (host.classList.contains("open")) { view("chat"); input.focus(); } };
  $(".h-tray").onclick = () => view("tray");
  $(".h-acc").onclick = () => view("auth");
  reviewBtn.onclick = () => view("tray");
  sendBtn.onclick = send;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });

  addMsg("أهلًا بيك في إيكو فارما 👋\nاسألني عن أي منتج معملي واضغط \"أضف للطلب\" على اللي يناسبك. الأسعار بيرد بيها فريق المبيعات بعد مراجعة طلبك.", "bot");
  refreshCounts(); restore();
})();
