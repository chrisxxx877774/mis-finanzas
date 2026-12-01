(() => {
"use strict";

/* =========================================================
   Mis finanzas: todo se calcula y se guarda en el teléfono.
   Nada sale a internet.
   ========================================================= */

const KEY = "misfinanzas", PREF = "mf-pref", FAILS = "mf-fails";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const N = v => { v = parseFloat(v); return isFinite(v) && v > 0 ? v : 0; };
const D = v => { v = parseInt(v, 10); return v >= 1 && v <= 31 ? v : ""; };
const uid = () => { const a = crypto.getRandomValues(new Uint8Array(6)); return Array.from(a, b => b.toString(16).padStart(2, "0")).join(""); };
const copy = o => JSON.parse(JSON.stringify(o));
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};

const EJ = {
  moneda: "$", ingreso: 2400,
  gastos: [
    {n: "Renta", m: 850, dia: 1},
    {n: "Comida", m: 400},
    {n: "Transporte", m: 150},
    {n: "Luz, agua e internet", m: 120, dia: 10, auto: true},
    {n: "Celular", m: 40, dia: 18, auto: true}
  ],
  deudas: [
    {n: "Tarjeta de crédito", tipo: "tarjeta", s: 3200, t: 38, p: 110, corte: 15, dia: 5},
    {n: "Préstamo personal", tipo: "prestamo", s: 4500, t: 22, p: 180, dia: 28, auto: true},
    {n: "Tienda departamental", tipo: "otro", s: 900, t: 55, p: 45, dia: 20}
  ],
  estrategia: "avalancha", pct: 70, meta: {n: "Fondo de emergencia", o: 1500, y: 100}, pagos: {}
};
const VACIO = {moneda: "$", ingreso: 0, gastos: [{n: "", m: 0}], deudas: [{n: "", s: 0, t: 0, p: 0}], estrategia: "avalancha", pct: 70, meta: {n: "", o: 0, y: 0}, pagos: {}};

const guessTipo = n => /tarjeta/i.test(n || "") ? "tarjeta" : /pr[eé]stamo|cr[eé]dito|hipoteca|financiamiento/i.test(n || "") ? "prestamo" : "otro";
function norm(o) {
  const v = Object.assign(copy(VACIO), o && typeof o === "object" ? o : {});
  v.gastos = (Array.isArray(v.gastos) ? v.gastos : []).filter(g => g && typeof g === "object").map(g => ({id: String(g.id || uid()).slice(0, 20), n: String(g.n ?? "").slice(0, 60), m: N(g.m) || "", dia: D(g.dia), auto: !!g.auto}));
  v.deudas = (Array.isArray(v.deudas) ? v.deudas : []).filter(d => d && typeof d === "object").map(d => ({id: String(d.id || uid()).slice(0, 20), n: String(d.n ?? "").slice(0, 60), tipo: ["tarjeta", "prestamo", "otro"].includes(d.tipo) ? d.tipo : guessTipo(d.n), s: N(d.s) || "", t: N(d.t) || "", p: N(d.p) || "", corte: D(d.corte), dia: D(d.dia), auto: !!d.auto}));
  const m = v.meta && typeof v.meta === "object" ? v.meta : {};
  v.meta = {n: String(m.n ?? "").slice(0, 60), o: N(m.o) || "", y: N(m.y) || ""};
  v.pct = Math.min(100, Math.max(0, Math.round(+v.pct) || 0));
  if (!["avalancha", "bola"].includes(v.estrategia)) v.estrategia = "avalancha";
  const p = v.pagos && typeof v.pagos === "object" && !Array.isArray(v.pagos) ? v.pagos : {};
  v.pagos = {};
  for (const k of Object.keys(p)) if (/^\d{4}-\d{2}$/.test(k) && Array.isArray(p[k])) v.pagos[k] = p[k].map(String).slice(0, 200);
  v.moneda = String(v.moneda || "$").slice(0, 4);
  v.ingreso = N(v.ingreso) || "";
  return {moneda: v.moneda, ingreso: v.ingreso, gastos: v.gastos, deudas: v.deudas, estrategia: v.estrategia, pct: v.pct, meta: v.meta, pagos: v.pagos};
}

let S = norm(EJ), demo = true;
let pref = {hide: false, lockAfter: 60};
try { pref = Object.assign(pref, JSON.parse(ls.get(PREF) || "{}")); } catch (e) {}
const savePref = () => ls.set(PREF, JSON.stringify({hide: !!pref.hide, lockAfter: +pref.lockAfter || 0}));

const fmtN = v => Math.round(v).toLocaleString("es-MX");
const money = v => S.moneda + " " + (pref.hide ? "•••" : fmtN(v));
const MES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const MESL = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DSEM = ["dom","lun","mar","mié","jue","vie","sáb"];
const when = m => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + m); return MES[d.getMonth()] + " " + d.getFullYear(); };
const dur = m => { const a = Math.floor(m / 12), r = m % 12; return [a ? a + (a > 1 ? " años" : " año") : "", r ? r + (r > 1 ? " meses" : " mes") : ""].filter(Boolean).join(" y ") || "este mes"; };
const monthKey = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");

/* =================== cálculo =================== */
function sim(extra, rollover) {
  const ds = S.deudas.map(d => ({id: d.id, b: N(d.s), r: N(d.t) / 1200, p: N(d.p), done: null, pay1: 0, paid: 0})).filter(d => d.b > 0);
  const order = [...ds].sort(S.estrategia === "bola" ? (a, b) => a.b - b.b : (a, b) => b.r - a.r || a.b - b.b);
  const budget = ds.reduce((a, d) => a + d.p, 0) + extra;
  const serie = [ds.reduce((a, d) => a + d.b, 0)];
  let interes = 0, m = 0;
  while (serie[serie.length - 1] > 0.5 && m < 600) {
    m++; let paid = 0;
    for (const d of ds) { d.paid = 0; if (d.b <= 0) continue; const it = d.b * d.r; interes += it; d.b += it; const x = Math.min(d.b, d.p); d.b -= x; d.paid += x; paid += x; }
    if (rollover) { let left = budget - paid; for (const d of order) { if (left <= 0) break; if (d.b <= 0) continue; const x = Math.min(d.b, left); d.b -= x; d.paid += x; left -= x; } }
    if (m === 1) for (const d of ds) d.pay1 = d.paid;
    for (const d of ds) if (d.b <= 0.5 && d.done === null) { d.b = 0; d.done = m; }
    serie.push(ds.reduce((a, d) => a + d.b, 0));
  }
  return {serie, interes, meses: serie[serie.length - 1] > 0.5 ? null : m, order, ds};
}
function calc() {
  const g = S.gastos.reduce((a, x) => a + N(x.m), 0), mins = S.deudas.reduce((a, d) => a + (N(d.s) ? N(d.p) : 0), 0);
  const libre = N(S.ingreso) - g - mins, lib = Math.max(0, libre), extra = lib * S.pct / 100;
  return {g, mins, libre, extra, ahorro: lib - extra, plan: sim(extra, true), base: sim(0, false)};
}

