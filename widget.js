/* Eco Pharma assistant widget — floating chat bubble.
   Embed on any page with one line:
   <script src="https://eco-api-nu.vercel.app/widget.js" async></script>
   Talks to POST /api/assistant (read-only Odoo, prices hidden, WhatsApp ordering). */
(function () {
  if (window.__ecoAssistantWidget) return;
  window.__ecoAssistantWidget = true;

  var API = "https://eco-api-nu.vercel.app/api/assistant";
  var WA = "https://wa.me/201010400221?text=" + encodeURIComponent("مرحبًا، أريد الاستفسار عن منتجاتكم");
  var LOGO = "https://ecopharma.cc/web/image/6670-66c2a0e4/%D9%84%D9%88%D8%AC%D9%88.jpg";

  var host = document.createElement("div");
  host.setAttribute("dir", "rtl");
  host.style.cssText = "position:fixed;bottom:0;inset-inline-end:0;z-index:2147483000;font-family:'Segoe UI',Tahoma,Arial,sans-serif;";
  var root = host.attachShadow({ mode: "open" });

  root.innerHTML =
    '<style>' +
    '*{box-sizing:border-box;margin:0;padding:0;font-family:inherit}' +
    '.bubble{position:fixed;bottom:18px;inset-inline-end:18px;width:58px;height:58px;border-radius:50%;border:none;cursor:pointer;' +
    'background:linear-gradient(135deg,#0d5c3f,#128a5c);box-shadow:0 4px 14px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;transition:transform .15s}' +
    '.bubble:hover{transform:scale(1.06)}' +
    '.bubble svg{width:28px;height:28px;fill:#fff}' +
    '.bubble .closeic{display:none}' +
    '.open .bubble .chatic{display:none}.open .bubble .closeic{display:block}' +
    '.panel{position:fixed;bottom:86px;inset-inline-end:14px;width:min(380px,calc(100vw - 28px));height:min(560px,calc(100dvh - 120px));' +
    'background:#eef3f0;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden}' +
    '.open .panel{display:flex}' +
    'header{background:linear-gradient(135deg,#0d5c3f,#128a5c);color:#fff;padding:10px 12px;display:flex;align-items:center;gap:9px}' +
    'header img{width:34px;height:34px;border-radius:50%;background:#fff;object-fit:contain}' +
    'header .t{flex:1}header h1{font-size:15px;font-weight:700}header .sub{font-size:11px;opacity:.85;margin-top:1px}' +
    '.badge{background:#ffd166;color:#4d3800;font-size:10px;font-weight:700;padding:2px 8px;border-radius:14px;white-space:nowrap}' +
    '.note{background:#fff8e1;color:#6d5b00;font-size:11px;line-height:1.6;padding:6px 12px;border-bottom:1px solid #f0e3b0}' +
    '.chat{flex:1;overflow-y:auto;padding:12px 10px;display:flex;flex-direction:column;gap:8px}' +
    '.msg{max-width:88%;padding:8px 11px;border-radius:12px;font-size:13.5px;line-height:1.75;white-space:pre-wrap;word-break:break-word}' +
    '.msg.user{align-self:flex-start;background:#128a5c;color:#fff;border-bottom-left-radius:4px}' +
    '.msg.bot{align-self:flex-end;background:#fff;border:1px solid #dde7e1;border-bottom-right-radius:4px}' +
    '.chips{align-self:flex-end;max-width:95%;display:flex;flex-direction:column;gap:5px}' +
    '.chip{background:#fff;border:1px solid #cfe0d6;border-radius:9px;padding:6px 10px;font-size:12px;display:flex;align-items:center;gap:7px}' +
    '.chip .nm{font-weight:600}.chip .cd{color:#7a8a80;font-size:11px}.chip .ok{color:#0d7a45;font-size:11px;font-weight:700}.chip .no{color:#b3402e;font-size:11px;font-weight:700}' +
    '.typing{align-self:flex-end;display:none;gap:4px;padding:8px 12px;background:#fff;border-radius:12px;border:1px solid #dde7e1}' +
    '.typing span{width:6px;height:6px;border-radius:50%;background:#9db5a8;animation:b 1.2s infinite}' +
    '.typing span:nth-child(2){animation-delay:.2s}.typing span:nth-child(3){animation-delay:.4s}' +
    '@keyframes b{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-4px)}}' +
    '.sugg{display:flex;gap:5px;flex-wrap:wrap;padding:0 10px 6px}' +
    '.sugg button{background:#fff;border:1px solid #cfe0d6;color:#0d5c3f;border-radius:15px;font-size:11.5px;padding:5px 10px;cursor:pointer;font-family:inherit}' +
    '.wa{display:block;margin:0 10px 8px;background:#25d366;color:#fff;text-align:center;text-decoration:none;font-weight:700;font-size:13px;padding:9px;border-radius:10px}' +
    '.bar{display:flex;gap:7px;padding:8px 10px calc(8px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #dde7e1}' +
    '.bar textarea{flex:1;border:1px solid #cfe0d6;border-radius:18px;padding:9px 13px;font-size:13.5px;font-family:inherit;outline:none;resize:none;max-height:90px}' +
    '.bar textarea:focus{border-color:#128a5c}' +
    '.bar button{background:#128a5c;color:#fff;border:none;border-radius:50%;width:40px;height:40px;font-size:16px;cursor:pointer;flex-shrink:0}' +
    '.bar button:disabled{background:#9db5a8}' +
    '</style>' +
    '<button class="bubble" aria-label="مساعد إيكو فارما">' +
    '<svg class="chatic" viewBox="0 0 24 24"><path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm-9 9H7V9h4zm6 0h-4V9h4z"/></svg>' +
    '<svg class="closeic" viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>' +
    '</button>' +
    '<div class="panel">' +
    '<header><img src="' + LOGO + '" alt="" onerror="this.style.display=\'none\'">' +
    '<div class="t"><h1>مساعد إيكو فارما</h1><div class="sub">مستلزمات وأجهزة المعامل الطبية</div></div>' +
    '<span class="badge">تجريبي</span></header>' +
    '<div class="note">مساعد آلي تجريبي: يجيب عن المنتجات والتوفر من كتالوج الشركة. بلا استشارات طبية، والطلب والتأكيد عبر واتساب فقط.</div>' +
    '<div class="chat"></div>' +
    '<div class="typing"><span></span><span></span><span></span></div>' +
    '<div class="sugg"></div>' +
    '<a class="wa" target="_blank" rel="noopener">💬 أكمل الطلب على واتساب</a>' +
    '<div class="bar"><textarea rows="1" placeholder="اكتب سؤالك هنا…"></textarea><button class="send" title="إرسال">➤</button></div>' +
    '</div>';

  document.body ? document.body.appendChild(host) : document.documentElement.appendChild(host);

  var chat = root.querySelector(".chat");
  var typing = root.querySelector(".typing");
  var input = root.querySelector("textarea");
  var sendBtn = root.querySelector(".send");
  var suggBox = root.querySelector(".sugg");
  root.querySelector(".wa").href = WA;
  var history = [];

  root.querySelector(".bubble").addEventListener("click", function () {
    host.classList.toggle("open");
    if (host.classList.contains("open")) input.focus();
  });

  ["عندكم جوانتيات؟", "كحول إيثيلي متوفر؟", "إيه منتجات الميكروبيولوجي؟"].forEach(function (s) {
    var b = document.createElement("button");
    b.textContent = s;
    b.addEventListener("click", function () { input.value = s; send(); });
    suggBox.appendChild(b);
  });

  function addMsg(text, who) {
    var d = document.createElement("div");
    d.className = "msg " + who;
    d.textContent = text;
    chat.appendChild(d);
    chat.scrollTop = chat.scrollHeight;
  }

  function addChips(products) {
    if (!products || !products.length) return;
    var box = document.createElement("div");
    box.className = "chips";
    products.forEach(function (p) {
      var c = document.createElement("div");
      c.className = "chip";
      var nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = p.name;
      c.appendChild(nm);
      if (p.code) { var cd = document.createElement("span"); cd.className = "cd"; cd.textContent = "كود " + p.code; c.appendChild(cd); }
      if (p.available === true) { var a = document.createElement("span"); a.className = "ok"; a.textContent = "متوفر"; c.appendChild(a); }
      else if (p.available === false) { var a2 = document.createElement("span"); a2.className = "no"; a2.textContent = "غير متوفر"; c.appendChild(a2); }
      box.appendChild(c);
    });
    chat.appendChild(box);
    chat.scrollTop = chat.scrollHeight;
  }

  function send() {
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    addMsg(text, "user");
    history.push({ role: "user", text: text });
    typing.style.display = "flex";
    sendBtn.disabled = true;
    fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, history: history.slice(-6) }),
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var reply = j.reply || j.error || "حصل خطأ، جرب تاني.";
        addMsg(reply, "bot");
        history.push({ role: "assistant", text: reply });
        addChips(j.products);
      })
      .catch(function () { addMsg("مفيش اتصال دلوقتي. جرب تاني أو كلمنا واتساب.", "bot"); })
      .finally(function () { typing.style.display = "none"; sendBtn.disabled = false; input.focus(); });
  }

  sendBtn.addEventListener("click", send);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  });

  addMsg("أهلًا بيك في إيكو فارما 👋\nاسألني عن أي منتج معملي: كيماويات، أنابيب، أجهزة، مستلزمات… والطلب بيتم على واتساب.", "bot");
})();
