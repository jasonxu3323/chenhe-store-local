"use strict";
/* 斜杠青年账号发卡站 — 本地版前端（原生 JS，无框架）。
   与本地 REST API 对接：POST /api/<action>，与空间版动作一一对应。 */

// ---------------- utils
const $ = (sel, el) => (el || document).querySelector(sel);
const app = $("#app");
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function yuan(cents) {
  if (cents == null) return "—";
  const v = cents / 100;
  return "¥" + (Number.isInteger(v) ? String(v) : v.toFixed(2));
}
function fmtTime(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  return d.toLocaleString("zh-CN", { hour12: false });
}
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  $("#toastRoot").appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
async function api(action, args, opts) {
  args = args || {}; opts = opts || {};
  const headers = { "Content-Type": "application/json" };
  const bt = localStorage.getItem("sk_buyer_token");
  if (bt) headers["X-Buyer-Token"] = bt;
  const at = sessionStorage.getItem("sk_admin_token");
  if (at && opts.admin !== false) headers["X-Admin-Token"] = at;
  const res = await fetch("/api/" + action, {
    method: "POST", headers, body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("请求失败 " + res.status));
  return data;
}

const STATUS_TEXT = {
  pending: "待付款", confirming: "待确认收款", paid: "已付款 · 待发货",
  delivered: "已发货", cancelled: "已取消", refunded: "已退款",
};
const TYPE_TEXT = { recharge: "代充", card: "卡密", account: "成品号" };

// ---------------- tutorials (data in tutorials.js)
function tutorialById(id) {
  return window.TUTORIALS.find((t) => t.id === id) || window.TUTORIALS[0];
}
function resolveTutorialId(input) {
  const name = input.name || "", category = input.category || "", deliveryType = input.deliveryType || "";
  if (category === "TikTok 系列" || name.startsWith("TikTok")) return "tiktok-account";
  if (category === "Muse 系列" || name.startsWith("Muse")) {
    if (name.includes("邀请码")) return "muse-invite";
    if (name.includes("助力")) return "muse-boost";
    if (name.includes("成品号")) return "muse-account";
  }
  if (deliveryType === "recharge") return "recharge";
  if (deliveryType === "card") return "card";
  if (deliveryType === "account") return "account-generic";
  if (name.includes("代充") || name.includes("直充") || name.includes("订阅开通") || name.includes("点数额度充值")) return "recharge";
  if (name.includes("卡密") || name.includes("长卡") || name.includes("月卡")) return "card";
  if (name.includes("成品号") || name.includes("白号") || name.includes("千粉号") || name.includes("下机号")) return "account-generic";
  return "after-sales";
}
function diagramHtml(t) {
  if (!t.diagram) return "";
  const segs = t.diagram.segments.map((s) =>
    `<div class="seg" style="border-color:${esc(s.color)}">
       <div class="lb" style="color:${esc(s.color)}">${esc(s.label)}</div>
       <div class="sm mono">${esc(s.sample)}</div>
     </div>`).join("");
  const rows = t.diagram.mapping.map((m) =>
    `<tr><td style="white-space:nowrap">${esc(m.field)}</td><td>${esc(m.target)}</td></tr>`).join("");
  return `<h3>发货样例标注图（示意）</h3><div class="diagram">${segs}</div>
    <table class="tbl"><tr><th>字段</th><th>登录时填到哪</th></tr>${rows}</table>`;
}
function tutorialHtml(t, opts) {
  opts = opts || {};
  return `
  ${opts.backLink ? `<button class="linklike" data-act="back-tutorials">← 返回教程中心</button>` : ""}
  <h2 style="margin-top:10px">${esc(t.title)}</h2>
  <p class="muted small">${esc(t.appliesTo)}</p>
  ${t.warrantyNote ? `<div class="warranty">⚠ ${esc(t.warrantyNote)}</div>` : ""}
  <h3>发货形式</h3>
  <div class="delivery-box"><pre>${esc((t.deliveryFormat || []).join("\n"))}</pre></div>
  <p class="small muted">${esc(t.deliveryNote || "")}</p>
  ${diagramHtml(t)}
  <h3>操作步骤</h3>
  <div class="stepcards">${(t.steps || []).map((s) => `<div class="stepcard">${esc(s)}</div>`).join("")}</div>
  ${t.faq && t.faq.length ? `<h3>常见问题</h3>` + t.faq.map((f) =>
    `<details class="faq"><summary>${esc(f.q)}</summary><p class="small">${esc(f.a)}</p></details>`).join("") : ""}
  ${t.notes && t.notes.length ? `<h3>注意事项</h3><ul class="small">${t.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}`;
}

// ---------------- modal
function openModal(html) {
  $("#modalRoot").innerHTML =
    `<div class="modal-mask"><div class="modal">
       <button class="btn grey sm x" data-act="close-modal">✕</button>${html}</div></div>`;
  $(".modal-mask").addEventListener("mousedown", (e) => {
    if (e.target.classList.contains("modal-mask")) closeModal();
  });
}
function closeModal() { $("#modalRoot").innerHTML = ""; }
document.addEventListener("click", (e) => {
  const nav = e.target.closest("[data-nav]");
  if (nav) { navigate(nav.dataset.nav); return; }
  const act = e.target.closest("[data-act]");
  if (act && act.dataset.act === "close-modal") closeModal();
  if (act && act.dataset.act === "back-tutorials") renderTutorials();
});

// ---------------- routing
let currentView = "home";
function navigate(nav) {
  if (nav.startsWith("tutorial:")) { renderTutorial(nav.slice("tutorial:".length)); return; }
  currentView = nav;
  document.querySelectorAll("#mainNav button").forEach((b) =>
    b.classList.toggle("active", b.dataset.nav === nav));
  if (nav === "home") renderHome();
  else if (nav === "lookup") renderLookup();
  else if (nav === "tutorials") renderTutorials();
  else if (nav === "myorders") renderMyOrders();
  else if (nav === "admin") renderAdmin();
  window.scrollTo(0, 0);
}
$("#brand").addEventListener("click", () => navigate("home"));

// ---------------- home / storefront
let shop = null;
async function loadShop() {
  shop = await api("getStorefront");
  $("#brandName").textContent = shop.shopName;
  $("#footName").textContent = shop.shopName;
  document.title = shop.shopName;
  return shop;
}
function productCard(p) {
  const modeBadge = p.deliveryMode === "card"
    ? `<span class="badge green">自动发卡</span>` : `<span class="badge amber">按单采购</span>`;
  const stockTxt = p.deliveryMode === "card"
    ? (p.stock > 0 ? `库存 ${p.stock}` : "暂时缺货") : "按单采购";
  return `<div class="card">
    <div class="top"><div class="tile">${esc(p.monogram)}</div><h3>${esc(p.name)}</h3></div>
    <div class="badges">${modeBadge}<span class="badge grey">${esc(TYPE_TEXT[p.deliveryType] || "")}</span></div>
    <div class="desc">${esc(p.description)}</div>
    <div class="meta"><span>${stockTxt}</span><span>已售 ${p.sold}</span>
      <button class="linklike small" data-buy-tutorial="${p.id}">查看教程</button></div>
    <div class="buy"><span class="price">${yuan(p.priceCents)}</span>
      <button class="btn" data-buy="${p.id}">立即购买</button></div>
  </div>`;
}
async function renderHome() {
  app.innerHTML = `<p class="muted">加载中…</p>`;
  try { await loadShop(); } catch (e) { app.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
  const groups = [];
  for (const p of shop.products) {
    let g = groups.find((x) => x.name === p.category);
    if (!g) { g = { name: p.category, items: [] }; groups.push(g); }
    g.items.push(p);
  }
  app.innerHTML = `
  <section class="hero">
    <h1>${esc(shop.shopName)}</h1>
    <p class="ann">${esc(shop.announcement)}</p>
    <div class="chips">
      <span class="chip">网关 <b>ONLINE</b></span>
      <span class="chip">库存 <b>SYNCED</b></span>
      <span class="chip">发货 <b>READY</b></span>
      <span class="chip">在架商品 <b>${shop.products.length}</b> 件</span>
    </div>
  </section>
  <div class="index-row" id="seriesIndex">
    ${groups.map((g) => `<button data-series="${esc(g.name)}">${esc(g.name)}<span class="cnt">${g.items.length} 件</span></button>`).join("")}
  </div>
  <div class="toolbar">
    <input type="search" id="kw" placeholder="搜索商品，如 Muse / GPT / TikTok" />
    <select id="typeFilter">
      <option value="">全部交付类型</option><option value="recharge">代充</option>
      <option value="card">卡密</option><option value="account">成品号</option>
    </select>
    <select id="modeFilter">
      <option value="">全部发货方式</option><option value="card">自动发卡</option><option value="jit">按单采购</option>
    </select>
  </div>
  <div id="catalog">
  ${groups.map((g) => `
    <section data-group="${esc(g.name)}">
      <div class="series-head"><h2>${esc(g.name)}</h2><span class="back" data-top>回到索引 ↑</span></div>
      <div class="grid">${g.items.map(productCard).join("")}</div>
    </section>`).join("")}
  </div>`;
  $("#seriesIndex").addEventListener("click", (e) => {
    const b = e.target.closest("[data-series]");
    if (!b) return;
    const sec = document.querySelector(`section[data-group="${CSS.escape(b.dataset.series)}"]`);
    if (sec) sec.scrollIntoView({ behavior: "smooth" });
  });
  app.addEventListener("click", homeClick);
  const applyFilter = () => {
    const kw = $("#kw").value.trim().toLowerCase();
    const tf = $("#typeFilter").value, mf = $("#modeFilter").value;
    document.querySelectorAll("#catalog section[data-group]").forEach((sec) => {
      let visible = 0;
      sec.querySelectorAll(".card").forEach((card) => { card.style.display = ""; });
      const g = groups.find((x) => x.name === sec.dataset.group);
      g.items.forEach((p, i) => {
        const ok = (!kw || p.name.toLowerCase().includes(kw)) &&
          (!tf || p.deliveryType === tf) && (!mf || p.deliveryMode === mf);
        sec.querySelectorAll(".card")[i].style.display = ok ? "" : "none";
        if (ok) visible++;
      });
      sec.style.display = visible ? "" : "none";
    });
  };
  $("#kw").addEventListener("input", applyFilter);
  $("#typeFilter").addEventListener("change", applyFilter);
  $("#modeFilter").addEventListener("change", applyFilter);
}
function homeClick(e) {
  const top = e.target.closest("[data-top]");
  if (top) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
  const tut = e.target.closest("[data-buy-tutorial]");
  if (tut) {
    const p = shop.products.find((x) => x.id === Number(tut.dataset.buyTutorial));
    if (p) renderTutorial(resolveTutorialId(p));
    return;
  }
  const buy = e.target.closest("[data-buy]");
  if (buy) {
    const p = shop.products.find((x) => x.id === Number(buy.dataset.buy));
    if (p) openBuy(p);
  }
}

// ---------------- buy + payment
function openBuy(p) {
  const buyerEmail = localStorage.getItem("sk_buyer_email") || "";
  const specHtml = p.specOptions.length ? `
    <label class="f">选择规格（国家/地区）</label>
    <select class="in" id="buySpec">${p.specOptions.map((s) => `<option>${esc(s)}</option>`).join("")}</select>` : "";
  openModal(`
    <h3>${esc(p.name)}</h3>
    <p class="muted small">${esc(p.category)} · ${esc(TYPE_TEXT[p.deliveryType])} · ${p.deliveryMode === "card" ? "自动发卡" : "按单采购"}</p>
    <div class="delivery-box"><pre style="white-space:pre-wrap">${esc(p.description)}</pre></div>
    ${specHtml}
    <label class="f">数量</label>
    <select class="in" id="buyQty">${[1,2,3,4,5].map((n) => `<option value="${n}">${n}</option>`).join("")}</select>
    <label class="f">联系邮箱（必填，查单和发货都靠它）</label>
    <input class="in" id="buyEmail" type="email" value="${esc(buyerEmail)}" placeholder="you@example.com" />
    <label class="f">备注（代充填要开通的账号邮箱；Muse 助力填邀请链接）</label>
    <textarea class="in" id="buyNote" placeholder="可留空"></textarea>
    <div class="err" id="buyErr"></div>
    <div class="rowflex mt">
      <span class="price">${yuan(p.priceCents)}</span>
      <button class="btn" id="buySubmit">提交订单</button>
      <button class="linklike small" id="buyTut">先看教程</button>
    </div>`);
  $("#buyTut").addEventListener("click", () => { closeModal(); renderTutorial(resolveTutorialId(p)); });
  $("#buySubmit").addEventListener("click", async () => {
    const btn = $("#buySubmit"); btn.disabled = true;
    try {
      const { order } = await api("createOrder", {
        productId: p.id,
        qty: Number($("#buyQty").value),
        contactEmail: $("#buyEmail").value,
        buyerNote: $("#buyNote").value,
        spec: p.specOptions.length ? $("#buySpec").value : "",
      });
      localStorage.setItem("sk_buyer_email", order.contactEmail);
      openPayment(order);
    } catch (err) {
      $("#buyErr").textContent = err.message; btn.disabled = false;
    }
  });
}
function paymentHtml(order) {
  const qr = shop && shop.payQrUrl
    ? `<img class="qrimg" src="${esc(shop.payQrUrl)}" alt="收款二维码" />`
    : `<p class="err">店主尚未上传收款二维码，请凭订单号联系店主确认付款方式。</p>`;
  return `
    <h3>订单已生成 · 待付款</h3>
    <p class="small">订单号 <b class="mono">${esc(order.orderNo)}</b>（请截图保存，付款备注也填这个号）</p>
    <p class="small muted">${esc(order.productName)}${order.spec ? " · " + esc(order.spec) : ""} × ${order.qty}</p>
    <p class="muted small" style="margin-bottom:2px">请扫码支付这个金额（已含专属尾数，店主靠它对单）：</p>
    <div class="payable">${yuan(order.payableCents != null ? order.payableCents : order.amountCents)}</div>
    <p class="small muted">支付方式：${esc(shop ? shop.payMethodName : "个人收款码")}</p>
    ${qr}
    <label class="f">付款后在这里填一句说明（如付款时间 / 付款账号尾号）</label>
    <input class="in" id="payClaim" placeholder="例如：已付，支付宝尾号 1234" />
    <div class="err" id="payErr"></div>
    <div class="rowflex mt">
      <button class="btn" id="paySubmit">我已付款</button>
      <button class="btn grey" data-act="close-modal">稍后再付</button>
    </div>
    <p class="small muted mt">提交后订单转「待确认收款」，店主核对到账后自动发卡密 / 按单发货，进度在「订单查询」里看。</p>`;
}
function openPayment(order) {
  openModal(paymentHtml(order));
  $("#paySubmit").addEventListener("click", async () => {
    try {
      const { order: o2 } = await api("claimPaid", {
        orderNo: order.orderNo, email: order.contactEmail,
        payClaim: $("#payClaim").value,
      });
      openModal(`
        <h3>已提交，等待店主确认收款</h3>
        <p class="small">订单号 <b class="mono">${esc(o2.orderNo)}</b> 当前状态：${esc(STATUS_TEXT[o2.status])}</p>
        <p class="small muted">店主确认到账后，卡密类商品会自动发货到订单页；按单采购类会显示「已付款 · 待发货」，店主回填后即为已发货。用「订单查询」随时回来看。</p>
        <div class="rowflex mt"><button class="btn" data-act="close-modal">知道了</button></div>`);
    } catch (err) { $("#payErr").textContent = err.message; }
  });
}

// ---------------- order rendering
function deliveryBox(order) {
  if (order.status !== "delivered" || !order.deliveryContent) return "";
  const t = tutorialById(resolveTutorialId({ name: order.productName }));
  return `<div class="delivery-box">
      <div class="small" style="color:var(--green);font-weight:600">发货内容（请整段保存，不要发给任何人）</div>
      <pre>${esc(order.deliveryContent)}</pre>
    </div>
    <details class="faq"><summary>配套教程：${esc(t.title)}</summary>${tutorialHtml(t)}</details>`;
}
function orderCard(order, opts) {
  opts = opts || {};
  return `<div class="order">
    <div class="head">
      <div><b>${esc(order.productName)}</b>${order.spec ? ` <span class="muted small">${esc(order.spec)}</span>` : ""}
        <div class="small muted mono">${esc(order.orderNo)} · ${fmtTime(order.createdAt)}</div></div>
      <span class="status ${esc(order.status)}">${esc(STATUS_TEXT[order.status] || order.status)}</span>
    </div>
    <div class="small muted">数量 ${order.qty} · 金额 ${yuan(order.amountCents)}${order.payableCents != null && order.status === "pending" ? ` · 应付 ${yuan(order.payableCents)}` : ""} · ${order.deliveryMode === "card" ? "自动发卡" : "按单采购"}</div>
    ${order.payClaim ? `<div class="small muted">付款说明：${esc(order.payClaim)}</div>` : ""}
    ${order.buyerNote ? `<div class="small muted">备注：${esc(order.buyerNote)}</div>` : ""}
    ${deliveryBox(order)}
    <div class="rowflex mt">
      ${order.status === "pending" ? `<button class="btn sm" data-pay-order="${esc(order.orderNo)}">去付款</button>` : ""}
      <button class="linklike small" data-aftersales="${esc(order.orderNo)}">申请售后</button>
    </div>
  </div>`;
}
document.addEventListener("click", (e) => {
  const as = e.target.closest("[data-aftersales]");
  if (as) { renderTutorial("after-sales", as.dataset.aftersales); return; }
  const po = e.target.closest("[data-pay-order]");
  if (po) {
    const no = po.dataset.payOrder;
    const email = localStorage.getItem("sk_buyer_email") || "";
    api("lookupOrder", { orderNo: no, email }).then(({ order }) => {
      if (order) openPayment(order); else toast("需要下单邮箱才能打开付款页，请用订单查询");
    }).catch((err) => toast(err.message));
  }
});

// ---------------- lookup （订单查询，16688 式）
function renderLookup(prefill) {
  prefill = prefill || {};
  app.innerHTML = `
  <div class="panel">
    <h2>订单查询</h2>
    <p class="muted small">方式一：订单号 + 下单邮箱精确查询，可看完整发货内容。方式二：只填邮箱，先看订单列表找回订单号。</p>
    <h3>方式一 · 精确查询</h3>
    <label class="f">订单号</label>
    <input class="in" id="lkNo" value="${esc(prefill.orderNo || "")}" placeholder="如 SKXXXXXX" />
    <label class="f">下单邮箱</label>
    <input class="in" id="lkEmail" type="email" value="${esc(prefill.email || localStorage.getItem("sk_buyer_email") || "")}" placeholder="you@example.com" />
    <div class="err" id="lkErr"></div>
    <div class="rowflex mt"><button class="btn" id="lkGo">查询</button></div>
    <div id="lkResult"></div>
    <h3>方式二 · 只用邮箱查列表</h3>
    <label class="f">下单邮箱</label>
    <input class="in" id="lkEmail2" type="email" placeholder="you@example.com" />
    <div class="rowflex mt"><button class="btn ghost" id="lkGo2">查我的订单列表</button></div>
    <div id="lkList"></div>
    <div class="delivery-box" style="margin-top:18px">
      <b class="small">找不到订单号怎么办？</b>
      <p class="small muted" style="margin:6px 0 0">订单号在下单成功页和付款页上都有显示，建议当时就截图保存；付款时备注里填的也是这个号，在支付账单详情里能找到。用方式二输入下单邮箱，也能在列表里找回订单号。实在找不到，带付款凭证联系店主。</p>
      <p class="small muted" style="margin:6px 0 0">防骗提醒：本店不会私下要求转账或索要验证码，交易只走店内订单。</p>
    </div>
  </div>`;
  $("#lkGo").addEventListener("click", async () => {
    $("#lkErr").textContent = "";
    try {
      const { order } = await api("lookupOrder", {
        orderNo: $("#lkNo").value, email: $("#lkEmail").value,
      }, { admin: false });
      if (!order) { $("#lkErr").textContent = "没查到：请核对订单号和下单邮箱是否都填对了。"; $("#lkResult").innerHTML = ""; return; }
      localStorage.setItem("sk_buyer_email", order.contactEmail);
      $("#lkResult").innerHTML = orderCard(order);
    } catch (err) { $("#lkErr").textContent = err.message; }
  });
  $("#lkGo2").addEventListener("click", async () => {
    const email = $("#lkEmail2").value;
    try {
      const { orders } = await api("lookupOrdersByEmail", { email }, { admin: false });
      if (!orders.length) { $("#lkList").innerHTML = `<p class="muted small mt">这个邮箱下还没有订单。</p>`; return; }
      $("#lkList").innerHTML = orders.map((o) => `
        <div class="order">
          <div class="head"><div><b>${esc(o.productName)}</b>${o.spec ? ` <span class="muted small">${esc(o.spec)}</span>` : ""}
            <div class="small muted mono">${esc(o.orderNo)} · ${fmtTime(o.createdAt)}</div></div>
            <span class="status ${esc(o.status)}">${esc(STATUS_TEXT[o.status] || o.status)}</span></div>
          <div class="small muted">数量 ${o.qty} · 金额 ${yuan(o.amountCents)}</div>
          ${o.deliveryMasked ? `<div class="delivery-box"><div class="small muted">发货内容（掩码预览）</div><pre>${esc(o.deliveryMasked)}</pre></div>` : ""}
          <div class="rowflex mt"><button class="linklike small" data-reveal="${esc(o.orderNo)}" data-email="${esc(email)}">查看完整内容</button>
          <button class="linklike small" data-aftersales="${esc(o.orderNo)}">申请售后</button></div>
          <div data-reveal-slot="${esc(o.orderNo)}"></div>
        </div>`).join("");
    } catch (err) { toast(err.message); }
  });
  $("#lkList") && $("#lkList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-reveal]");
    if (!b) return;
    const slot = document.querySelector(`[data-reveal-slot="${CSS.escape(b.dataset.reveal)}"]`);
    try {
      const { order } = await api("lookupOrder", { orderNo: b.dataset.reveal, email: b.dataset.email }, { admin: false });
      if (order && order.deliveryContent) {
        slot.innerHTML = `<div class="delivery-box"><div class="small" style="color:var(--green);font-weight:600">完整发货内容</div><pre>${esc(order.deliveryContent)}</pre></div>`;
      } else if (order) {
        slot.innerHTML = `<p class="small muted">该订单暂无发货内容（状态：${esc(STATUS_TEXT[order.status] || order.status)}）。</p>`;
      } else {
        slot.innerHTML = `<p class="err">校验未通过：邮箱与订单不匹配。</p>`;
      }
    } catch (err) { slot.innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  });
  if (prefill.orderNo) $("#lkGo").click();
}

// ---------------- tutorials views
function renderTutorials() {
  currentView = "tutorials";
  app.innerHTML = `
  <div class="panel">
    <h2>教程中心</h2>
    <p class="muted small">发货形式、登录 / 兑换步骤、质保范围都在这里；下单后订单页也会自动附上对应教程。</p>
    <div class="tut-list">
      ${window.TUTORIALS.map((t) => `
        <div class="tut-card" data-tut="${esc(t.id)}">
          <div class="small muted">${esc(t.series)}</div>
          <h4>${esc(t.title)}</h4>
          <div class="small muted">${esc(t.appliesTo)}</div>
        </div>`).join("")}
    </div>
  </div>`;
  app.querySelectorAll("[data-tut]").forEach((el) =>
    el.addEventListener("click", () => renderTutorial(el.dataset.tut)));
}
function renderTutorial(id, orderNo) {
  currentView = "tutorials";
  const t = tutorialById(id);
  app.innerHTML = `<div class="panel">
    ${orderNo ? `<p class="small">为订单 <b class="mono">${esc(orderNo)}</b> 打开的售后说明：</p>` : ""}
    ${tutorialHtml(t, { backLink: true })}
  </div>`;
  window.scrollTo(0, 0);
}

// ---------------- my orders (buyer account)
function renderMyOrders() {
  const token = localStorage.getItem("sk_buyer_token");
  if (!token) {
    app.innerHTML = `
    <div class="panel">
      <h2>我的订单</h2>
      <p class="muted small">登录买家账户后可集中查看自己的订单；没注册也可以直接用「订单查询」找回订单。</p>
      <div class="rowflex" style="align-items:flex-start">
        <div style="flex:1;min-width:260px">
          <h3>登录</h3>
          <label class="f">邮箱</label><input class="in" id="liEmail" type="email" />
          <label class="f">密码</label><input class="in" id="liPw" type="password" />
          <div class="err" id="liErr"></div>
          <div class="mt"><button class="btn" id="liGo">登录</button></div>
        </div>
        <div style="flex:1;min-width:260px">
          <h3>注册</h3>
          <label class="f">邮箱</label><input class="in" id="rgEmail" type="email" />
          <label class="f">昵称（可空）</label><input class="in" id="rgNick" />
          <label class="f">密码（至少 6 位）</label><input class="in" id="rgPw" type="password" />
          <div class="err" id="rgErr"></div>
          <div class="mt"><button class="btn ghost" id="rgGo">注册并登录</button></div>
        </div>
      </div>
    </div>`;
    $("#liGo").addEventListener("click", async () => {
      try {
        const r = await api("loginBuyer", { email: $("#liEmail").value, password: $("#liPw").value }, { admin: false });
        if (!r.ok) { $("#liErr").textContent = r.error || "登录失败"; return; }
        localStorage.setItem("sk_buyer_token", r.token);
        localStorage.setItem("sk_buyer_email", $("#liEmail").value.trim().toLowerCase());
        renderMyOrders();
      } catch (err) { $("#liErr").textContent = err.message; }
    });
    $("#rgGo").addEventListener("click", async () => {
      try {
        const r = await api("registerBuyer", {
          email: $("#rgEmail").value, nickname: $("#rgNick").value, password: $("#rgPw").value,
        }, { admin: false });
        if (!r.ok) { $("#rgErr").textContent = r.error || "注册失败"; return; }
        localStorage.setItem("sk_buyer_token", r.token);
        localStorage.setItem("sk_buyer_email", $("#rgEmail").value.trim().toLowerCase());
        toast("注册成功");
        renderMyOrders();
      } catch (err) { $("#rgErr").textContent = err.message; }
    });
    return;
  }
  app.innerHTML = `<div class="panel"><h2>我的订单</h2><p class="muted">加载中…</p></div>`;
  api("getBuyerOrders", { token }, { admin: false }).then(({ orders }) => {
    app.innerHTML = `
    <div class="panel">
      <div class="rowflex" style="justify-content:space-between">
        <h2 style="margin:0">我的订单</h2>
        <button class="btn grey sm" id="logoutBtn">退出登录</button>
      </div>
      ${orders.length ? orders.map((o) => orderCard(o)).join("") : `<p class="muted mt">还没有订单。注意：只有登录状态下下的单才会出现在这里；游客订单请用「订单查询」。</p>`}
    </div>`;
    $("#logoutBtn").addEventListener("click", () => {
      localStorage.removeItem("sk_buyer_token");
      renderMyOrders();
    });
  }).catch((err) => {
    localStorage.removeItem("sk_buyer_token");
    app.innerHTML = `<div class="panel"><p class="err">${esc(err.message)}</p></div>`;
  });
}

// ---------------- admin
async function renderAdmin() {
  let st;
  try { st = await api("adminStatus", {}, { admin: false }); }
  catch (e) { app.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
  if (!st.claimed) {
    app.innerHTML = `
    <div class="panel">
      <h2>店主后台 · 首次设置</h2>
      <p class="muted small">后台还没有口令。请设置你的店主口令（至少 6 位），设好后本机自动登录。口令只存在本机数据库里，忘了只能改数据库，请记牢。</p>
      <label class="f">设置店主口令</label>
      <input class="in" id="claimPw" type="password" />
      <label class="f">再输一遍</label>
      <input class="in" id="claimPw2" type="password" />
      <div class="err" id="claimErr"></div>
      <div class="mt"><button class="btn" id="claimGo">设置并进入后台</button></div>
    </div>`;
    $("#claimGo").addEventListener("click", async () => {
      const pw = $("#claimPw").value;
      if (pw !== $("#claimPw2").value) { $("#claimErr").textContent = "两次输入不一致"; return; }
      try {
        const r = await api("claimAdmin", { passcode: pw }, { admin: false });
        sessionStorage.setItem("sk_admin_token", r.token);
        renderAdminPanel();
      } catch (err) { $("#claimErr").textContent = err.message; }
    });
    return;
  }
  if (!sessionStorage.getItem("sk_admin_token")) {
    app.innerHTML = `
    <div class="panel">
      <h2>店主后台 · 登录</h2>
      <label class="f">店主口令</label>
      <input class="in" id="adPw" type="password" />
      <div class="err" id="adErr"></div>
      <div class="mt"><button class="btn" id="adGo">登录</button></div>
    </div>`;
    $("#adGo").addEventListener("click", async () => {
      try {
        const r = await api("adminLogin", { passcode: $("#adPw").value }, { admin: false });
        if (!r.ok) { $("#adErr").textContent = "口令不正确"; return; }
        sessionStorage.setItem("sk_admin_token", r.token);
        renderAdminPanel();
      } catch (err) { $("#adErr").textContent = err.message; }
    });
    return;
  }
  renderAdminPanel();
}

let adminTab = "dashboard";
async function renderAdminPanel() {
  app.innerHTML = `
  <div class="panel">
    <div class="rowflex" style="justify-content:space-between">
      <h2 style="margin:0">店主后台</h2>
      <button class="btn grey sm" id="adLogout">退出后台</button>
    </div>
    <div class="tabs" id="adTabs">
      ${[["dashboard", "总览"], ["orders", "订单"], ["products", "商品"], ["cards", "卡密库存"], ["settings", "设置与支付"]]
        .map(([k, t]) => `<button data-tab="${k}" class="${adminTab === k ? "active" : ""}">${t}</button>`).join("")}
    </div>
    <div id="adBody"><p class="muted mt">加载中…</p></div>
  </div>`;
  $("#adLogout").addEventListener("click", () => {
    sessionStorage.removeItem("sk_admin_token"); renderAdmin();
  });
  $("#adTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) { adminTab = b.dataset.tab; renderAdminPanel(); }
  });
  try {
    if (adminTab === "dashboard") await adminDashboardTab();
    else if (adminTab === "orders") await adminOrdersTab();
    else if (adminTab === "products") await adminProductsTab();
    else if (adminTab === "cards") await adminCardsTab();
    else if (adminTab === "settings") await adminSettingsTab();
  } catch (err) {
    if (/登录已失效/.test(err.message)) { sessionStorage.removeItem("sk_admin_token"); renderAdmin(); return; }
    $("#adBody").innerHTML = `<p class="err">${esc(err.message)}</p>`;
  }
}
async function adminDashboardTab() {
  const d = await api("adminDashboard", {});
  const stats = [
    ["总营收", yuan(d.revenueCents)], ["毛利（按成本）", yuan(d.marginCents)],
    ["订单总数", d.orderCount], ["待付款", d.pendingCount],
    ["待确认收款", d.confirmingCount], ["待发货（JIT）", d.awaitingFulfillCount],
    ["已发货", d.deliveredCount], ["商品数", d.productCount],
    ["未用卡密", d.unusedCardCount], ["注册买家", d.buyerCount],
  ];
  $("#adBody").innerHTML = `
    <div class="stat-grid">${stats.map(([t, n]) => `<div class="stat"><div class="n">${esc(n)}</div><div class="t">${esc(t)}</div></div>`).join("")}</div>
    <p class="small muted mt">日常流程：订单页重点看「待确认收款」→ 核对收款码到账 → 点确认，卡密类自动发货；「已付款 · 待发货」是按单采购的，去上游采购后在订单里回填交付内容。</p>`;
}
let adminOrderFilter = "confirming";
async function adminOrdersTab() {
  const { orders } = await api("adminListOrders", { limit: 200, status: adminOrderFilter || undefined });
  const filters = [["", "全部"], ["confirming", "待确认收款"], ["pending", "待付款"], ["paid", "待发货"], ["delivered", "已发货"], ["cancelled", "已取消"], ["refunded", "已退款"]];
  $("#adBody").innerHTML = `
    <div class="rowflex mt">
      <label class="small muted">状态筛选</label>
      <select class="in" id="ordFilter" style="width:auto">
        ${filters.map(([v, t]) => `<option value="${v}" ${adminOrderFilter === v ? "selected" : ""}>${t}</option>`).join("")}
      </select>
      <span class="small muted">共 ${orders.length} 单</span>
    </div>
    <div id="ordList">
    ${orders.length ? orders.map((o) => `
      <div class="order">
        <div class="head"><div><b>${esc(o.productName)}</b>${o.spec ? ` <span class="muted small">${esc(o.spec)}</span>` : ""}
          <div class="small muted mono">${esc(o.orderNo)} · ${fmtTime(o.createdAt)} · ${esc(o.contactEmail)}</div></div>
          <span class="status ${esc(o.status)}">${esc(STATUS_TEXT[o.status] || o.status)}</span></div>
        <div class="small muted">数量 ${o.qty} · 金额 ${yuan(o.amountCents)} · 应付 ${yuan(o.payableCents)} · ${o.deliveryMode === "card" ? "自动发卡" : "按单采购"}${o.payMethod ? " · " + esc(o.payMethod) : ""}</div>
        ${o.buyerNote ? `<div class="small">买家备注：${esc(o.buyerNote)}</div>` : ""}
        ${o.payClaim ? `<div class="small">付款说明：${esc(o.payClaim)}</div>` : ""}
        ${o.deliveryContent ? `<div class="delivery-box"><div class="small muted">已发货内容</div><pre>${esc(o.deliveryContent)}</pre></div>` : ""}
        <div class="rowflex mt">
          ${o.status === "confirming" ? `<button class="btn sm" data-confirm="${o.id}">确认收款并结算</button><button class="btn grey sm" data-reject="${o.id}">驳回（未到账）</button>` : ""}
          ${o.status === "paid" ? `<input class="in" style="flex:1;min-width:200px" id="fulfill-${o.id}" placeholder="回填交付内容（账号资料/开通结果）" /><button class="btn sm" data-fulfill="${o.id}">回填发货</button>` : ""}
          ${["pending", "confirming", "paid"].includes(o.status) ? `<button class="btn grey sm" data-cancel="${o.id}">取消订单</button>` : ""}
          ${o.status === "delivered" ? `<button class="btn grey sm" data-refund="${o.id}">退款（卡密回池）</button>` : ""}
        </div>
      </div>`).join("") : `<p class="muted mt">这个状态下暂无订单。</p>`}
    </div>`;
  $("#ordFilter").addEventListener("change", (e) => { adminOrderFilter = e.target.value; adminOrdersTab(); });
  $("#ordList").addEventListener("click", async (e) => {
    const cf = e.target.closest("[data-confirm]"), rj = e.target.closest("[data-reject]"),
      fl = e.target.closest("[data-fulfill]"), cn = e.target.closest("[data-cancel]"),
      rf = e.target.closest("[data-refund]");
    try {
      if (cf) { const r = await api("adminConfirmPayment", { orderId: Number(cf.dataset.confirm) }); toast("已结算：" + (STATUS_TEXT[r.order.status] || r.order.status)); adminOrdersTab(); }
      else if (rj) { await api("adminRejectPayment", { orderId: Number(rj.dataset.reject) }); toast("已驳回，订单回到待付款"); adminOrdersTab(); }
      else if (fl) {
        const v = $("#fulfill-" + fl.dataset.fulfill).value;
        if (!v.trim()) { toast("先填交付内容"); return; }
        await api("adminFulfillOrder", { orderId: Number(fl.dataset.fulfill), deliveryContent: v }); toast("已发货"); adminOrdersTab();
      }
      else if (cn) { await api("adminSetOrderStatus", { orderId: Number(cn.dataset.cancel), status: "cancelled" }); toast("已取消"); adminOrdersTab(); }
      else if (rf) { await api("adminSetOrderStatus", { orderId: Number(rf.dataset.refund), status: "refunded" }); toast("已退款"); adminOrdersTab(); }
    } catch (err) { toast(err.message); }
  });
}
async function adminProductsTab() {
  const { products } = await api("adminListProducts", {});
  $("#adBody").innerHTML = `
    <div style="overflow-x:auto"><table class="tbl">
      <tr><th>商品</th><th>分类</th><th>售价</th><th>成本</th><th>方式</th><th>库存</th><th>已售</th><th>状态</th><th>后台备注</th><th></th></tr>
      ${products.map((p) => `<tr>
        <td><b>${esc(p.name)}</b></td><td>${esc(p.category)}</td><td>${yuan(p.priceCents)}</td>
        <td>${p.costCents == null ? "—" : yuan(p.costCents)}</td>
        <td>${p.deliveryMode === "card" ? "自动发卡" : "按单采购"}/${esc(TYPE_TEXT[p.deliveryType])}</td>
        <td>${p.deliveryMode === "card" ? p.stock : "—"}</td><td>${p.sold}</td>
        <td>${p.status === "on_sale" ? "在架" : "已下架"}</td>
        <td class="small muted">${esc(p.adminNote)}</td>
        <td><button class="btn grey sm" data-edit="${p.id}">编辑</button></td></tr>`).join("")}
    </table></div>
    <div class="mt"><button class="btn" id="newProduct">＋ 新增商品</button></div>
    <div id="prodForm"></div>`;
  const openForm = (p) => {
    p = p || { id: null, name: "", category: "", description: "", monogram: "数", priceCents: 0, costCents: null, deliveryMode: "jit", deliveryType: "recharge", specOptions: [], adminNote: "", status: "on_sale", sortOrder: 0 };
    $("#prodForm").innerHTML = `
      <div class="panel" style="margin-top:14px">
        <h3 style="margin-top:0">${p.id ? "编辑商品" : "新增商品"}</h3>
        <label class="f">商品名</label><input class="in" id="pfName" value="${esc(p.name)}" />
        <label class="f">分类（如 GPT 系列）</label><input class="in" id="pfCat" value="${esc(p.category)}" />
        <label class="f">描述</label><textarea class="in" id="pfDesc">${esc(p.description)}</textarea>
        <div class="rowflex">
          <div style="flex:1;min-width:120px"><label class="f">图标字（1–3 字）</label><input class="in" id="pfMono" value="${esc(p.monogram)}" /></div>
          <div style="flex:1;min-width:120px"><label class="f">售价（元）</label><input class="in" id="pfPrice" type="number" step="0.01" value="${p.priceCents / 100}" /></div>
          <div style="flex:1;min-width:120px"><label class="f">成本（元，可空）</label><input class="in" id="pfCost" type="number" step="0.01" value="${p.costCents == null ? "" : p.costCents / 100}" /></div>
        </div>
        <div class="rowflex">
          <div style="flex:1;min-width:140px"><label class="f">发货方式</label>
            <select class="in" id="pfMode"><option value="card" ${p.deliveryMode === "card" ? "selected" : ""}>自动发卡（卡密池）</option><option value="jit" ${p.deliveryMode === "jit" ? "selected" : ""}>按单采购（JIT）</option></select></div>
          <div style="flex:1;min-width:140px"><label class="f">交付类型</label>
            <select class="in" id="pfType">${["recharge", "card", "account"].map((t) => `<option value="${t}" ${p.deliveryType === t ? "selected" : ""}>${TYPE_TEXT[t]}</option>`).join("")}</select></div>
          <div style="flex:1;min-width:120px"><label class="f">状态</label>
            <select class="in" id="pfStatus"><option value="on_sale" ${p.status === "on_sale" ? "selected" : ""}>在架</option><option value="off_sale" ${p.status === "off_sale" ? "selected" : ""}>下架</option></select></div>
          <div style="flex:1;min-width:100px"><label class="f">排序</label><input class="in" id="pfSort" type="number" value="${p.sortOrder}" /></div>
        </div>
        <label class="f">规格选项（一行一个，可空）</label>
        <textarea class="in" id="pfSpecs">${esc((p.specOptions || []).join("\n"))}</textarea>
        <label class="f">后台备注（买家看不到）</label><input class="in" id="pfNote" value="${esc(p.adminNote)}" />
        <div class="err" id="pfErr"></div>
        <div class="rowflex mt"><button class="btn" id="pfSave">保存</button>
        <button class="btn grey" id="pfCancel">取消</button></div>
      </div>`;
    $("#pfCancel").addEventListener("click", () => { $("#prodForm").innerHTML = ""; });
    $("#pfSave").addEventListener("click", async () => {
      try {
        const cost = $("#pfCost").value.trim();
        await api("adminUpsertProduct", {
          id: p.id, name: $("#pfName").value, category: $("#pfCat").value,
          description: $("#pfDesc").value, monogram: $("#pfMono").value,
          priceYuan: Number($("#pfPrice").value),
          costYuan: cost === "" ? null : Number(cost),
          deliveryMode: $("#pfMode").value, deliveryType: $("#pfType").value,
          specOptionsText: $("#pfSpecs").value, adminNote: $("#pfNote").value,
          status: $("#pfStatus").value, sortOrder: Number($("#pfSort").value || 0),
        });
        toast("已保存"); adminProductsTab();
      } catch (err) { $("#pfErr").textContent = err.message; }
    });
  };
  $("#newProduct").addEventListener("click", () => openForm(null));
  $("#adBody").addEventListener("click", (e) => {
    const b = e.target.closest("[data-edit]");
    if (b) openForm(products.find((x) => x.id === Number(b.dataset.edit)));
  });
}
async function adminCardsTab() {
  const { products } = await api("adminListProducts", {});
  const cardProducts = products.filter((p) => p.deliveryMode === "card");
  $("#adBody").innerHTML = `
    <p class="small muted">给「自动发卡」商品批量补卡密：一行一条，导入后进入库存池，买家付款确认后自动扣减发货。</p>
    <label class="f">选择商品</label>
    <select class="in" id="cardProduct">
      ${cardProducts.map((p) => `<option value="${p.id}">${esc(p.name)}（当前库存 ${p.stock}）</option>`).join("")}
    </select>
    <label class="f">卡密（一行一条）</label>
    <textarea class="in" id="cardSecrets" placeholder="XXXX-XXXX-XXXX&#10;XXXX-XXXX-XXXX"></textarea>
    <div class="err" id="cardErr"></div><div class="ok" id="cardOk"></div>
    <div class="mt"><button class="btn" id="cardAdd">导入卡密</button></div>
    <h3>各商品库存</h3>
    <table class="tbl"><tr><th>商品</th><th>未用库存</th><th>已售</th></tr>
    ${cardProducts.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.stock}</td><td>${p.sold}</td></tr>`).join("")}</table>`;
  $("#cardAdd").addEventListener("click", async () => {
    $("#cardErr").textContent = ""; $("#cardOk").textContent = "";
    try {
      const r = await api("adminAddCards", {
        productId: Number($("#cardProduct").value), secretsText: $("#cardSecrets").value,
      });
      $("#cardOk").textContent = `已导入 ${r.added} 条`;
      setTimeout(adminCardsTab, 800);
    } catch (err) { $("#cardErr").textContent = err.message; }
  });
}
async function adminSettingsTab() {
  const s = await api("adminGetSettings", {});
  $("#adBody").innerHTML = `
    <label class="f">店铺名</label><input class="in" id="stName" value="${esc(s.shopName)}" />
    <label class="f">公告</label><textarea class="in" id="stAnn">${esc(s.announcement)}</textarea>
    <label class="f">联系方式说明</label><input class="in" id="stContact" value="${esc(s.contact)}" />
    <h3>收款设置（人工确认模式）</h3>
    <p class="small muted">当前支付模式：<b>${esc(s.paymentProvider)}</b>（config.json 里预留的网关位）。买家付款页会显示下面的收款码和应付金额（带尾数），你确认到账后在订单页点「确认收款」即自动发货。</p>
    <label class="f">支付方式名（显示给买家）</label><input class="in" id="stPayName" value="${esc(s.payMethodName)}" />
    <label class="f">收款二维码图片</label>
    ${s.payQrUrl ? `<div><img class="qrimg" src="${esc(s.payQrUrl)}" alt="收款码" /></div>` : `<p class="small muted">尚未上传，买家付款页会提示联系店主。</p>`}
    <div class="rowflex mt">
      <input type="file" id="qrFile" accept="image/*" />
      <button class="btn sm" id="qrUpload">上传 / 更换收款码</button>
      ${s.payQrUrl ? `<button class="btn grey sm" id="qrRemove">移除</button>` : ""}
    </div>
    <h3>安全</h3>
    <label class="f">修改店主口令（留空不改，至少 6 位）</label>
    <input class="in" id="stNewPw" type="password" />
    <div class="err" id="stErr"></div><div class="ok" id="stOk"></div>
    <div class="mt"><button class="btn" id="stSave">保存设置</button></div>`;
  $("#stSave").addEventListener("click", async () => {
    $("#stErr").textContent = ""; $("#stOk").textContent = "";
    try {
      await api("adminUpdateSettings", {
        shopName: $("#stName").value, announcement: $("#stAnn").value,
        contact: $("#stContact").value, payMethodName: $("#stPayName").value,
        newPasscode: $("#stNewPw").value,
      });
      $("#stOk").textContent = "已保存";
      loadShop();
    } catch (err) { $("#stErr").textContent = err.message; }
  });
  $("#qrUpload").addEventListener("click", async () => {
    const f = $("#qrFile").files[0];
    if (!f) { toast("先选择图片文件"); return; }
    const buf = await f.arrayBuffer();
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    try {
      await api("adminSetQrImage", { dataBase64: btoa(bin), mimeType: f.type });
      toast("收款码已更新"); loadShop(); adminSettingsTab();
    } catch (err) { toast(err.message); }
  });
  const rm = $("#qrRemove");
  if (rm) rm.addEventListener("click", async () => {
    await api("adminRemoveQrImage", {}); toast("已移除"); loadShop(); adminSettingsTab();
  });
}

// ---------------- boot
navigate("home");