/* =================== pagos del mes =================== */
function events() {
  const now = new Date(), y = now.getFullYear(), mo = now.getMonth(), dim = new Date(y, mo + 1, 0).getDate(), today = now.getDate(), mk = monthKey(now);
  const paid = new Set(S.pagos[mk] || []), pay1 = {};
  for (const d of C.plan.ds) pay1[d.id] = d.pay1;
  const ev = [];
  for (const g of S.gastos) if (N(g.m) || g.n) ev.push({id: g.id, n: g.n || "Gasto", m: N(g.m), dia: g.dia, auto: g.auto, kind: "gasto"});
  for (const d of S.deudas) {
    if (!N(d.s)) continue;
    const nm = d.n || "Deuda";
    ev.push({id: d.id, n: nm, m: pay1[d.id] || N(d.p), min: N(d.p), dia: d.dia, auto: d.auto, kind: "deuda", corte: d.tipo === "tarjeta" ? d.corte : ""});
    if (d.tipo === "tarjeta" && d.corte) ev.push({id: d.id + "-c", n: "Corte de " + nm, m: 0, dia: d.corte, kind: "corte"});
  }
  for (const e of ev) {
    e.day = e.dia ? Math.min(e.dia, dim) : null;
    e.wd = e.day ? DSEM[new Date(y, mo, e.day).getDay()] : "";
    const left = e.day ? e.day - today : null;
    if (e.kind === "corte") e.st = "corte";
    else if (paid.has(e.id)) e.st = "pagado";
    else if (e.auto) e.st = e.day && e.day <= today ? "autopagado" : "auto";
    else if (!e.day) e.st = "sinfecha";
    else if (left < 0) e.st = "vencido";
    else if (left === 0) e.st = "hoy";
    else if (left <= 3) e.st = "pronto";
    else e.st = "pendiente";
    e.left = left;
  }
  ev.sort((a, b) => (a.day ?? 99) - (b.day ?? 99) || (a.kind === "corte") - (b.kind === "corte"));
  return {ev, mk, today, mo, y};
}
function chip(e) {
  switch (e.st) {
    case "pagado": return "Pagado";
    case "autopagado": return "Se pagó solo";
    case "auto": return "Se paga solo";
    case "sinfecha": return "Sin fecha";
    case "vencido": return "Vencido";
    case "hoy": return "Hoy";
    case "corte": return e.left < 0 ? "Ya cortó" : e.left === 0 ? "Corta hoy" : "Corte";
    default: return e.left === 1 ? "Mañana" : "En " + e.left + " días";
  }
}
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>';
function evRow(e, withBtn) {
  let sub = "";
  if (e.kind === "deuda") sub = "Paga " + money(e.m) + (e.min && Math.round(e.m) > Math.round(e.min) ? " (mínimo " + money(e.min) + ")" : "") + (e.corte ? " · corte día " + e.corte : "");
  else if (e.kind === "corte") sub = "Lo que compres después pasa a tu siguiente pago";
  else sub = money(e.m);
  const canTick = withBtn && e.kind !== "corte" && !e.auto;
  return `<div class="ev st-${e.st}"><div class="date"><b>${e.day ?? "—"}</b><span>${esc(e.wd)}</span></div><div class="info">${esc(e.n)}<small>${esc(sub)}</small></div><div class="act"><span class="chip">${esc(chip(e))}</span>${canTick ? `<button class="check" data-paid="${esc(e.id)}" aria-pressed="${e.st === "pagado"}" aria-label="Marcar ${esc(e.n)} como pagado">${CHECK}</button>` : ""}</div></div>`;
}

/* =================== listas editables =================== */
function rowsG() {
  $("gastos").innerHTML = S.gastos.map((x, i) => `<div class="item"><div class="row"><input id="gn${i}" data-g="${i}" data-k="n" maxlength="60" value="${esc(x.n)}" placeholder="Ej. renta" aria-label="Gasto"><input data-g="${i}" data-k="m" type="number" inputmode="decimal" min="0" value="${N(x.m) || ""}" placeholder="0" aria-label="Monto"><button class="x" data-dg="${i}" aria-label="Quitar gasto">×</button></div><div class="row2"><label class="inl">Día de pago <input class="day" data-g="${i}" data-k="dia" type="number" inputmode="numeric" min="1" max="31" value="${x.dia}" placeholder="—"></label><label class="sw"><input type="checkbox" data-g="${i}" data-k="auto"${x.auto ? " checked" : ""}><span></span>Se paga solo</label></div></div>`).join("") || `<p class="cap">Sin gastos todavía.</p>`;
}
function rowsD() {
  $("deudas").innerHTML = S.deudas.map((d, i) => {
    const tj = d.tipo === "tarjeta";
    const fld = (k, lab, val, nm) => `<div><label for="d${k}${i}">${lab}</label><input id="d${k}${i}" data-d="${i}" data-k="${k}" type="number" inputmode="${nm ? "numeric" : "decimal"}" min="${nm ? 1 : 0}"${nm ? ' max="31"' : ""} value="${val}" placeholder="${nm ? "—" : "0"}"></div>`;
    return `<div class="debt"><div class="top"><input id="dn${i}" data-d="${i}" data-k="n" maxlength="60" value="${esc(d.n)}" placeholder="Ej. tarjeta de crédito" aria-label="Nombre de la deuda"><button class="x" data-dd="${i}" aria-label="Quitar deuda">×</button></div>
<div class="g3"><div><label for="dtp${i}">Tipo</label><select id="dtp${i}" data-d="${i}" data-k="tipo"><option value="tarjeta"${tj ? " selected" : ""}>Tarjeta</option><option value="prestamo"${d.tipo === "prestamo" ? " selected" : ""}>Préstamo</option><option value="otro"${d.tipo === "otro" ? " selected" : ""}>Otra</option></select></div>${fld("s", "Debo", N(d.s) || "", 0)}${fld("t", "Interés anual %", N(d.t) || "", 0)}</div>
<div class="${tj ? "g3" : "g2"}">${fld("p", "Pago mínimo", N(d.p) || "", 0)}${tj ? fld("corte", "Día de corte", d.corte, 1) : ""}${fld("dia", "Día de pago", d.dia, 1)}</div>
<label class="sw"><input type="checkbox" data-d="${i}" data-k="auto"${d.auto ? " checked" : ""}><span></span>Se paga solo (domiciliado)</label></div>`;
  }).join("") || `<p class="cap">Sin deudas. ¡Bien!</p>`;
}
function fill() {
  $("ingreso").value = N(S.ingreso) || ""; $("moneda").value = S.moneda; $("mN").value = S.meta.n; $("mO").value = N(S.meta.o) || ""; $("mY").value = N(S.meta.y) || ""; $("pct").value = S.pct;
  rowsG(); rowsD(); $("demo").hidden = !demo;
}

/* =================== pintar =================== */
let C = null;
function render() {
  C = calc();
  const {plan, base, libre} = C, total = plan.serie[0];
  $("eye").setAttribute("aria-pressed", pref.hide); $("eye").setAttribute("aria-label", pref.hide ? "Mostrar montos" : "Ocultar montos");
  $("sI").textContent = money(N(S.ingreso)); $("sG").textContent = money(C.g); $("sM").textContent = money(C.mins);
  $("sL").textContent = money(libre); $("sL").className = libre < 0 ? "warn" : "";
  document.querySelectorAll(".seg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.e === S.estrategia));
  $("eNote").textContent = S.estrategia === "bola" ? "Bola de nieve: primero la de saldo más pequeño. Terminas deudas rápido y eso motiva." : "Avalancha: primero la de interés más alto. Es la que menos dinero te cuesta.";
  $("pD").textContent = S.pct + "% a deudas · " + money(C.extra); $("pS").textContent = (100 - S.pct) + "% para mí · " + money(C.ahorro);
  $("kFree").textContent = money(libre); $("kInt").textContent = plan.meses === null ? "—" : money(plan.interes);
  $("kSave").textContent = plan.meses !== null && base.meses !== null ? money(Math.max(0, base.interes - plan.interes)) : plan.meses !== null && total ? "mucho" : "—";
  if (!total) { $("hLab").textContent = "Deudas"; $("hDate").textContent = "¡Sin deudas!"; $("hSub").textContent = "Todo tu dinero libre puede ir a tus metas."; }
  else if (libre < 0) { $("hLab").textContent = "Atención"; $("hDate").textContent = "Faltan " + money(-libre); $("hSub").textContent = "Tus gastos y pagos mínimos son más que tu ingreso. Revisa tus gastos en «Mi mes»."; }
  else if (plan.meses === null) { $("hLab").textContent = "Libre de deudas en"; $("hDate").textContent = "+50 años"; $("hSub").textContent = "Tus pagos apenas cubren los intereses. En «Para mí», manda más a deudas."; }
  else { $("hLab").textContent = "Libre de deudas en"; $("hDate").textContent = when(plan.meses); $("hSub").textContent = "En " + dur(plan.meses) + (base.meses ? ", en vez de " + dur(base.meses) + " pagando solo el mínimo." : ". Solo con mínimos no terminarías nunca."); }
  $("cTitle").textContent = total ? "Deuda total hoy: " + money(total) : "Deuda total";
  $("plan").innerHTML = plan.order.map((d, k) => { const x = S.deudas.find(z => z.id === d.id); return `<div class="step"><span class="num">${k + 1}</span><div>${esc(x.n || "Deuda")}<small>${esc(money(N(x.s)))} · ${N(x.t)}% anual</small></div><div class="w">${d.done ? esc(when(d.done)) : "—"}<small>queda pagada</small></div></div>`; }).join("") || `<p class="cap mt0">Agrega tus deudas en la pestaña «Deudas».</p>`;

  const o = N(S.meta.o), y = N(S.meta.y), falta = Math.max(0, o - y), pc = (o ? Math.min(100, y / o * 100) : 0) + "%";
  $("mBar").style.width = pc; $("mBar2").style.width = pc;
  let t;
  if (!o) t = "Escribe cuánto necesitas para tu meta.";
  else if (!falta) t = "¡Meta cumplida!";
  else if (C.ahorro > 0) { const m = Math.ceil(falta / C.ahorro); t = "Te faltan " + money(falta) + ". Con " + money(C.ahorro) + " al mes la logras en " + dur(m) + " (" + when(m) + ")."; }
  else t = "Te faltan " + money(falta) + ". Mueve la barra para apartar algo cada mes.";
  if (plan.meses && total && libre >= 0) t += " Cuando termines tus deudas tendrás " + money(libre + C.mins) + " al mes para ti.";
  $("mNote").textContent = t;
  $("mResumen").innerHTML = `<b>${esc(S.meta.n || "Mi meta")}</b><p class="note">${esc(t)}</p>`;

  const E = events();
  const cost = E.ev.filter(e => e.kind !== "corte"), tot = cost.reduce((a, e) => a + e.m, 0), done = cost.filter(e => e.st === "pagado" || e.st === "autopagado").reduce((a, e) => a + e.m, 0);
  $("pMes").textContent = MESL[E.mo] + " " + E.y;
  $("pSum").textContent = "Pagado " + money(done) + " de " + money(tot);
  $("pBar").style.width = (tot ? Math.min(100, done / tot * 100) : 0) + "%";
  const venc = cost.filter(e => e.st === "vencido").length, sinf = cost.filter(e => e.st === "sinfecha").length;
  $("pNote").textContent = (tot - done > 0.5 ? "Te falta pagar " + money(tot - done) + " este mes." : "Ya cubriste todo este mes.") + (venc ? " Tienes " + venc + (venc > 1 ? " pagos vencidos." : " pago vencido.") : "") + (sinf ? " " + sinf + (sinf > 1 ? " cosas no tienen" : " cosa no tiene") + " día de pago." : "");
  $("payList").innerHTML = E.ev.map(e => evRow(e, true)).join("") || `<p class="cap mt0">Agrega tus gastos y deudas para ver tus pagos.</p>`;
  const rank = {vencido: 0, hoy: 1, pronto: 2, pendiente: 3};
  const up = cost.filter(e => e.st in rank).sort((a, b) => rank[a.st] - rank[b.st] || a.day - b.day).slice(0, 3);
  const autos = cost.filter(e => e.st === "auto").length;
  $("next").innerHTML = (up.map(e => evRow(e, true)).join("") || `<p class="cap mt0">No tienes pagos pendientes con fecha este mes.</p>`) + (autos ? `<p class="cap">${autos} ${autos > 1 ? "pagos se pagan solos" : "pago se paga solo"} este mes. No te preocupes por ${autos > 1 ? "ellos" : "él"}.</p>` : "") + `<button class="link" data-tab="pagos">Ver todos los pagos</button>`;
  draw();
}

const fig = $("fig");
function draw() {
  if (!C) return;
  const W = fig.clientWidth, H = fig.clientHeight; if (!W || !H) return;
  const a = C.plan.serie, b = C.base.serie, max = Math.max(...a, ...b, 1);
  const len = Math.max(2, Math.min(C.base.meses ? b.length : Math.ceil(a.length * 1.6), 600), a.length);
  const L = 48, R = 12, T = 18, B = 24, w = W - L - R, h = H - T - B;
  const x = i => L + i / (len - 1) * w, y = v => T + h - v / max * h;
  const path = s => s.slice(0, len).map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
  const p10 = 10 ** Math.floor(Math.log10(max)); const st = [.2, .25, .5, 1, 2, 2.5, 5].map(k => k * p10).find(k => max / k <= 4) || p10 * 5;
  const fmt = v => pref.hide ? "•" : v >= 1000 ? (v / 1000).toLocaleString("es-MX") + "k" : String(v);
  let g = ""; for (let v = 0; v <= max + 1e-9; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(Math.round(v)))}</text>`;
  const years = len / 12, stepM = years > 8 ? 36 : years > 3 ? 24 : len > 12 ? 12 : 3; let xs = "";
  for (let i = stepM; i < len - stepM / 3; i += stepM) xs += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(stepM >= 12 ? when(i).slice(4) : "+" + i + " m")}</text>`;
  xs += `<text x="${L}" y="${H - 6}" text-anchor="start">hoy</text>`;
  const end = a.length - 1, area = a.length > 1 ? path(a) + `L${x(end)} ${y(0)}L${x(0)} ${y(0)}Z` : "";
  const lx = x(end), anchor = lx > W - 60 ? "end" : lx < L + 40 ? "start" : "middle";
  fig.innerHTML = `<svg>${g}${xs}<path d="${area}" fill="var(--acc)" opacity=".18"/><path d="${path(b)}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="5 5"/><path d="${path(a)}" fill="none" stroke="var(--acc)" stroke-width="3"/>${C.plan.meses ? `<circle cx="${lx}" cy="${y(0)}" r="6" fill="var(--acc)"/><text class="ink" x="${lx}" y="${y(0) - 12}" text-anchor="${anchor}">${esc(when(C.plan.meses))}</text>` : ""}</svg>`;
}
const ro = new ResizeObserver(draw); ro.observe(fig);

/* =================== seguridad: cifrado con PIN =================== */
const te = new TextEncoder(), td = new TextDecoder(), ITER = 310000;
let ckey = null, csalt = null;
const b64 = u => { u = new Uint8Array(u); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function derive(pin, salt, it) {
  const base = await crypto.subtle.importKey("raw", te.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name: "PBKDF2", salt, iterations: it || ITER, hash: "SHA-256"}, base, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
}
async function seal(obj, k, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: "AES-GCM", iv}, k, te.encode(JSON.stringify(obj)));
  return {app: "misfinanzas", enc: 1, it: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct)};
}
async function unseal(box, pin) {
  const salt = ub64(box.salt), k = await derive(pin, salt, box.it);
  const pt = await crypto.subtle.decrypt({name: "AES-GCM", iv: ub64(box.iv)}, k, ub64(box.ct));
  return {obj: JSON.parse(td.decode(pt)), k, salt};
}
const isBox = o => o && o.enc === 1 && typeof o.ct === "string" && typeof o.iv === "string" && typeof o.salt === "string";
const validPin = p => /^\d{4,8}$/.test(p);

let saveT = null, chain = Promise.resolve();
function save() {
  const snap = JSON.stringify(S);
  chain = chain.then(async () => {
    try {
      const v = ckey ? JSON.stringify(await seal(JSON.parse(snap), ckey, csalt)) : snap;
      if (!ls.set(KEY, v)) throw 0;
    } catch (e) { toast("No se pudo guardar. Revisa el espacio del teléfono."); }
  });
  return chain;
}
function changed() { if (demo) { demo = false; $("demo").hidden = true; } render(); clearTimeout(saveT); saveT = setTimeout(save, 400); }

/* bloqueo */
function fails() { try { return JSON.parse(ls.get(FAILS) || "{}"); } catch (e) { return {}; } }
let lockTimer = null;
function lockWait() {
  const f = fails(), wait = Math.ceil(((f.until || 0) - Date.now()) / 1000);
  clearTimeout(lockTimer);
  if (wait > 0) { $("lockBtn").disabled = true; $("lockMsg").textContent = "Demasiados intentos. Espera " + wait + " s."; lockTimer = setTimeout(lockWait, 1000); return true; }
  $("lockBtn").disabled = false; return false;
}
function showLock() {
  $("lock").hidden = false; $("app").hidden = true; $("sheet").hidden = true;
  $("lockPin").value = ""; $("lockMsg").textContent = ""; $("forgotBox").hidden = true;
  if (!lockWait()) setTimeout(() => $("lockPin").focus(), 50);
}
$("lockForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (lockWait()) return;
  const pin = $("lockPin").value;
  let box; try { box = JSON.parse(ls.get(KEY)); } catch (er) {}
  if (!isBox(box)) { location.reload(); return; }
  $("lockBtn").disabled = true; $("lockMsg").textContent = "Abriendo…";
  try {
    const r = await unseal(box, pin);
    ckey = r.k; csalt = r.salt; S = norm(r.obj); demo = false;
    ls.del(FAILS);
    $("lock").hidden = true; $("app").hidden = false; $("lockPin").value = "";
    fill(); render(); secUI(); show(ls.get("mf-tab") || "resumen");
  } catch (er) {
    const f = fails(); f.n = (f.n || 0) + 1;
    if (f.n >= 5) f.until = Date.now() + 30000 * 2 ** Math.min(f.n - 5, 6);
    ls.set(FAILS, JSON.stringify(f));
    $("lockPin").value = "";
    if (!lockWait()) { $("lockMsg").textContent = "PIN incorrecto." + (f.n >= 3 ? " Intento " + f.n + "." : ""); $("lockBtn").disabled = false; }
  }
});
$("forgot").addEventListener("click", () => { $("forgotBox").hidden = !$("forgotBox").hidden; });

/* bloquear al salir de la app */
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); document.body.classList.add("cover"); if (ckey && +pref.lockAfter === 0) lockNow(); }
  else { document.body.classList.remove("cover"); if (ckey && Date.now() - hiddenAt >= (+pref.lockAfter || 0) * 1000) lockNow(); }
});
async function lockNow() { clearTimeout(saveT); await save(); location.reload(); }

/* panel de seguridad */
function secUI() { $("secOff").hidden = !!ckey; $("secOn").hidden = !ckey; $("pinChange").hidden = true; $("lockAfter").value = String(+pref.lockAfter || 0); }
function secMsg(s, bad) { $("secMsg").hidden = false; $("secMsg").textContent = s; $("secMsg").className = "note" + (bad ? " warn" : ""); }
async function setPin(pin) { csalt = crypto.getRandomValues(new Uint8Array(16)); ckey = await derive(pin, csalt); demo = false; $("demo").hidden = true; await save(); }
$("pinSet").addEventListener("click", async () => {
  const a = $("pinNew").value, b = $("pinNew2").value;
  if (!validPin(a)) return secMsg("El PIN debe tener de 4 a 8 números.", true);
  if (a !== b) return secMsg("Los dos PIN no son iguales.", true);
  $("pinSet").disabled = true;
  try { await setPin(a); $("pinNew").value = $("pinNew2").value = ""; secUI(); secMsg("Listo. Tu información ahora está cifrada con tu PIN. No lo olvides: sin él no se puede abrir."); }
  catch (e) { secMsg("No se pudo activar el PIN en este navegador.", true); }
  $("pinSet").disabled = false;
});
$("pinChangeB").addEventListener("click", () => { $("pinChange").hidden = !$("pinChange").hidden; });
async function checkCur() {
  try { const box = JSON.parse(ls.get(KEY)); await unseal(box, $("pinCur").value); return true; } catch (e) { secMsg("El PIN actual no es correcto.", true); return false; }
}
$("pinSave").addEventListener("click", async () => {
  const a = $("pinA").value, b = $("pinB").value;
  if (!validPin(a)) return secMsg("El PIN nuevo debe tener de 4 a 8 números.", true);
  if (a !== b) return secMsg("Los dos PIN nuevos no son iguales.", true);
  await chain; if (!(await checkCur())) return;
  await setPin(a); ["pinCur", "pinA", "pinB"].forEach(i => $(i).value = ""); secUI(); secMsg("PIN cambiado.");
});
$("pinRemove").addEventListener("click", async () => {
  await chain; if (!(await checkCur())) return;
  ckey = null; csalt = null; await save(); $("pinCur").value = ""; secUI(); secMsg("Quitaste el PIN. Tus datos ya no están cifrados.");
});
$("lockAfter").addEventListener("change", e => { pref.lockAfter = +e.target.value; savePref(); });
$("lockNow").addEventListener("click", lockNow);
$("eye").addEventListener("click", () => { pref.hide = !pref.hide; savePref(); render(); });

/* =================== respaldo =================== */
function bMsg(s, bad) { $("bMsg").hidden = false; $("bMsg").textContent = s; $("bMsg").className = "note" + (bad ? " warn" : ""); }
async function backup() {
  await chain;
  const d = new Date(), name = "finanzas-" + d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") + ".json";
  const body = ckey ? JSON.stringify(await seal(S, ckey, csalt)) : JSON.stringify(Object.assign({app: "misfinanzas"}, S));
  const file = new File([body], name, {type: "application/json"});
  try { if (navigator.canShare && navigator.canShare({files: [file]})) { await navigator.share({files: [file], title: "Respaldo de Mis finanzas"}); bMsg("Listo. Guárdalo en Archivos o en iCloud Drive." + (ckey ? " Va cifrado con tu PIN." : "")); return; } }
  catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  bMsg("Respaldo descargado: " + name + (ckey ? " (cifrado con tu PIN)." : "."));
}
let pendingBox = null;
function restore(obj) { S = norm(obj); demo = false; fill(); render(); save(); show("resumen"); }
$("imp").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; $("impPinBox").hidden = true; pendingBox = null;
  if (!f) return;
  if (f.size > 2e6) return bMsg("Ese archivo es demasiado grande para ser un respaldo.", true);
  try {
    const o = JSON.parse(await f.text());
    if (isBox(o)) { pendingBox = o; $("impPinBox").hidden = false; $("impPin").focus(); return; }
    if (o && Array.isArray(o.gastos) && Array.isArray(o.deudas)) { restore(o); bMsg("Datos restaurados."); }
    else bMsg("Ese archivo no es un respaldo de Mis finanzas.", true);
  } catch (er) { bMsg("No se pudo leer el archivo.", true); }
});
$("impPinGo").addEventListener("click", async () => {
  if (!pendingBox) return;
  try {
    const r = await unseal(pendingBox, $("impPin").value);
    if (!ckey) { ckey = r.k; csalt = r.salt; secUI(); }
    restore(r.obj); $("impPin").value = ""; $("impPinBox").hidden = true; pendingBox = null;
    bMsg("Datos restaurados." + (ckey ? " Siguen protegidos con PIN." : ""));
  } catch (e) { bMsg("PIN incorrecto para ese respaldo.", true); }
});

/* =================== pestañas =================== */
const TITLES = {resumen: "Resumen", pagos: "Pagos", mes: "Mi mes", deudas: "Deudas", meta: "Para mí"};
function show(t) {
  const tab = TITLES[t] ? t : "resumen";
  for (const k in TITLES) $("t-" + k).hidden = k !== tab;
  document.querySelectorAll("nav button").forEach(b => { if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  $("title").textContent = TITLES[tab]; window.scrollTo(0, 0); ls.set("mf-tab", tab);
}

/* =================== entender texto =================== */
const STOP = new Set("de del la el los las lo un una unos unas mi mis tu tus su sus en al a y e o u con que por para es son se me nos le les como mas menos solo sola solos cada mes meses mensual mensuales mensualmente pago pagos pagamos pagar pagan paga pague gasto gastos gastamos gasta gastar tengo tenemos tiene tienen hay aprox aproximadamente casi pesos peso dolares dolar soles sol quetzales euros euro colones lempiras bolivares cordobas lucas varos total tambien ademas pero luego dia dias semana semanal semanales quincena quincenal ano anual este esta esa ese eso va van voy debo debemos debe deben interes minimo minima fijo fijos fija fijas cuesta cuestan sale salen vez veces algo dinero plata nada ya otro otra otros otras quiero queremos necesito necesitamos gano ganamos gana ganancia sueldo salario ingreso ingresos cobro recibo saldo deuda deudas adeudo corte corta tasa ahorrar ahorro ahorrado meta juntar guardar guardado llevo hace hago son eso como unos cerca mas o menos todo todos aparte".split(" "));
const NUMS = "\\$?\\s?(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?:\\s?(millones|millon|mil|k)\\b)?";
const DAYN = "(\\d{1,2})(?:ro|ero|er|o|º|°)?\\b(?!\\s*(?:%|mil\\b|k\\b|[.,]\\d|\\d|por\\s*ciento))";
function numVal(s, mult) {
  const m = s.match(/^(.*?)(?:[.,](\d{1,2}))?$/);
  let v = parseFloat(m[1].replace(/[.,]/g, "") + (m[2] ? "." + m[2] : ""));
  if (mult) v *= /^(k|mil)$/.test(mult) ? 1e3 : 1e6;
  return v;
}
const lowOf = t => [...t].map(ch => { const n = ch.normalize("NFD")[0].toLowerCase(); return n.length === 1 ? n : " "; }).join("");
const keyOf = s => lowOf(String(s || "")).replace(/[^a-z0-9]+/g, " ").trim();

function parse(text) {
  const chars = [...String(text).slice(0, 4000)], low = lowOf(chars.join(""));
  // 1. partir en frases (fuertes: . ; salto) y partes (débiles: , y e)
  const spans = []; let last = 0;
  const SEP = /(\n+|;|\.(?=\s|$))|(,(?=\s)|\s(?:y|e|pero|tambien|ademas|luego)\s)/g; let mm;
  while ((mm = SEP.exec(low))) { if (mm.index > last) spans.push({a: last, b: mm.index, strong: !!mm[1]}); else if (spans.length && mm[1]) spans[spans.length - 1].strong = true; last = mm.index + mm[0].length; }
  if (last < low.length) spans.push({a: last, b: low.length, strong: true});
  if (spans.length) spans[spans.length - 1].strong = true;

  const blank = (w, re, fn) => w.replace(re, (...m) => { if (fn) fn(m); return " ".repeat(m[0].length); });
  function analyze(a, b) {
    const full = low.slice(a, b), o = {a, b, full, auto: false, corte: "", dia: "", t: "", p: "", pm: 0, amts: [], freq: 1, words: []};
    let w = full;
    w = blank(w, /\b(?:domiciliad[oa]s?|automatic[oa]s?|automaticamente|se (?:me |nos )?(?:descuenta|cobra|paga)n? sol[oa]s?|(?:me|nos) (?:lo |la )?descuentan|se (?:me |nos )?descuentan?|cargo automatico|debito automatico)\b/g, () => o.auto = true);
    w = blank(w, new RegExp("\\b(?:fecha\\s+de\\s+)?(?:corte|corta|cortan|cierre|cierra)[\\s:]+(?:es\\s+)?(?:el\\s+|los\\s+)?(?:dia\\s+)?" + DAYN + "(?:\\s+de\\s+cada\\s+mes)?", "g"), m => { const d = D(m[1]); if (d) o.corte = d; });
    const setDia = m => { const d = D(m[1]); if (d) o.dia = d; };
    w = blank(w, new RegExp("\\b(?:(?:se\\s+)?(?:paga|pagan|pago|pagar|pagarla|pagarlo|vence|vencen|cobran|cobra)|limite(?:\\s+de\\s+pago)?|fecha(?:\\s+limite)?(?:\\s+de\\s+pago)?)[\\s:]+(?:es\\s+)?(?:antes\\s+del?|el|los|cada|al)\\s+(?:dia\\s+)?" + DAYN + "(?:\\s+de\\s+cada\\s+mes)?", "g"), setDia);
    w = blank(w, new RegExp("\\b(?:el\\s+|los\\s+)?(?:dias?\\s+)?" + DAYN.replace("\\b(?!", "\\s+de\\s+cada\\s+mes\\b(?!"), "g"), setDia);
    w = blank(w, new RegExp("\\b(?:cada\\s+|el\\s+|los\\s+)?dias?\\s+" + DAYN, "g"), setDia);
    w = blank(w, new RegExp("\\b(?:el|los)\\s+" + DAYN, "g"), setDia);
    w = blank(w, /(?:\bal\s+|\b(?:interes|tasa)(?:\s+anual)?(?:\s+(?:de|del|es))?\s+)?(\d+(?:[.,]\d+)?)\s*(?:%|por\s*ciento)(?:\s+(?:anual|de\s+interes|interes|mensual))?/g, m => { let v = parseFloat(m[1].replace(",", ".")); if (/mensual/.test(m[0])) v *= 12; o.t = v; });
    w = blank(w, /\b(?:interes|tasa)(?:\s+anual)?[\s:]+(?:de\s+|del\s+|es\s+)?(\d+(?:[.,]\d+)?)\b/g, m => { o.t = parseFloat(m[1].replace(",", ".")); });
    w = blank(w, new RegExp("\\b(?:(?:pago\\s+)?(?:minimo|mensualidad(?:es)?|cuotas?|abonos?|letras?)(?:\\s+mensual(?:es)?)?(?:\\s+es)?[\\s:]+(?:es\\s+)?(?:de\\s+)?|pagos?\\s+(?:mensual(?:es)?\\s+)?de\\s+)(?:como\\s+)?" + NUMS, "g"), m => { o.p = numVal(m[1], m[2]); });
    w = blank(w, new RegExp(NUMS + "\\s+(?:de\\s+)?(minimo|mensualidad|mensuales|mensual|al\\s+mes|por\\s+mes|cada\\s+mes|de\\s+pago\\s+minimo)\\b", "g"), m => { const v = numVal(m[1], m[2]); if (/minimo|mensualidad/.test(m[3])) o.p = v; else o.pm = v; });
    w = blank(w, /\b(?:(?:a|por|cada)\s+(?:la\s+)?semana|semanal(?:es|mente)?)\b/g, () => o.freq = 4.33);
    w = blank(w, /\b(?:(?:a|por|cada)\s+(?:la\s+)?quincena|quincenal(?:es|mente)?|cada\s+(?:quince|15)\s+dias)\b/g, () => o.freq = 2);
    w = blank(w, /\b(?:(?:al|por)\s+dia\b(?!\s+\d)|diari[oa]s?|diariamente)\b/g, () => o.freq = 30);
    w = blank(w, /\b(?:(?:al|por|cada)\s+ano|anual(?:es|mente)?)\b/g, () => o.freq = 1 / 12);
    w = blank(w, new RegExp(NUMS, "g"), m => { const v = numVal(m[1], m[2]); if (v > 0) o.amts.push(v); });
    const WR = /[a-z]+/g; let x;
    while ((x = WR.exec(w))) o.words.push({w: x[0], i: a + x.index, l: x[0].length, stop: STOP.has(x[0]) || x[0].length < 2});
    o.content = o.words.filter(z => !z.stop);
    o.hasAmt = o.amts.length > 0 || o.pm > 0 || o.p !== "";
    o.hasAttr = o.auto || o.corte || o.dia || o.t !== "";
    const f = full;
    if (/\bya\s+(?:lo\s+|la\s+|los\s+|las\s+)?(?:pague|pagamos|pagaste|cubri|liquide|abone|deposite)\b/.test(f)) o.cat = "pagado";
    else if (!o.hasAmt && /\b(?:bola de nieve|menor saldo|(?:mas )?(?:chica|pequena|chiquita) primero)\b/.test(f)) { o.cat = "estrategia"; o.e = "bola"; }
    else if (!o.hasAmt && /\b(?:avalancha|mayor interes|interes mas alto|mas interes primero)\b/.test(f)) { o.cat = "estrategia"; o.e = "avalancha"; }
    else if (/\b(?:gano|ganamos|gana|ganancia|sueldo|salario|ingresos?|me pagan|nos pagan|cobro|me depositan|nomina|me entra|entran)\b|\brecibo\b(?!\s+de\s+(?:luz|agua|gas|telefono|internet|cable|celular))/.test(f)) o.cat = "ingreso";
    else if (/\b(?:debo|debemos|deuda|deudas|adeudo|tarjetas?|prestamos?|creditos?|financiamiento|hipoteca|meses sin intereses)\b/.test(f) || o.corte || (o.t !== "" && !/\bpara mi\b/.test(f))) o.cat = "deuda";
    else if (/\b(?:ahorrar|ahorro|ahorrado|meta|juntar|guardar|guardado|para mi|ya tengo|llevo)\b/.test(f)) o.cat = "meta";
    else if (o.hasAmt) o.cat = "gasto";
    else o.cat = null;
    return o;
  }
  // 2. unir partes que van juntas
  let parts = spans.map(s => ({...s}));
  for (let guard = 0; guard < 200; guard++) {
    let changedP = false;
    for (let i = 0; i < parts.length; i++) {
      const o = analyze(parts[i].a, parts[i].b);
      // relleno sin datos ("aprox", "y") -> se quita
      if (!o.content.length && !o.hasAmt && !o.hasAttr && !o.cat) { if (i > 0) parts[i - 1].strong = parts[i - 1].strong || parts[i].strong; parts.splice(i, 1); changedP = true; break; }
      // solo datos sueltos ("mínimo 110", "corta el 15", "se paga solo el 10") -> van con lo anterior
      const attrOnly = !o.content.length && !o.amts.length && !o.pm && (o.hasAttr || o.p !== "") && !/\b(?:debo|debemos|deuda|tarjetas?|prestamos?|creditos?|gano|ganamos|sueldo|ya)\b/.test(o.full);
      if (attrOnly && i > 0) { parts[i - 1] = {a: parts[i - 1].a, b: parts[i].b, strong: parts[i].strong}; parts.splice(i, 1); changedP = true; break; }
      // un nombre sin cantidad ("Luz" en "Luz e internet 120") -> va con lo siguiente
      if (!o.cat && o.content.length && !o.hasAmt && !parts[i].strong && i < parts.length - 1) {
        const prev = i > 0 ? analyze(parts[i - 1].a, parts[i - 1].b) : null;
        if (!(prev && prev.cat === "pagado")) { parts[i] = {a: parts[i].a, b: parts[i + 1].b, strong: parts[i + 1].strong}; parts.splice(i + 1, 1); changedP = true; break; }
      }
    }
    if (!changedP) break;
  }
  // 3. convertir en acciones
  const nameOf = (o, skip) => {
    const ws = o.words, ci = ws.map((z, k) => (!z.stop && !(skip && skip.test(z.w))) ? k : -1).filter(k => k >= 0);
    if (!ci.length) return "";
    const KEEP = /^(de|del|e|y|la|a|al|en)$/;
    const out = [];
    for (let k = ci[0]; k <= ci[ci.length - 1]; k++) { const z = ws[k]; if ((!z.stop && !(skip && skip.test(z.w))) || KEEP.test(z.w)) out.push(chars.slice(z.i, z.i + z.l).join("")); }
    while (out.length && KEEP.test(keyOf(out[out.length - 1]))) out.pop();
    const s = out.join(" ").slice(0, 60);
    return s ? s[0].toUpperCase() + s.slice(1) : "";
  };
  const ops = [], unk = []; let lastCat = null, lastDebt = null, income = 0, incomeSet = false;
  for (const pt of parts) {
    const o = analyze(pt.a, pt.b), raw = chars.slice(pt.a, pt.b).join("").trim();
    let cat = o.cat;
    if (!cat && lastCat === "pagado" && o.content.length && !o.hasAmt) cat = "pagado";
    if (!cat && lastDebt && (o.hasAttr || o.p !== "")) cat = "deuda";
    if (cat === "ingreso") {
      const v = (o.pm || Math.max(0, ...o.amts)) * o.freq;
      if (v > 0) { income += v; incomeSet = true; } else if (raw) unk.push(raw);
    } else if (cat === "gasto") {
      const m = (o.pm || o.amts[0] || (o.p !== "" ? o.p : 0)) * o.freq;
      ops.push({type: "gasto", n: nameOf(o) || "Gasto", m: Math.round(m * 100) / 100, dia: o.dia, auto: o.auto});
    } else if (cat === "deuda") {
      const tipo = /\btarjetas?\b/.test(o.full) ? "tarjeta" : /\b(?:prestamos?|creditos?|hipoteca|financiamiento)\b/.test(o.full) ? "prestamo" : "";
      const s = o.amts.length ? Math.max(...o.amts) : 0, p = o.p !== "" ? o.p : o.pm || "";
      let n = nameOf(o, /^(?:debo|deuda)$/);
      const who = !tipo && /\bdebo\b.*?\ba\s+((?:mi|mis|su|sus)\s+[a-z]+|[a-z]{3,})/.exec(o.full);
      if (who) { const st = o.a + who.index + who[0].length - who[1].length; n = "Deuda con " + chars.slice(st, st + who[1].length).join(""); }
      const op = {type: "deuda", n, tipo, s, t: o.t, p, corte: o.corte, dia: o.dia, auto: o.auto};
      if (!n && lastDebt && !s) { for (const k of ["t", "p", "corte", "dia"]) if (op[k] !== "") lastDebt[k] = op[k]; if (op.auto) lastDebt.auto = true; }
      else if (!n && lastDebt && s && !lastDebt.s) { lastDebt.s = s; for (const k of ["t", "p", "corte", "dia"]) if (op[k] !== "") lastDebt[k] = op[k]; if (op.auto) lastDebt.auto = true; }
      else if (!s && p === "" && op.t === "" && !op.corte && !op.dia && !op.auto) { if (raw) unk.push(raw); }
      else { if (!op.n) op.n = tipo === "tarjeta" ? "Tarjeta de crédito" : tipo === "prestamo" ? "Préstamo" : "Deuda"; ops.push(op); lastDebt = op; }
    } else if (cat === "meta") {
      const pctM = o.t !== "" ? o.t : null;
      if (pctM !== null && !o.amts.length) { ops.push({type: "pct", v: /\b(?:a|para)\s+(?:las\s+)?deudas\b/.test(o.full) ? pctM : 100 - pctM}); }
      else {
        const have = /\b(?:ya\s+tengo|tengo\s+(?:ahorrado|guardado|juntado)|llevo)\b/.test(o.full);
        const pi = o.full.search(/\bpara\s+(?!mi\b)/);
        let n = "";
        if (pi >= 0) { const sub = analyze(o.a + pi, o.b); n = nameOf(sub, /^(?:para|ahorrar|juntar|guardar|quiero)$/); }
        const v = o.amts.length ? Math.max(...o.amts) : o.pm || 0;
        const prevOp = ops[ops.length - 1], mo = {type: "meta", n, o: have ? "" : v || "", y: have ? v : ""};
        if (prevOp && prevOp.type === "meta") { if (mo.n) prevOp.n = mo.n; if (mo.o) prevOp.o = mo.o; if (mo.y) prevOp.y = mo.y; }
        else ops.push(mo);
      }
    } else if (cat === "estrategia") ops.push({type: "estrategia", e: o.e});
    else if (cat === "pagado") { const n = nameOf(o, /^(?:ya|pague|pagamos|cubri|liquide|abone|deposite)$/); if (n) ops.push({type: "pagado", n}); else if (raw) unk.push(raw); }
    else if (raw && /[a-z0-9]/i.test(raw)) unk.push(raw);
    lastCat = cat; if (cat !== "deuda" && cat) lastDebt = null;
  }
  if (incomeSet) ops.unshift({type: "ingreso", v: Math.round(income * 100) / 100});
  return {ops, unk};
}

function findIdx(list, op) {
  const k = keyOf(op.n); if (!k) return -1;
  let i = list.findIndex(x => keyOf(x.n) === k); if (i >= 0) return i;
  if (op.type === "deuda" && /^tarjeta( de credito)?$/.test(k)) { const ts = list.filter(x => x.tipo === "tarjeta"); if (ts.length === 1) return list.indexOf(ts[0]); }
  return list.findIndex(x => { const a = keyOf(x.n); return a && Math.min(a.length, k.length) >= 3 && (a.includes(k) || k.includes(a)); });
}
function applyOps(base, ops) {
  const T = norm(base), out = [], mk = monthKey();
  const dias = (o) => [o.dia ? "día de pago " + o.dia : "", o.auto ? "se paga solo" : ""].filter(Boolean);
  for (const op of ops) {
    if (op.type === "ingreso") { T.ingreso = op.v; out.push(["Ingreso mensual", money(op.v)]); }
    else if (op.type === "gasto") {
      const i = findIdx(T.gastos, op), g = i >= 0 ? T.gastos[i] : {id: uid(), n: op.n, m: "", dia: "", auto: false};
      if (op.m) g.m = op.m; if (op.dia) g.dia = op.dia; if (op.auto) g.auto = true;
      if (i < 0) T.gastos.push(g);
      out.push([(i < 0 ? "Nuevo gasto: " : "Actualizo gasto: ") + g.n, [op.m ? money(op.m) + " al mes" : "", ...dias(op)].filter(Boolean).join(" · ")]);
    } else if (op.type === "deuda") {
      const i = findIdx(T.deudas, op), d = i >= 0 ? T.deudas[i] : {id: uid(), n: op.n, tipo: op.tipo || guessTipo(op.n), s: "", t: "", p: "", corte: "", dia: "", auto: false};
      if (op.tipo) d.tipo = op.tipo;
      for (const k of ["s", "t", "p", "corte", "dia"]) if (op[k] !== "" && op[k] !== 0) d[k] = op[k];
      if (op.auto) d.auto = true;
      if (i < 0) T.deudas.push(d);
      out.push([(i < 0 ? "Nueva deuda: " : "Actualizo deuda: ") + d.n, [op.s ? "debes " + money(op.s) : "", op.t !== "" ? op.t + "% anual" : "", op.p !== "" ? "mínimo " + money(op.p) : "", op.corte ? "corte día " + op.corte : "", ...dias(op)].filter(Boolean).join(" · ")]);
    } else if (op.type === "meta") {
      if (op.n) T.meta.n = op.n; if (op.o) T.meta.o = op.o; if (op.y) T.meta.y = op.y;
      out.push(["Tu meta" + (T.meta.n ? ": " + T.meta.n : ""), [op.o ? "necesitas " + money(op.o) : "", op.y ? "ya tienes " + money(op.y) : ""].filter(Boolean).join(" · ")]);
    } else if (op.type === "pct") { T.pct = Math.min(100, Math.max(0, Math.round(op.v / 5) * 5)); out.push(["Reparto de tu dinero libre", T.pct + "% a deudas · " + (100 - T.pct) + "% para ti"]); }
    else if (op.type === "estrategia") { T.estrategia = op.e; out.push(["Orden para pagar", op.e === "bola" ? "primero la de menor saldo" : "primero la de mayor interés"]); }
    else if (op.type === "pagado") {
      let it = T.gastos[findIdx(T.gastos, op)] || T.deudas[findIdx(T.deudas, op)];
      if (it) { const s = new Set(T.pagos[mk] || []); s.add(it.id); T.pagos[mk] = [...s]; out.push(["Marco como pagado este mes", it.n]); }
      else out.push(["No encontré «" + op.n + "»", "Agrégalo primero como gasto o deuda"]);
    }
  }
  T.gastos = T.gastos.filter(g => g.n || N(g.m));
  T.deudas = T.deudas.filter(d => d.n || N(d.s));
  for (const k of Object.keys(T.pagos)) if (k < monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 3, 1))) delete T.pagos[k];
  return {T, out};
}

const EXS = [
  "Gano 2,400 al mes. Pago renta 850 el día 1. Comida 400 al mes. Luz e internet 120, se paga solo el 10. Debo 3,200 en la tarjeta BBVA al 38%, mínimo 110, corta el 15 y se paga el 5. Préstamo de 4,500 al 22% con mensualidad de 180, se descuenta solo el día 28. Quiero ahorrar 1,500 para un fondo de emergencia y ya tengo 100.",
  "La tarjeta Nu corta el 20 y se paga el 10. Debo 1,200 y el mínimo es 60.",
  "Ya pagué la renta y la luz.",
  "El celular de 40 está domiciliado el día 18."
];
let pending = null;
function openSheet() { $("sheet").hidden = false; $("wStep1").hidden = false; $("wStep2").hidden = true; setTimeout(() => $("txt").focus(), 50); }
function closeSheet() { $("sheet").hidden = true; }
$("understand").addEventListener("click", () => {
  const txt = $("txt").value.trim();
  if (!txt) { $("txt").focus(); return; }
  const {ops, unk} = parse(txt);
  const base = demo ? {...VACIO, gastos: [], deudas: []} : S;
  const {T, out} = applyOps(base, ops);
  pending = ops.length ? T : null;
  $("pvDemo").hidden = !demo || !ops.length;
  $("pvList").innerHTML = out.map(([a, b]) => `<li><b>${esc(a)}</b>${b ? `<span>${esc(b)}</span>` : ""}</li>`).join("") || `<li><b>No encontré datos para llenar.</b><span>Prueba con frases como «gano 2000 al mes» o «debo 500 en la tarjeta».</span></li>`;
  $("pvUnk").hidden = !unk.length; $("pvUnk").textContent = unk.length ? "No entendí: " + unk.map(u => "«" + u.slice(0, 80) + "»").join(", ") + ". Puedes escribirlo de otra forma o llenarlo a mano." : "";
  $("pvApply").disabled = !pending;
  $("wStep1").hidden = true; $("wStep2").hidden = false;
});
$("pvBack").addEventListener("click", () => { $("wStep1").hidden = false; $("wStep2").hidden = true; });
$("pvApply").addEventListener("click", () => {
  if (!pending) return;
  S = pending; pending = null; demo = false; fill(); changed(); closeSheet(); $("txt").value = ""; show("resumen");
  toast("Listo. Actualicé tu app con lo que escribiste.");
});
$("sheetClose").addEventListener("click", closeSheet);
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) closeSheet(); });
document.querySelectorAll("[data-ex]").forEach(b => b.addEventListener("click", () => { $("txt").value = EXS[+b.dataset.ex]; $("txt").focus(); }));

let toastT = null;
function toast(s) { $("toast").textContent = s; $("toast").hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $("toast").hidden = true, 3200); }

/* =================== eventos =================== */
document.addEventListener("input", e => {
  const t = e.target, k = t.dataset.k;
  if (t.dataset.g !== undefined) { const g = S.gastos[t.dataset.g]; if (!g) return; g[k] = k === "auto" ? t.checked : k === "dia" ? D(t.value) : t.value; }
  else if (t.dataset.d !== undefined) { const d = S.deudas[t.dataset.d]; if (!d) return; d[k] = k === "auto" ? t.checked : k === "dia" || k === "corte" ? D(t.value) : t.value; if (k === "tipo") { rowsD(); } }
  else if (t.id === "ingreso") S.ingreso = t.value; else if (t.id === "moneda") S.moneda = t.value;
  else if (t.id === "mN") S.meta.n = t.value; else if (t.id === "mO") S.meta.o = t.value; else if (t.id === "mY") S.meta.y = t.value;
  else if (t.id === "pct") S.pct = +t.value; else return;
  changed();
});
let wipeArm = null;
function armWipe(btn, label, fn) {
  if (wipeArm !== btn) { wipeArm = btn; btn.textContent = "¿Seguro? Toca otra vez para borrar todo"; setTimeout(() => { if (wipeArm === btn) { wipeArm = null; btn.textContent = label; } }, 4000); return; }
  wipeArm = null; btn.textContent = label; fn();
}
function wipeAll() { ls.del(KEY); ls.del(FAILS); ls.del("mf-tab"); location.reload(); }
document.addEventListener("click", e => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.tab) { show(t.dataset.tab); return; }
  if (t.dataset.paid) {
    const mk = monthKey(), s = new Set(S.pagos[mk] || []);
    s.has(t.dataset.paid) ? s.delete(t.dataset.paid) : s.add(t.dataset.paid); S.pagos[mk] = [...s];
  }
  else if (t.id === "addG") { S.gastos.push({id: uid(), n: "", m: "", dia: "", auto: false}); rowsG(); $("gn" + (S.gastos.length - 1)).focus(); }
  else if (t.id === "addD") { S.deudas.push({id: uid(), n: "", tipo: "tarjeta", s: "", t: "", p: "", corte: "", dia: "", auto: false}); rowsD(); $("dn" + (S.deudas.length - 1)).focus(); }
  else if (t.dataset.dg) { S.gastos.splice(+t.dataset.dg, 1); rowsG(); }
  else if (t.dataset.dd) { S.deudas.splice(+t.dataset.dd, 1); rowsD(); }
  else if (t.dataset.e) S.estrategia = t.dataset.e;
  else if (t.id === "startHand") { S = norm(VACIO); fill(); show("mes"); }
  else if (t.id === "startWrite" || t.id === "write") { openSheet(); return; }
  else if (t.id === "wipe") { armWipe(t, "Borrar todo y empezar de cero", wipeAll); return; }
  else if (t.id === "wipeLock") { armWipe(t, "Borrar todo y empezar de cero", wipeAll); return; }
  else if (t.id === "exp") { backup(); return; }
  else if (t.id === "impB") { $("imp").click(); return; }
  else return;
  changed();
});

/* =================== arranque =================== */
(function start() {
  let raw = ls.get(KEY), stored = null;
  try { stored = raw ? JSON.parse(raw) : null; } catch (e) {}
  if (isBox(stored)) { S = norm(VACIO); demo = false; showLock(); return; }
  if (stored && Array.isArray(stored.gastos)) { S = norm(stored); demo = false; }
  fill(); render(); secUI(); show(ls.get("mf-tab") || "resumen");
})();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
