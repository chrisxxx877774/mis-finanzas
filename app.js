(() => {
"use strict";

/* =========================================================
   Mis finanzas v3. Todo se calcula y se guarda en el teléfono.
   Solo si la persona activa la IA con su clave, el texto que
   escribe y sus números se envían a Anthropic.
   ========================================================= */

const KEY = "misfinanzas", PREF = "mf-pref", FAILS = "mf-fails";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const N = v => { v = parseFloat(v); return isFinite(v) && v > 0 ? v : 0; };
const D = v => { v = parseInt(v, 10); return v >= 1 && v <= 31 ? v : ""; };
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join("");
const copy = o => JSON.parse(JSON.stringify(o));
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
const monthKey = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
const todayISO = () => { const d = new Date(); return monthKey(d) + "-" + String(d.getDate()).padStart(2, "0"); };
function monthsSince(ref) {
  if (!/^\d{4}-\d{2}$/.test(ref || "")) return 0;
  const [y, m] = ref.split("-").map(Number), n = new Date();
  return Math.max(0, (n.getFullYear() * 12 + n.getMonth()) - (y * 12 + m - 1));
}
const hechos = d => Math.min(N(d.plazo), (+d.pagados || 0) + monthsSince(d.ref));
const saldoDe = d => d.tipo === "meses" && N(d.plazo) && N(d.p) ? Math.max(0, Math.round((N(d.plazo) - hechos(d)) * N(d.p) * 100) / 100) : N(d.s);

const EJ = {
  moneda: "$", ingreso: 2400, cobro: {tipo: "quincenal", dias: [15, 30]}, saldoHoy: 300,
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
    {n: "Televisión", tipo: "meses", p: 120, plazo: 12, pagados: 4, ref: monthKey(), dia: 12}
  ],
  estrategia: "avalancha", pct: 70, meta: {n: "Fondo de emergencia", o: 1500, y: 100}, pagos: {}, extras: []
};
const VACIO = {moneda: "$", ingreso: 0, cobro: {tipo: "quincenal", dias: []}, saldoHoy: "", gastos: [{n: "", m: 0}], deudas: [{n: "", tipo: "tarjeta"}], estrategia: "avalancha", pct: 70, meta: {n: "", o: 0, y: 0}, pagos: {}, extras: []};
const TIPOS = ["tarjeta", "meses", "prestamo", "otro"];
const guessTipo = n => /tarjeta/i.test(n || "") ? "tarjeta" : /pr[eé]stamo|cr[eé]dito|hipoteca|financiamiento/i.test(n || "") ? "prestamo" : "otro";

function norm(o) {
  o = o && typeof o === "object" ? o : {};
  const v = Object.assign(copy(VACIO), o);
  const out = {};
  out.moneda = String(v.moneda || "$").slice(0, 4);
  out.ingreso = N(v.ingreso) || "";
  const cb = v.cobro && typeof v.cobro === "object" ? v.cobro : {};
  out.cobro = {tipo: cb.tipo === "mensual" ? "mensual" : "quincenal", dias: (Array.isArray(cb.dias) ? cb.dias : []).map(D).slice(0, 2)};
  out.saldoHoy = N(v.saldoHoy) || "";
  out.gastos = (Array.isArray(v.gastos) ? v.gastos : []).filter(g => g && typeof g === "object").slice(0, 100).map(g => ({id: String(g.id || uid()).slice(0, 20), n: String(g.n ?? "").slice(0, 60), m: N(g.m) || "", dia: D(g.dia), auto: !!g.auto}));
  out.deudas = (Array.isArray(v.deudas) ? v.deudas : []).filter(d => d && typeof d === "object").slice(0, 60).map(d => ({
    id: String(d.id || uid()).slice(0, 20), n: String(d.n ?? "").slice(0, 60), tipo: TIPOS.includes(d.tipo) ? d.tipo : guessTipo(d.n),
    s: N(d.s) || "", t: N(d.t) || "", p: N(d.p) || "", corte: D(d.corte), dia: D(d.dia), auto: !!d.auto,
    plazo: Math.min(600, Math.round(N(d.plazo))) || "", pagados: d.pagados === "" || d.pagados == null ? "" : Math.max(0, Math.min(600, +d.pagados || 0)),
    ref: /^\d{4}-\d{2}$/.test(d.ref || "") ? d.ref : monthKey()
  }));
  const m = v.meta && typeof v.meta === "object" ? v.meta : {};
  out.meta = {n: String(m.n ?? "").slice(0, 60), o: N(m.o) || "", y: N(m.y) || ""};
  out.pct = Math.min(100, Math.max(0, Math.round(+v.pct) || 0));
  out.estrategia = v.estrategia === "bola" ? "bola" : "avalancha";
  const p = v.pagos && typeof v.pagos === "object" && !Array.isArray(v.pagos) ? v.pagos : {};
  out.pagos = {};
  for (const k of Object.keys(p)) if (/^\d{4}-\d{2}$/.test(k) && Array.isArray(p[k])) out.pagos[k] = p[k].map(String).slice(0, 300);
  out.extras = (Array.isArray(v.extras) ? v.extras : []).filter(x => x && N(x.m)).slice(0, 50).map(x => ({id: String(x.id || uid()).slice(0, 20), f: /^\d{4}-\d{2}-\d{2}$/.test(x.f || "") ? x.f : todayISO(), n: String(x.n ?? "").slice(0, 60), m: N(x.m), aD: N(x.aD), aM: N(x.aM)}));
  out.iaKey = typeof v.iaKey === "string" ? v.iaKey.trim().slice(0, 300) : "";
  return out;
}

let S = norm(EJ), demo = true;
let pref = {hide: false, lockAfter: 60};
try { pref = Object.assign(pref, JSON.parse(ls.get(PREF) || "{}")); } catch (e) {}
const savePref = () => ls.set(PREF, JSON.stringify({hide: !!pref.hide, lockAfter: +pref.lockAfter || 0}));

const fmtN = v => Math.round(v).toLocaleString("es-MX");
const money = v => (v < -0.5 ? "−" : "") + S.moneda + " " + (pref.hide ? "•••" : fmtN(Math.abs(v)));
const MES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
const MESL = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DSEM = ["dom","lun","mar","mié","jue","vie","sáb"];
const when = m => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + m); return MES[d.getMonth()] + " " + d.getFullYear(); };
const dur = m => { const a = Math.floor(m / 12), r = m % 12; return [a ? a + (a > 1 ? " años" : " año") : "", r ? r + (r > 1 ? " meses" : " mes") : ""].filter(Boolean).join(" y ") || "este mes"; };

/* =================== cálculo =================== */
function orderOf(ds) { return [...ds].sort(S.estrategia === "bola" ? (a, b) => a.b - b.b : (a, b) => b.r - a.r || a.b - b.b); }
// Las deudas "a meses" son cuotas fijas: se pagan siempre igual y nunca reciben dinero extra.
// masDisp: dinero que se libera (por ejemplo, al recortar gastos) y que sí se puede usar.
function sim(extra, rollover, deudas, masDisp) {
  const ds = (deudas || S.deudas).map(d => ({id: d.id, b: saldoDe(d), r: N(d.t) / 1200, p: N(d.p), fixed: d.tipo === "meses", done: null, pay1: 0, paid: 0})).filter(d => d.b > 0);
  const order = orderOf(ds.filter(d => !d.fixed));
  // Nunca suponer que pagas más de lo que te entra menos tus gastos.
  const disp = N(S.ingreso) ? Math.max(0, N(S.ingreso) - sum(S.gastos, g => N(g.m)) + (masDisp || 0)) : Infinity;
  const budget = Math.min(sum(ds, d => d.p) + extra, disp);
  const serie = [sum(ds, d => d.b)];
  let interes = 0, m = 0;
  while (serie[serie.length - 1] > 0.5 && m < 600) {
    m++; let paid = 0;
    for (const d of ds) { d.paid = 0; if (d.b <= 0) continue; const it = d.b * d.r; interes += it; d.b += it; const x = Math.min(d.b, d.p); d.b -= x; d.paid += x; paid += x; }
    if (rollover) { let left = budget - paid; for (const d of order) { if (left <= 0) break; if (d.b <= 0) continue; const x = Math.min(d.b, left); d.b -= x; d.paid += x; left -= x; } }
    if (m === 1) for (const d of ds) d.pay1 = d.paid;
    for (const d of ds) if (d.b <= 0.5 && d.done === null) { d.b = 0; d.done = m; }
    serie.push(sum(ds, d => d.b));
  }
  return {serie, interes, meses: serie[serie.length - 1] > 0.5 ? null : m, order, ds};
}
function calc() {
  const g = sum(S.gastos, x => N(x.m)), mins = sum(S.deudas, d => saldoDe(d) ? N(d.p) : 0);
  const libre = N(S.ingreso) - g - mins, lib = Math.max(0, libre), extra = lib * S.pct / 100;
  return {g, mins, libre, extra, ahorro: lib - extra, plan: sim(extra, true), base: sim(0, false)};
}

/* =================== eventos de un mes =================== */
const isIn = e => e.kind === "ingreso" || e.kind === "extra";
function events(k) {
  const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() + k);
  const y = base.getFullYear(), mo = base.getMonth(), dim = new Date(y, mo + 1, 0).getDate(), mk = monthKey(base);
  const today = k === 0 ? new Date().getDate() : 0;
  const paid = new Set(S.pagos[mk] || []), pay1 = {}, done = {};
  for (const d of C.plan.ds) { pay1[d.id] = d.pay1; done[d.id] = d.done; }
  const ev = [];
  const dias = S.cobro.dias.filter(Boolean).slice(0, S.cobro.tipo === "mensual" ? 1 : 2);
  if (N(S.ingreso)) dias.forEach((dd, i) => ev.push({id: "in" + i, n: dias.length > 1 ? "Te pagan (quincena)" : "Te pagan", m: N(S.ingreso) / dias.length, dia: dd, kind: "ingreso"}));
  for (const x of S.extras) if (x.f.slice(0, 7) === mk) ev.push({id: x.id, n: x.n || "Dinero extra", m: N(x.m), dia: +x.f.slice(8, 10), kind: "extra"});
  for (const g of S.gastos) if (N(g.m) || g.n) ev.push({id: g.id, n: g.n || "Gasto", m: N(g.m), dia: g.dia, auto: g.auto, kind: "gasto"});
  for (const d of S.deudas) {
    if (!saldoDe(d)) continue;
    if (done[d.id] != null && done[d.id] <= k) continue;
    const nm = d.n || "Deuda";
    let sub = "";
    if (d.tipo === "meses" && N(d.plazo)) sub = "Pago " + Math.min(N(d.plazo), Math.floor(hechos(d)) + 1 + k) + " de " + N(d.plazo);
    ev.push({id: d.id, n: nm, m: k === 0 ? (pay1[d.id] || N(d.p)) : N(d.p), min: N(d.p), dia: d.dia, auto: d.auto, kind: "deuda", corte: d.tipo === "tarjeta" ? d.corte : "", sub});
    if (d.tipo === "tarjeta" && d.corte) ev.push({id: d.id + "-c", n: "Corte de " + nm, m: 0, dia: d.corte, kind: "corte"});
  }
  for (const e of ev) {
    e.day = e.dia ? Math.min(e.dia, dim) : null;
    e.wd = e.day ? DSEM[new Date(y, mo, e.day).getDay()] : "";
    e.left = e.day && k === 0 ? e.day - today : null;
    if (k > 0) e.st = e.kind === "corte" ? "corte" : isIn(e) ? "entra" : e.auto ? "auto" : "futuro";
    else if (e.kind === "corte") e.st = "corte";
    else if (isIn(e)) e.st = e.day && e.day < today ? "recibido" : "entra";
    else if (paid.has(e.id)) e.st = "pagado";
    else if (e.auto) e.st = e.day && e.day <= today ? "autopagado" : "auto";
    else if (!e.day) e.st = "sinfecha";
    else if (e.left < 0) e.st = "vencido";
    else if (e.left === 0) e.st = "hoy";
    else if (e.left <= 3) e.st = "pronto";
    else e.st = "pendiente";
  }
  ev.sort((a, b) => (a.day ?? 99) - (b.day ?? 99) || isIn(b) - isIn(a) || (a.kind === "corte") - (b.kind === "corte"));
  return {ev, mk, today, mo, y, dim, k};
}
function chip(e) {
  switch (e.st) {
    case "pagado": return "Pagado";
    case "autopagado": return "Se pagó solo";
    case "auto": return "Se paga solo";
    case "sinfecha": return "Sin fecha";
    case "vencido": return "Vencido";
    case "hoy": return "Hoy";
    case "entra": return e.kind === "extra" ? "Extra" : "Te pagan";
    case "recibido": return "Recibido";
    case "futuro": return "";
    case "corte": return e.left == null ? "Corte" : e.left < 0 ? "Ya cortó" : e.left === 0 ? "Corta hoy" : "Corte";
    default: return e.left === 1 ? "Mañana" : "En " + e.left + " días";
  }
}
const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>';
function evRow(e, withBtn) {
  let sub;
  if (isIn(e)) sub = "Entra " + money(e.m);
  else if (e.kind === "deuda") sub = "Paga " + money(e.m) + (e.min && Math.round(e.m) > Math.round(e.min) ? " (mínimo " + money(e.min) + ")" : "") + (e.sub ? " · " + e.sub : "") + (e.corte ? " · corte día " + e.corte : "");
  else if (e.kind === "corte") sub = "Lo que compres después pasa a tu siguiente pago";
  else sub = money(e.m);
  const canTick = withBtn && !isIn(e) && e.kind !== "corte" && !e.auto;
  const c = chip(e);
  return `<div class="ev st-${e.st}"><div class="date"><b>${e.day ?? "—"}</b><span>${esc(e.wd)}</span></div><div class="info">${esc(e.n)}<small class="${isIn(e) ? "amt-in" : ""}">${esc(sub)}</small></div><div class="act">${c ? `<span class="chip">${esc(c)}</span>` : ""}${canTick ? `<button class="check" data-paid="${esc(e.id)}" aria-pressed="${e.st === "pagado"}" aria-label="Marcar ${esc(e.n)} como pagado">${CHECK}</button>` : ""}</div></div>`;
}
function flujo(E) {
  // Lo que no tiene fecha (gasolina, salidas...) se cuenta al principio, para no quedarse corto.
  const items = E.ev.filter(e => e.kind !== "corte" && !["pagado", "autopagado", "recibido"].includes(e.st) && (e.day ? e.day >= E.today : !isIn(e)))
    .sort((a, b) => (a.day || 0) - (b.day || 0) || isIn(b) - isIn(a));
  let bal = N(S.saldoHoy), low = null; const lines = [];
  for (const e of items) { bal += isIn(e) ? e.m : -e.m; lines.push({e, bal}); if (bal < -0.5 && !low) low = {e, bal}; }
  return {lines, low, end: bal, start: N(S.saldoHoy)};
}
const cuando = e => e.day ? "el día " + e.day : "antes de que te paguen";
function nextPayday(day) {
  const ds = S.cobro.dias.filter(Boolean).map(Number).sort((a, b) => a - b);
  return ds.find(x => x > day) || ds[0] || null;
}

/* =================== listas editables =================== */
function rowsG() {
  $("gastos").innerHTML = S.gastos.map((x, i) => `<div class="item"><div class="row"><input id="gn${i}" data-g="${i}" data-k="n" maxlength="60" value="${esc(x.n)}" placeholder="Ej. renta" aria-label="Gasto"><input data-g="${i}" data-k="m" type="number" inputmode="decimal" min="0" value="${N(x.m) || ""}" placeholder="0" aria-label="Monto al mes"><button class="x" data-dg="${i}" aria-label="Quitar gasto">×</button></div><div class="row2"><label class="inl">Día de pago <input class="day" data-g="${i}" data-k="dia" type="number" inputmode="numeric" min="1" max="31" value="${x.dia}" placeholder="—"></label><label class="sw"><input type="checkbox" data-g="${i}" data-k="auto"${x.auto ? " checked" : ""}><span></span>Se paga solo</label></div></div>`).join("") || `<p class="cap">Sin gastos todavía.</p>`;
}
function roText(d) {
  if (!N(d.plazo) || !N(d.p)) return "Pon la mensualidad y cuántos meses son en total.";
  const h = hechos(d), falta = Math.max(0, Math.ceil(N(d.plazo) - h));
  if (!falta) return "¡Ya la terminaste de pagar!";
  return "Vas en el pago " + Math.min(N(d.plazo), Math.floor(h) + 1) + " de " + N(d.plazo) + ". Te faltan " + falta + " (" + money(saldoDe(d)) + "). Terminas en " + when(falta - 1) + ".";
}
function rowsD() {
  $("deudas").innerHTML = S.deudas.map((d, i) => {
    const fld = (k, lab, val, kind) => `<div><label for="d${k}${i}">${lab}</label><input id="d${k}${i}" data-d="${i}" data-k="${k}" type="number" inputmode="${kind === "money" ? "decimal" : "numeric"}" min="${kind === "day" ? 1 : 0}"${kind === "day" ? ' max="31"' : ""} value="${val}" placeholder="${kind === "day" ? "—" : "0"}"></div>`;
    const sel = `<div><label for="dtp${i}">Tipo</label><select id="dtp${i}" data-d="${i}" data-k="tipo">${[["tarjeta", "Tarjeta"], ["meses", "A meses"], ["prestamo", "Préstamo"], ["otro", "Otra"]].map(([v, l]) => `<option value="${v}"${d.tipo === v ? " selected" : ""}>${l}</option>`).join("")}</select></div>`;
    let body;
    if (d.tipo === "meses") body = `<div class="g3">${sel}${fld("p", "Mensualidad", N(d.p) || "", "money")}${fld("dia", "Día de pago", d.dia, "day")}</div><div class="g2">${fld("plazo", "Meses en total", N(d.plazo) || "", "int")}${fld("pagados", "Ya pagué (meses)", d.pagados === "" ? "" : Math.floor(+d.pagados), "int")}</div><p class="ro" id="dro${i}">${esc(roText(d))}</p>`;
    else if (d.tipo === "tarjeta") body = `<div class="g3">${sel}${fld("s", "Debo", N(d.s) || "", "money")}${fld("t", "Interés anual %", N(d.t) || "", "money")}</div><div class="g3">${fld("p", "Pago mínimo", N(d.p) || "", "money")}${fld("corte", "Día de corte", d.corte, "day")}${fld("dia", "Día de pago", d.dia, "day")}</div>`;
    else body = `<div class="g3">${sel}${fld("s", "Debo", N(d.s) || "", "money")}${fld("t", "Interés anual %", N(d.t) || "", "money")}</div><div class="g2">${fld("p", "Pago al mes", N(d.p) || "", "money")}${fld("dia", "Día de pago", d.dia, "day")}</div>`;
    return `<div class="debt"><div class="top"><input id="dn${i}" data-d="${i}" data-k="n" maxlength="60" value="${esc(d.n)}" placeholder="Ej. tarjeta de crédito" aria-label="Nombre de la deuda"><button class="x" data-dd="${i}" aria-label="Quitar deuda">×</button></div>${body}<label class="sw"><input type="checkbox" data-d="${i}" data-k="auto"${d.auto ? " checked" : ""}><span></span>Se paga solo (domiciliado)</label></div>`;
  }).join("") || `<p class="cap">Sin deudas. ¡Bien!</p>`;
}
function fillCobro() {
  document.querySelectorAll("[data-cobro]").forEach(b => b.setAttribute("aria-pressed", b.dataset.cobro === S.cobro.tipo));
  const q = S.cobro.tipo === "quincenal";
  $("cobro1W").hidden = !q; $("cobro0L").textContent = q ? "Primer día" : "Día que te pagan";
  $("cobro0").value = S.cobro.dias[0] || ""; $("cobro1").value = S.cobro.dias[1] || "";
}
function fill() {
  $("ingreso").value = N(S.ingreso) || ""; $("moneda").value = S.moneda; $("saldoHoy").value = N(S.saldoHoy) || "";
  $("mN").value = S.meta.n; $("mO").value = N(S.meta.o) || ""; $("mY").value = N(S.meta.y) || ""; $("pct").value = S.pct;
  fillCobro(); rowsG(); rowsD(); $("demo").hidden = !demo;
}

/* =================== pintar =================== */
let C = null, calK = 0, selDay = new Date().getDate();
function render() {
  C = calc();
  const E0 = events(0), F0 = flujo(E0);
  const {plan, base, libre} = C, total = plan.serie[0];
  $("eye").setAttribute("aria-pressed", pref.hide); $("eye").setAttribute("aria-label", pref.hide ? "Mostrar montos" : "Ocultar montos");
  $("sI").textContent = money(N(S.ingreso)); $("sG").textContent = money(C.g); $("sM").textContent = money(C.mins);
  $("sL").textContent = money(libre); $("sL").className = libre < 0 ? "warn" : "";
  document.querySelectorAll(".seg [data-e]").forEach(b => b.setAttribute("aria-pressed", b.dataset.e === S.estrategia));
  $("eNote").textContent = S.estrategia === "bola" ? "Bola de nieve: primero la de saldo más pequeño. Terminas deudas rápido y eso motiva." : "Avalancha: primero la de interés más alto. Es la que menos dinero te cuesta.";
  $("pD").textContent = S.pct + "% a deudas · " + money(C.extra); $("pS").textContent = (100 - S.pct) + "% para mí · " + money(C.ahorro);
  $("kFree").textContent = money(libre); $("kInt").textContent = plan.meses === null ? "—" : money(plan.interes);
  $("kSave").textContent = plan.meses !== null && base.meses !== null ? money(Math.max(0, base.interes - plan.interes)) : plan.meses !== null && total ? "mucho" : "—";
  if (!total) { $("hLab").textContent = "Deudas"; $("hDate").textContent = "¡Sin deudas!"; $("hSub").textContent = "Todo tu dinero libre puede ir a tus metas."; }
  else if (libre < 0 && !plan.meses) { $("hLab").textContent = "Atención"; $("hDate").textContent = "Faltan " + money(-libre); $("hSub").textContent = "Tus gastos y pagos son más que tu ingreso. Mira «Ahorrar» para ver qué hacer."; }
  else if (plan.meses === null) { $("hLab").textContent = "Libre de deudas en"; $("hDate").textContent = "+50 años"; $("hSub").textContent = "Tus pagos apenas cubren los intereses. Manda más a deudas o mira «Ahorrar»."; }
  else {
    $("hLab").textContent = "Libre de deudas en"; $("hDate").textContent = when(plan.meses - 1);
    let sub = "En " + dur(plan.meses) + (base.meses ? ", en vez de " + dur(base.meses) + " pagando solo el mínimo." : ".");
    if (F0.end < -0.5) sub = "Ojo: este mes te faltan " + money(-F0.end) + (N(S.saldoHoy) ? " contando lo que tienes hoy." : ". Pon en «Dinero» cuánto tienes hoy.");
    else if (F0.low) sub = "Este mes te alcanza, pero " + cuando(F0.low.e) + " te faltarían " + money(-F0.low.bal) + ". Mira el Calendario.";
    else if (libre < 0) sub = "Este mes te alcanza con lo que tienes. Ojo: tus pagos fijos son más que tu sueldo; mira «Ahorrar».";
    $("hSub").textContent = sub;
  }
  $("cTitle").textContent = total ? "Deuda total hoy: " + money(total) : "Deuda total";
  const fijas = plan.ds.filter(d => d.fixed);
  $("plan").innerHTML = plan.order.map((d, k) => { const x = S.deudas.find(z => z.id === d.id); return `<div class="step"><span class="num">${k + 1}</span><div>${esc(x.n || "Deuda")}<small>${esc(money(saldoDe(x)))}${N(x.t) ? " · " + N(x.t) + "% anual" : ""}</small></div><div class="w">${d.done ? esc(when(d.done - 1)) : "—"}<small>queda pagada</small></div></div>`; }).join("")
    + fijas.map(d => { const x = S.deudas.find(z => z.id === d.id); return `<div class="step"><span class="num">=</span><div>${esc(x.n || "Deuda")}<small>Cuota fija de ${esc(money(N(x.p)))} · no se adelanta</small></div><div class="w">${d.done ? esc(when(d.done - 1)) : "—"}<small>queda pagada</small></div></div>`; }).join("")
    || `<p class="cap mt0">Agrega tus deudas en la pestaña «Deudas».</p>`;
  S.deudas.forEach((d, i) => { const el = $("dro" + i); if (el) el.textContent = roText(d); });

  // meta
  const o = N(S.meta.o), y = N(S.meta.y), falta = Math.max(0, o - y), pc = (o ? Math.min(100, y / o * 100) : 0) + "%";
  $("mBar").style.width = pc; $("mBar2").style.width = pc;
  let t;
  if (!o) t = "Escribe cuánto necesitas para tu meta.";
  else if (!falta) t = "¡Meta cumplida!";
  else if (C.ahorro > 0) { const m = Math.ceil(falta / C.ahorro); t = "Te faltan " + money(falta) + ". Con " + money(C.ahorro) + " al mes la logras en " + dur(m) + " (" + when(m - 1) + ")."; }
  else t = "Te faltan " + money(falta) + ". Mueve la barra para apartar algo cada mes.";
  if (plan.meses && total && libre >= 0) t += " Cuando termines tus deudas tendrás " + money(libre + C.mins) + " al mes para ti.";
  $("mNote").textContent = t;
  $("mResumen").innerHTML = `<b>${esc(S.meta.n || "Mi meta")}</b><p class="note">${esc(t)}</p>`;

  // próximos pagos
  const cost0 = E0.ev.filter(e => !isIn(e) && e.kind !== "corte");
  const rank = {vencido: 0, hoy: 1, pronto: 2, pendiente: 3};
  const up = cost0.filter(e => e.st in rank).sort((a, b) => rank[a.st] - rank[b.st] || a.day - b.day).slice(0, 3);
  const autos = cost0.filter(e => e.st === "auto").length;
  $("next").innerHTML = (up.map(e => evRow(e, true)).join("") || `<p class="cap mt0">No tienes pagos pendientes con fecha este mes.</p>`)
    + (autos ? `<p class="cap">${autos} ${autos > 1 ? "pagos se pagan solos" : "pago se paga solo"} este mes. No te preocupes por ${autos > 1 ? "ellos" : "él"}.</p>` : "")
    + (F0.low ? `<p class="alert">Ojo: ${esc(cuando(F0.low.e))} te faltarían ${esc(money(-F0.low.bal))} para pagar ${esc(F0.low.e.n)}.</p>` : "")
    + `<button class="link" data-tab="calendario">Ver calendario</button>`;

  renderCal(); renderHist(); renderAhorrar(); draw();
}

function renderCal() {
  const E = events(calK);
  $("calMes").textContent = MESL[E.mo] + " " + E.y; $("calPrev").disabled = calK <= 0; $("calNext").disabled = calK >= 24;
  if (selDay > E.dim) selDay = E.dim;
  const off = (new Date(E.y, E.mo, 1).getDay() + 6) % 7;
  let h = '<div class="cal-h">' + ["L", "M", "M", "J", "V", "S", "D"].map(x => `<span>${x}</span>`).join("") + '</div><div class="cal">';
  for (let i = 0; i < off; i++) h += "<span></span>";
  for (let day = 1; day <= E.dim; day++) {
    const evs = E.ev.filter(e => e.day === day);
    const dots = [...new Set(evs.map(e => isIn(e) ? "in" : e.kind === "corte" ? "cut" : ["pagado", "autopagado"].includes(e.st) ? "ok" : e.st === "vencido" ? "late" : "out"))].slice(0, 4);
    const cls = (calK === 0 && day === E.today ? " today" : "") + (day === selDay ? " sel" : "") + (calK === 0 && day < E.today ? " past" : "");
    h += `<button class="${cls.trim()}" data-day="${day}" aria-label="${day}${evs.length ? ": " + esc(evs.map(e => e.n).join(", ")) : ""}"><b>${day}</b><i>${dots.map(d => `<u class="dot-${d}"></u>`).join("")}</i></button>`;
  }
  $("calGrid").innerHTML = h + "</div>";
  const dayEv = E.ev.filter(e => e.day === selDay);
  $("calDay").innerHTML = `<h3 class="mt0">${selDay} de ${MESL[E.mo].toLowerCase()}</h3>` + (dayEv.map(e => evRow(e, calK === 0)).join("") || `<p class="cap mt0">Nada este día.</p>`);

  const cost = E.ev.filter(e => !isIn(e) && e.kind !== "corte"), tot = sum(cost, e => e.m);
  const done = sum(cost.filter(e => e.st === "pagado" || e.st === "autopagado"), e => e.m);
  $("pMes").textContent = MESL[E.mo] + " " + E.y;
  $("pSum").textContent = calK === 0 ? "Pagado " + money(done) + " de " + money(tot) : "Total " + money(tot);
  $("pBar").style.width = (tot && calK === 0 ? Math.min(100, done / tot * 100) : 0) + "%";
  $("payList").innerHTML = E.ev.filter(e => !isIn(e)).map(e => evRow(e, calK === 0)).join("") || `<p class="cap mt0">Agrega tus gastos y deudas para ver tus pagos.</p>`;

  const entra = sum(E.ev.filter(isIn), e => e.m);
  if (calK === 0) {
    const F = flujo(E);
    $("flowTitle").textContent = "¿Te alcanza este mes?";
    let fh = `<p class="cap mt0">Empiezas con ${esc(money(F.start))} hoy${N(S.saldoHoy) ? "" : " (pon cuánto tienes en «Dinero»)"}.</p>`;
    if (F.lines.length) fh += `<div class="flow"><span class="hd">Día</span><span class="hd">Qué</span><span class="hd">Monto</span><span class="hd">Te queda</span>` + F.lines.map(({e, bal}) => `<span class="d">${e.day || "—"}</span><span>${esc(e.n)}</span><span class="${isIn(e) ? "p" : "m"}">${isIn(e) ? "+" : "−"}${esc(money(e.m))}</span><span class="b${bal < 0 ? " neg" : ""}">${esc(money(bal))}</span>`).join("") + `</div>`;
    else fh += `<p class="cap">No quedan movimientos con fecha este mes.</p>`;
    if (!S.cobro.dias.filter(Boolean).length) fh += `<p class="alert">Pon en «Dinero» qué días te pagan para saber si te alcanza.</p>`;
    else if (F.low) { const np = nextPayday(F.low.e.day); fh += `<p class="alert">${esc(cuando(F.low.e)).replace(/^./, c => c.toUpperCase())} te faltarían ${esc(money(-F.low.bal))} para pagar ${esc(F.low.e.n)}. ${np ? "Aparta ese dinero desde tu cobro anterior o pide mover la fecha de pago al día " + np + " o después." : ""}</p>`; }
    else if (F.lines.length) fh += `<p class="good">Te alcanza: terminas el mes con ${esc(money(F.end))}.</p>`;
    $("flow").innerHTML = fh;
  } else {
    $("flowTitle").textContent = "Resumen de " + MESL[E.mo].toLowerCase();
    const q = entra - tot;
    $("flow").innerHTML = `<div class="sum"><span>Te entra</span><b>${esc(money(entra))}</b></div><div class="sum"><span>Pagas</span><b>${esc(money(tot))}</b></div><div class="sum"><span><b>Te queda</b></span><b class="${q < 0 ? "warn" : ""}">${esc(money(q))}</b></div>` + (E.ev.some(e => e.sub) ? `<p class="cap">Las compras a meses dejan de aparecer cuando terminas de pagarlas.</p>` : "");
  }
}

function renderHist() {
  $("hist").innerHTML = S.extras.slice(0, 6).map(x => `<div><span>${esc(x.n || "Dinero extra")}<small>${esc(x.f.split("-").reverse().join("/"))} · ${x.aD ? esc(money(x.aD)) + " a deudas" : ""}${x.aD && x.aM ? " · " : ""}${x.aM ? esc(money(x.aM)) + " para ti" : ""}</small></span><b>+${esc(money(x.m))}</b></div>`).join("");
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
  fig.innerHTML = `<svg>${g}${xs}<path d="${area}" fill="var(--acc)" opacity=".18"/><path d="${path(b)}" fill="none" stroke="var(--mut)" stroke-width="2" stroke-dasharray="5 5"/><path d="${path(a)}" fill="none" stroke="var(--acc)" stroke-width="3"/>${C.plan.meses ? `<circle cx="${lx}" cy="${y(0)}" r="6" fill="var(--acc)"/><text class="ink" x="${lx}" y="${y(0) - 12}" text-anchor="${anchor}">${esc(when(C.plan.meses - 1))}</text>` : ""}</svg>`;
}
const ro = new ResizeObserver(draw); ro.observe(fig);

/* =================== ahorrar: gastar menos y deudas flexibles =================== */
const cutState = {};
const IDEAS = [
  [/comida|super|despensa|mercado|aliment|restaur|antojo|cafe/, "Comida", "Haz menú y lista para la semana, compra marcas propias y lleva comida al trabajo. Comer fuera y pedir a domicilio suele ser el gasto que más se escapa."],
  [/gasolina|transporte|uber|didi|taxi|pasaje|carro|auto|camion|metro/, "Transporte", "Junta mandados en un solo viaje, usa transporte público algunos días o comparte el auto."],
  [/celular|telefono|internet|cable|\btv\b/, "Celular e internet", "Llama y pide un plan más barato o una promoción; muchas veces lo bajan solo por pedirlo. Compara con prepago."],
  [/netflix|spotify|disney|hbo|\bmax\b|prime|youtube|suscrip|gym|gimnasio|apple|icloud|xbox|playstation|streaming/, "Suscripciones", "Cancela las que no usaste el último mes y quédate con una a la vez; puedes rotarlas."],
  [/luz|agua|\bgas\b|electric/, "Servicios", "Desconecta lo que no uses, usa focos LED y revisa fugas de agua. Pequeños cambios bajan el recibo."],
  [/renta|alquiler|hipoteca/, "Vivienda", "Es de tus gastos más grandes: al renovar, intenta negociar o considera compartir gastos."]
];
function simWith(deudas, extra) { return sim(extra ?? C.extra, true, deudas); }
function renderAhorrar() {
  const ing = N(S.ingreso), g = C.g, mins = C.mins, lib = Math.max(0, C.libre);
  const pct = v => ing ? Math.round(v / ing * 100) : 0;
  if (ing) {
    $("stack").innerHTML = `<i class="s-g"></i><i class="s-d"></i><i class="s-l"></i>`;
    const tot = Math.max(ing, g + mins), parts = $("stack").children;
    parts[0].style.width = (g / tot * 100) + "%"; parts[1].style.width = (mins / tot * 100) + "%"; parts[2].style.width = (lib / tot * 100) + "%";
    $("stackLeg").innerHTML = `<span><u class="s-g"></u>Gastos fijos ${pct(g)}%</span><span><u class="s-d"></u>Deudas ${pct(mins)}%</span><span><u class="s-l"></u>Libre ${pct(lib)}%</span>`;
    const r = pct(mins);
    $("stackNote").textContent = C.libre < 0 ? "Gastas más de lo que ganas: hay que recortar o negociar tus deudas. Abajo tienes ideas." : r > 36 ? "Tus deudas se llevan " + r + "% de tu ingreso: es muy alto. Lo sano es menos de 36%." : r > 20 ? "Tus deudas se llevan " + r + "% de tu ingreso: manejable, pero conviene bajarlo." : "Tus deudas se llevan " + r + "% de tu ingreso: es manejable.";
  } else { $("stack").innerHTML = ""; $("stackLeg").innerHTML = ""; $("stackNote").textContent = "Pon tu ingreso en «Dinero» para ver a dónde se va."; }

  // ¿y si gastas menos?
  const top = S.gastos.filter(x => N(x.m) > 0).sort((a, b) => N(b.m) - N(a.m)).slice(0, 5);
  $("cuts").innerHTML = top.map(x => `<div class="cut"><div>${esc(x.n || "Gasto")}<small>${esc(money(N(x.m)))} al mes${ing ? " · " + pct(N(x.m)) + "% de tu ingreso" : ""}</small></div><b>${cutState[x.id] ? "−" + esc(money(N(x.m) * cutState[x.id] / 100)) : ""}</b><div class="seg" role="group" aria-label="Recorte de ${esc(x.n)}">${[0, 10, 20, 30].map(p => `<button data-cut="${esc(x.id)}" data-p="${p}" aria-pressed="${(cutState[x.id] || 0) === p}">${p ? "−" + p + "%" : "Igual"}</button>`).join("")}</div></div>`).join("") || `<p class="cap">Agrega tus gastos en «Dinero».</p>`;
  const ahorro = sum(top, x => N(x.m) * (cutState[x.id] || 0) / 100);
  if (ahorro > 0) {
    let txt = "Liberas " + money(ahorro) + " al mes.";
    if (C.plan.serie[0] && C.plan.meses) {
      const alt = sim(C.extra + ahorro, true, null, ahorro);
      if (alt.meses) { const ahI = C.plan.interes - alt.interes; txt += " Si lo mandas a deudas, terminas en " + when(alt.meses - 1) + (C.plan.meses - alt.meses > 0 ? " (" + dur(C.plan.meses - alt.meses) + " antes)" : "") + (ahI > 0.5 ? " y te ahorras " + money(ahI) + " de intereses" : "") + "."; }
    } else txt += " En un año son " + money(ahorro * 12) + " para ti.";
    $("cutRes").textContent = txt; $("cutRes").hidden = false; $("cutApply").hidden = false;
  } else { $("cutRes").hidden = true; $("cutApply").hidden = true; }

  // deudas flexibles
  const L = [], debts = S.deudas.filter(d => saldoDe(d) > 0);
  if (!debts.length) L.push(["No tienes deudas registradas", "Si tienes alguna, agrégala en «Deudas» o escríbela."]);
  else {
    if (C.libre < 0) L.push(["Habla con tus acreedores antes de atrasarte", "Tus pagos son más que tu ingreso por " + money(-C.libre) + " al mes. Llama y pide reestructurar: más plazo y un pago mensual menor. Negociar antes de caer en mora cuida tu historial."]);
    const conT = debts.filter(d => N(d.t) > 0).sort((a, b) => N(b.t) - N(a.t));
    if (conT.length && C.plan.meses) {
      const d = conT[0], nt = Math.round(N(d.t) * 0.7);
      const alt = simWith(S.deudas.map(z => z.id === d.id ? {...z, t: nt} : z));
      const ah = Math.max(0, C.plan.interes - alt.interes);
      L.push(["Pide bajar la tasa de " + (d.n || "tu deuda más cara"), "Hoy pagas " + N(d.t) + "% al año. Si la bajan a " + nt + "% te ahorras unos " + money(ah) + " de intereses. Pregunta por traspaso de saldo, promociones o una tasa preferencial por buen pago.", ah]);
    }
    const caras = conT.filter(d => N(d.t) >= 30 && d.tipo !== "meses");
    if (caras.length >= 2 && C.plan.meses) {
      const ids = new Set(caras.map(d => d.id));
      const junta = {id: "cons", n: "Consolidado", tipo: "prestamo", s: sum(caras, saldoDe), t: 20, p: sum(caras, d => N(d.p))};
      const alt = simWith(S.deudas.filter(z => !ids.has(z.id)).concat([junta]));
      const ah = Math.max(0, C.plan.interes - alt.interes);
      if (ah > 0) L.push(["Junta tus deudas caras en una más barata", caras.map(d => d.n).join(" y ") + " cobran más de 30%. Un préstamo de nómina o personal cerca de 20% para liquidarlas te ahorraría unos " + money(ah) + ". Compara el costo total (CAT) y no uses las tarjetas mientras pagas.", ah]);
    }
    const F = flujo(events(0));
    if (F.low && !isIn(F.low.e) && F.low.e.day) { const np = nextPayday(F.low.e.day); L.push(["Cambia la fecha de pago de " + F.low.e.n, "Ese pago cae el día " + F.low.e.day + ", cuando todavía no te alcanza." + (np ? " Pide moverla al día " + np + " o después, que es cuando te pagan; muchos bancos lo permiten." : "")]); }
    if (C.base.meses === null || (C.plan.meses && C.base.meses > C.plan.meses)) L.push(["No pagues solo el mínimo", C.base.meses === null ? "Pagando solo mínimos no terminarías nunca. Todo lo extra, a tu deuda prioritaria." : "Solo con mínimos tardarías " + dur(C.base.meses) + "; con tu plan, " + dur(C.plan.meses) + "."]);
    if (debts.some(d => d.tipo === "tarjeta")) L.push(["Usa tus tarjetas a tu favor", "Si compras justo después de la fecha de corte tienes más días para pagar. Paga antes de la fecha límite para evitar recargos, y no saques efectivo con la tarjeta: cobra comisión e intereses desde el primer día."]);
    const ms = debts.filter(d => d.tipo === "meses");
    if (ms.length) L.push(["No abras más compras a meses por ahora", "Hoy pagas " + money(sum(ms, d => N(d.p))) + " al mes en mensualidades. Cuando terminen, ese dinero se libera para tus otras deudas."]);
    if (C.plan.order.length > 1) { const first = S.deudas.find(z => z.id === C.plan.order[0].id); L.push(["Ataca una deuda a la vez", "Tu prioridad es " + (first && first.n || "la primera de la lista") + ": mándale todo lo extra y a las demás solo el mínimo."]); }
  }
  $("flex").innerHTML = L.map(([a, b, ah]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join("");

  // ideas para gastar menos
  const seen = new Set(), I = [];
  for (const x of S.gastos) { const k = keyOf(x.n); for (const [re, cat, tip] of IDEAS) if (re.test(k) && !seen.has(cat)) { seen.add(cat); I.push([cat + (N(x.m) ? " (" + money(N(x.m)) + ")" : ""), tip]); } }
  I.push(["Gastos hormiga", "Anota una semana todo lo pequeño que compras (café, antojos, apps). Suele sumar más de lo que crees."]);
  I.push(["Espera 48 horas", "Antes de una compra que no tenías planeada, espera dos días. Muchas veces ya no la quieres."]);
  I.push(["Regla 50/30/20", "Una guía sencilla: 50% para necesidades, 30% para gustos y 20% para deudas y ahorro."]);
  $("ideas").innerHTML = I.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join("");

  // IA
  $("advFree").hidden = !!S.iaKey;
  $("askAI").textContent = S.iaKey ? "Pedir consejos personalizados" : "O activa la IA automática (de pago)";
  $("askAI").className = S.iaKey ? "primary full" : "link full mt";
}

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

function fails() { try { return JSON.parse(ls.get(FAILS) || "{}"); } catch (e) { return {}; } }
let lockTimer = null;
function lockWait() {
  const f = fails(), wait = Math.ceil(((f.until || 0) - Date.now()) / 1000);
  clearTimeout(lockTimer);
  if (wait > 0) { $("lockBtn").disabled = true; $("lockMsg").textContent = "Demasiados intentos. Espera " + wait + " s."; lockTimer = setTimeout(lockWait, 1000); return true; }
  $("lockBtn").disabled = false; return false;
}
function showLock() {
  $("lock").hidden = false; $("app").hidden = true; closeSheets();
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

let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { hiddenAt = Date.now(); document.body.classList.add("cover"); if (ckey && +pref.lockAfter === 0) lockNow(); }
  else { document.body.classList.remove("cover"); if (ckey && Date.now() - hiddenAt >= (+pref.lockAfter || 0) * 1000) lockNow(); }
});
async function lockNow() { clearTimeout(saveT); await save(); location.reload(); }

function secUI() {
  $("secOff").hidden = !!ckey; $("secOn").hidden = !ckey; $("pinChange").hidden = true; $("lockAfter").value = String(+pref.lockAfter || 0);
  $("iaKey").value = ""; $("iaKey").placeholder = S.iaKey ? "Clave guardada (" + S.iaKey.slice(0, 7) + "…" + S.iaKey.slice(-4) + ")" : "sk-ant-...";
  $("iaRemove").hidden = !S.iaKey;
}
function msgIn(id, s, bad) { $(id).hidden = false; $(id).textContent = s; $(id).className = "note" + (bad ? " warn" : ""); }
async function setPin(pin) { csalt = crypto.getRandomValues(new Uint8Array(16)); ckey = await derive(pin, csalt); demo = false; $("demo").hidden = true; await save(); }
$("pinSet").addEventListener("click", async () => {
  const a = $("pinNew").value, b = $("pinNew2").value;
  if (!validPin(a)) return msgIn("secMsg", "El PIN debe tener de 4 a 8 números.", true);
  if (a !== b) return msgIn("secMsg", "Los dos PIN no son iguales.", true);
  $("pinSet").disabled = true;
  try { await setPin(a); $("pinNew").value = $("pinNew2").value = ""; secUI(); msgIn("secMsg", "Listo. Tu información ahora está cifrada con tu PIN. No lo olvides: sin él no se puede abrir."); }
  catch (e) { msgIn("secMsg", "No se pudo activar el PIN en este navegador.", true); }
  $("pinSet").disabled = false;
});
$("pinChangeB").addEventListener("click", () => { $("pinChange").hidden = !$("pinChange").hidden; });
async function checkCur() {
  try { await unseal(JSON.parse(ls.get(KEY)), $("pinCur").value); return true; } catch (e) { msgIn("secMsg", "El PIN actual no es correcto.", true); return false; }
}
$("pinSave").addEventListener("click", async () => {
  const a = $("pinA").value, b = $("pinB").value;
  if (!validPin(a)) return msgIn("secMsg", "El PIN nuevo debe tener de 4 a 8 números.", true);
  if (a !== b) return msgIn("secMsg", "Los dos PIN nuevos no son iguales.", true);
  await chain; if (!(await checkCur())) return;
  await setPin(a); ["pinCur", "pinA", "pinB"].forEach(i => $(i).value = ""); secUI(); msgIn("secMsg", "PIN cambiado.");
});
$("pinRemove").addEventListener("click", async () => {
  await chain; if (!(await checkCur())) return;
  ckey = null; csalt = null; await save(); $("pinCur").value = ""; secUI(); msgIn("secMsg", "Quitaste el PIN. Tus datos ya no están cifrados.");
});
$("lockAfter").addEventListener("change", e => { pref.lockAfter = +e.target.value; savePref(); });
$("lockNow").addEventListener("click", lockNow);
$("eye").addEventListener("click", () => { pref.hide = !pref.hide; savePref(); render(); });

/* =================== IA (opcional, con la clave de la persona) =================== */
let aiP = null;
function loadAI() {
  if (window.MFAI) return Promise.resolve(window.MFAI);
  if (!aiP) aiP = new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = "ai.js";
    s.onload = () => window.MFAI ? res(window.MFAI) : rej(new Error("ai"));
    s.onerror = () => { aiP = null; rej(Object.assign(new Error("ai"), {code: "conexion"})); };
    document.head.appendChild(s);
  });
  return aiP;
}
function aiMsg(code, det) {
  return ({
    clave: "Tu clave de IA no es válida. Revísala en Ajustes.",
    permiso: "Tu clave no tiene permiso para usar la IA. Revisa tu cuenta en console.anthropic.com.",
    limite: "La IA está ocupada o llegaste a tu límite. Intenta en un minuto.",
    conexion: "No hay conexión con la IA (¿sin internet?).",
    peticion: "La IA no aceptó la petición" + (det ? ": " + det : "") + ". Si dice algo de saldo o «credit», agrega saldo en console.anthropic.com.",
    servidor: "La IA tuvo un problema. Intenta otra vez.",
    rechazo: "La IA no quiso procesar ese texto. Prueba escribiéndolo de otra forma.",
    cortado: "La respuesta llegó incompleta. Intenta con un texto más corto.",
    formato: "La respuesta llegó incompleta. Intenta otra vez."
  })[code] || "No se pudo usar la IA.";
}
async function withAI(fn) {
  const M = await loadAI();
  try { return await fn(M); }
  catch (e) { const code = M.tipoError(e); throw Object.assign(new Error(code), {code, det: M.detalleError(e)}); }
}
$("iaSave").addEventListener("click", async () => {
  const k = $("iaKey").value.trim();
  if (!k) return msgIn("iaMsg", "Pega tu clave primero.", true);
  if (!/^sk-ant-[\w-]{10,}$/.test(k)) return msgIn("iaMsg", "Esa no parece una clave de Anthropic. Empieza con «sk-ant-».", true);
  $("iaSave").disabled = true; msgIn("iaMsg", "Probando la clave…");
  try {
    await withAI(M => M.probarClave(k));
    S.iaKey = k; demo = false; await save(); secUI(); render();
    msgIn("iaMsg", "Listo, la IA está activa." + (ckey ? "" : " Te recomiendo activar el PIN para que tu clave quede cifrada."));
  } catch (e) { msgIn("iaMsg", aiMsg(e.code, e.det), true); }
  $("iaSave").disabled = false;
});
$("iaRemove").addEventListener("click", async () => { S.iaKey = ""; await save(); secUI(); render(); msgIn("iaMsg", "Quitaste la clave. La app sigue funcionando sin IA."); });

function contextoIA() {
  return {hoy: todayISO(), moneda: S.moneda, actual: {
    ingresoMensual: N(S.ingreso) || null, diasDeCobro: S.cobro.dias.filter(Boolean),
    gastos: S.gastos.filter(g => g.n).map(g => g.n), deudas: S.deudas.filter(d => d.n).map(d => ({nombre: d.n, tipo: d.tipo})), meta: S.meta.n || null
  }};
}
function datosIA() {
  const F = flujo(events(0));
  return {
    moneda: S.moneda, ingresoMensual: N(S.ingreso), diasDeCobro: S.cobro.dias.filter(Boolean),
    gastos: S.gastos.filter(g => N(g.m)).map(g => ({nombre: g.n, monto: N(g.m), diaPago: g.dia || null, seCobraSolo: g.auto})),
    deudas: S.deudas.filter(d => saldoDe(d)).map(d => ({nombre: d.n, tipo: d.tipo, saldo: saldoDe(d), interesAnual: N(d.t), pagoMensual: N(d.p), diaCorte: d.corte || null, diaPago: d.dia || null, mesesFaltantes: d.tipo === "meses" ? Math.ceil(N(d.plazo) - hechos(d)) : null})),
    libreAlMes: Math.round(C.libre), estrategia: S.estrategia, libreDeDeudasEn: C.plan.meses ? when(C.plan.meses - 1) : null,
    soloMinimosTardaria: C.base.meses ? dur(C.base.meses) : "nunca", meta: S.meta.n ? {nombre: S.meta.n, objetivo: N(S.meta.o), yaTiene: N(S.meta.y)} : null,
    pagoQueNoAlcanza: F.low ? {dia: F.low.e.day, concepto: F.low.e.n, faltan: Math.round(-F.low.bal)} : null
  };
}
$("askAI").addEventListener("click", async () => {
  if (!S.iaKey) { openSheet("cfg"); setTimeout(() => $("iaKey").focus(), 80); return; }
  $("askAI").disabled = true; $("aiAdv").innerHTML = `<p class="cap mt0"><span class="spin"></span>Analizando tus números…</p>`;
  try {
    const r = await withAI(M => M.consejos(S.iaKey, datosIA()));
    const li = a => (Array.isArray(a) ? a : []).map(x => `<li><b>${esc(x.titulo)}</b><span>${esc(x.detalle)}</span>${N(x.ahorroMensual) ? ` <em>≈ ${esc(money(N(x.ahorroMensual)))} al mes</em>` : ""}</li>`).join("");
    $("aiAdv").innerHTML = `<span class="aitag">Hecho con IA para ti</span>${r.alerta ? `<p class="alert">${esc(r.alerta)}</p>` : ""}<p class="note mt0">${esc(r.resumen)}</p><h3>Para gastar menos</h3><ul class="tips">${li(r.gastarMenos)}</ul><h3>Para tus deudas</h3><ul class="tips">${li(r.deudasFlexibles)}</ul><p class="cap">Son sugerencias; revisa las condiciones con tu banco antes de decidir.</p>`;
  } catch (e) { $("aiAdv").innerHTML = `<p class="alert">${esc(aiMsg(e.code, e.det))}</p>`; }
  $("askAI").disabled = false;
});

/* =================== respaldo =================== */
const sinClave = () => Object.assign({}, S, {iaKey: ""});
async function backup() {
  await chain;
  const d = new Date(), name = "finanzas-" + todayISO() + ".json";
  const body = ckey ? JSON.stringify(await seal(sinClave(), ckey, csalt)) : JSON.stringify(Object.assign({app: "misfinanzas"}, sinClave()));
  const file = new File([body], name, {type: "application/json"});
  try { if (navigator.canShare && navigator.canShare({files: [file]})) { await navigator.share({files: [file], title: "Respaldo de Mis finanzas"}); msgIn("bMsg", "Listo. Guárdalo en Archivos o en iCloud Drive." + (ckey ? " Va cifrado con tu PIN." : "")); return; } }
  catch (e) { if (e && e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  msgIn("bMsg", "Respaldo descargado: " + name + (ckey ? " (cifrado con tu PIN)." : "."));
}
let pendingBox = null;
function restore(obj) { const k = S.iaKey; S = norm(obj); S.iaKey = k; demo = false; fill(); render(); save(); show("resumen"); }
$("imp").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; $("impPinBox").hidden = true; pendingBox = null;
  if (!f) return;
  if (f.size > 2e6) return msgIn("bMsg", "Ese archivo es demasiado grande para ser un respaldo.", true);
  try {
    const o = JSON.parse(await f.text());
    if (isBox(o)) { pendingBox = o; $("impPinBox").hidden = false; $("impPin").focus(); return; }
    if (o && Array.isArray(o.gastos) && Array.isArray(o.deudas)) { restore(o); msgIn("bMsg", "Datos restaurados."); }
    else msgIn("bMsg", "Ese archivo no es un respaldo de Mis finanzas.", true);
  } catch (er) { msgIn("bMsg", "No se pudo leer el archivo.", true); }
});
$("impPinGo").addEventListener("click", async () => {
  if (!pendingBox) return;
  try {
    const r = await unseal(pendingBox, $("impPin").value);
    if (!ckey) { ckey = r.k; csalt = r.salt; }
    restore(r.obj); secUI(); $("impPin").value = ""; $("impPinBox").hidden = true; pendingBox = null;
    msgIn("bMsg", "Datos restaurados." + (ckey ? " Siguen protegidos con PIN." : ""));
  } catch (e) { msgIn("bMsg", "PIN incorrecto para ese respaldo.", true); }
});

/* =================== dinero extra =================== */
function recomendar() {
  const debts = S.deudas.filter(d => saldoDe(d) > 0);
  if (!debts.length) return {pct: 0, why: "No tienes deudas: todo puede ir a tu meta."};
  const libres = debts.filter(d => d.tipo !== "meses");
  if (!libres.length) return {pct: 0, why: "Tus deudas son cuotas fijas que no se adelantan: guarda este dinero para pagarlas a tiempo o para tu meta."};
  const conT = libres.filter(d => N(d.t) > 0).sort((a, b) => N(b.t) - N(a.t));
  const colchon = N(S.meta.y), fijo = C.g;
  if (C.libre < 0) return {pct: 100, why: "Te recomiendo todo a deudas: este mes no te alcanza y así te quitas pagos de encima."};
  if (fijo && colchon < fijo * 0.5) return {pct: 70, why: "Te recomiendo 70% a deudas y 30% para ti: así juntas un colchón y no vuelves a endeudarte si surge algo."};
  if (conT.length && N(conT[0].t) >= 15) return {pct: 100, why: "Te recomiendo todo a deudas: " + (conT[0].n || "tu deuda más cara") + " cobra " + N(conT[0].t) + "% al año y pagarla es lo que más dinero te ahorra."};
  return {pct: 100, why: "Te recomiendo todo a deudas: así terminas antes y te quitas pagos de encima."};
}
function allocate(amount) {
  const ds = copy(S.deudas), parts = [];
  const order = orderOf(ds.map(d => ({d, b: saldoDe(d), r: N(d.t) / 1200}))).map(x => x.d);
  let left = amount;
  for (const d of order) {
    if (left <= 0.005) break;
    const b = saldoDe(d); if (b <= 0 || d.tipo === "meses") continue;
    const x = Math.min(b, left);
    d.s = Math.round((b - x) * 100) / 100 || "";
    left -= x; parts.push({n: d.n || "Deuda", x, fin: x >= b - 0.005, p: N(d.p)});
  }
  return {deudas: ds, parts, left: Math.max(0, left)};
}
let xPct = 100;
function xCalc() {
  const m = N($("xM").value), aD = Math.round(m * xPct) / 100;
  const A = allocate(aD), realD = aD - A.left, aM = m - realD;
  return {m, aD: realD, aM, A};
}
function xRender() {
  document.querySelectorAll("[data-xp]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.xp === xPct));
  $("xPct").value = xPct;
  const {m, aD, aM, A} = xCalc();
  $("xD").textContent = Math.round(xPct) + "% a deudas · " + money(aD); $("xS").textContent = (100 - Math.round(xPct)) + "% para ti · " + money(aM);
  $("xRec").textContent = recomendar().why;
  if (!m) { $("xImpact").textContent = "Escribe cuánto te cayó."; $("xApply").disabled = true; return; }
  $("xApply").disabled = false;
  let t = "";
  if (aD > 0) {
    t += "Pagas: " + A.parts.map(p => p.n + " " + money(p.x) + (p.fin ? " (¡la liquidas!)" : "")).join(", ") + ". ";
    const freed = sum(A.parts.filter(p => p.fin), p => p.p);
    const alt = sim(C.extra + freed, true, A.deudas);
    if (!alt.serie[0]) t += "¡Quedas sin deudas! ";
    else if (alt.meses && C.plan.meses) { const n = C.plan.meses - alt.meses; const ahI = C.plan.interes - alt.interes; t += "Terminas tus deudas en " + when(alt.meses - 1) + (n > 0 ? " (" + dur(n) + " antes)" : "") + (ahI > 0.5 ? " y te ahorras " + money(ahI) + " de intereses" : "") + ". "; }
  }
  if (aM > 0) t += money(aM) + " van a «" + (S.meta.n || "tu meta") + "»" + (N(S.meta.o) ? ": llevarás " + money(N(S.meta.y) + aM) + " de " + money(N(S.meta.o)) + "." : ".");
  $("xImpact").textContent = t;
}
function openExtra(m, n) {
  $("xM").value = m || ""; $("xN").value = n || ""; xPct = recomendar().pct; xRender(); openSheet("xsheet");
  if (!m) setTimeout(() => $("xM").focus(), 80);
}
$("xM").addEventListener("input", xRender);
$("xPct").addEventListener("input", e => { xPct = +e.target.value; xRender(); });
$("xApply").addEventListener("click", () => {
  const {m, aD, aM, A} = xCalc(); if (!m) return;
  S.deudas = A.deudas; if (aM > 0) S.meta.y = Math.round((N(S.meta.y) + aM) * 100) / 100;
  S.extras.unshift({id: uid(), f: todayISO(), n: $("xN").value.trim().slice(0, 60) || "Dinero extra", m, aD, aM});
  S.extras = S.extras.slice(0, 50);
  closeSheets(); fill(); changed(); toast("Listo. Usaste " + money(m) + (aD ? ": " + money(aD) + " a deudas" : "") + (aM ? (aD ? " y " : ": ") + money(aM) + " para ti" : "") + ".");
});

/* =================== hojas y pestañas =================== */
function openSheet(id) { closeSheets(); $(id).hidden = false; }
function closeSheets() { ["sheet", "xsheet", "cfg", "csheet"].forEach(i => $(i).hidden = true); }
["sheet", "xsheet", "cfg", "csheet"].forEach(i => $(i).addEventListener("click", e => { if (e.target === $(i)) closeSheets(); }));
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheets(); });
const TITLES = {resumen: "Resumen", calendario: "Calendario", dinero: "Dinero", deudas: "Deudas", ahorrar: "Ahorrar"};
function show(t) {
  const tab = TITLES[t] ? t : "resumen";
  for (const k in TITLES) $("t-" + k).hidden = k !== tab;
  document.querySelectorAll("nav button").forEach(b => { if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  $("title").textContent = TITLES[tab]; window.scrollTo(0, 0); ls.set("mf-tab", tab);
  if (tab === "resumen") draw();
}

/* =================== entender texto (sin IA) =================== */
const STOP = new Set("de del la el los las lo un una unos unas mi mis tu tus su sus en al a y e o u con que por para es son se me nos le les como mas menos solo sola solos cada mes meses mensual mensuales mensualmente pago pagos pagamos pagar pagan paga pague gasto gastos gastamos gasta gastar tengo tenemos tiene tienen hay aprox aproximadamente casi pesos peso dolares dolar soles sol quetzales euros euro colones lempiras bolivares cordobas lucas varos total tambien ademas pero luego dia dias semana semanal semanales quincena quincenal quincenas ano anual este esta esa ese eso va van voy debo debemos debe deben interes minimo minima fijo fijos fija fijas cuesta cuestan sale salen vez veces algo dinero plata nada ya otro otra otros otras quiero queremos necesito necesitamos gano ganamos gana ganancia sueldo salario ingreso ingresos cobro recibo saldo deuda deudas adeudo corte corta tasa ahorrar ahorro ahorrado meta juntar guardar guardado llevo hace hago todo todos aparte mensualidad mensualidades compre termine acabe liquide cayo cayeron llego llegaron dieron extra pedi saque tome hice".split(" "));
const NUMS = "\\$?\\s?(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?:\\s?(millones|millon|mil|k)\\b)?";
const DAYN = "(\\d{1,2})(?:ro|ero|er|o|º|°)?\\b(?!\\s*(?:%|mil\\b|k\\b|[.,]\\d|\\d|por\\s*ciento|meses|mensualidades))";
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
  const spans = []; let last = 0;
  const SEP = /(\n+|;|\.(?=\s|$))|(,(?=\s)|\s(?:y|e|pero|tambien|ademas|luego)\s)/g; let mm;
  while ((mm = SEP.exec(low))) { if (mm.index > last) spans.push({a: last, b: mm.index, strong: !!mm[1]}); else if (spans.length && mm[1]) spans[spans.length - 1].strong = true; last = mm.index + mm[0].length; }
  if (last < low.length) spans.push({a: last, b: low.length, strong: true});
  if (spans.length) spans[spans.length - 1].strong = true;

  const blank = (w, re, fn) => w.replace(re, (...m) => { if (fn && fn(m) === false) return m[0]; return " ".repeat(m[0].length); });
  function analyze(a, b) {
    const full = low.slice(a, b), o = {a, b, full, auto: false, corte: "", dia: "", dias: [], t: "", p: "", pm: 0, amts: [], freq: 1, words: [], plazo: "", pagados: ""};
    let w = full;
    w = blank(w, /\b(?:domiciliad[oa]s?|automatic[oa]s?|automaticamente|se (?:me |nos )?(?:descuenta|cobra|paga)n? sol[oa]s?|(?:me|nos) (?:lo |la )?descuentan|se (?:me |nos )?descuentan?|cargo automatico|debito automatico)\b/g, () => { o.auto = true; });
    w = blank(w, /\bhace\s+\d{1,3}\s+(?:meses|anos|dias|semanas)\b/g);
    w = blank(w, /\b(?:llevo|van|voy\s+en(?:\s+el)?|ya\s+pague|ya\s+di)\s+(\d{1,3})\s+(?:pagos?\s+|mensualidades\s+|meses\s+)?de\s+(\d{1,3})\b/g, m => { o.pagados = +m[1]; o.plazo = +m[2]; });
    w = blank(w, /\b(?:a\s+|en\s+|de\s+)?(\d{1,3})\s+(?:meses|mensualidades|pagos\s+mensuales)(\s+sin\s+intereses)?\b/g, m => { const off = m[m.length - 2]; if (/hace\s*$/.test(full.slice(0, off))) return false; o.plazo = +m[1]; if (m[2]) o.t = 0; });
    w = blank(w, /\bmeses\s+sin\s+intereses\b/g, () => { o.t = 0; o.msi = true; });
    w = blank(w, /\b(?:llevo|van|ya\s+pague|ya\s+di)\s+(\d{1,2})\b(?!\s*(?:%|mil\b|k\b|[.,]\d|\d))/g, m => { if (!o.plazo && !/mes|mensualidad/.test(full) && !/^\s*(?:llevo|van|voy(?:\s+en)?)\s+\d{1,2}\s*$/.test(full)) return false; o.pagados = +m[1]; });
    w = blank(w, new RegExp("\\b(?:fecha\\s+de\\s+)?(?:corte|corta|cortan|cierre|cierra)[\\s:]+(?:es\\s+)?(?:el\\s+|los\\s+)?(?:dia\\s+)?" + DAYN + "(?:\\s+de\\s+cada\\s+mes)?", "g"), m => { const d = D(m[1]); if (d) o.corte = d; });
    const setDia = m => { const d = D(m[1]); if (d) { if (!o.dia) o.dia = d; o.dias.push(d); } };
    w = blank(w, new RegExp("\\b(?:(?:se\\s+)?(?:paga|pagan|pago|pagar|pagarla|pagarlo|vence|vencen|cobran|cobra|depositan)|limite(?:\\s+de\\s+pago)?|fecha(?:\\s+limite)?(?:\\s+de\\s+pago)?)[\\s:]+(?:es\\s+)?(?:antes\\s+del?|el|los|cada|al)\\s+(?:dia\\s+)?" + DAYN + "(?:\\s+de\\s+cada\\s+mes)?", "g"), setDia);
    w = blank(w, new RegExp("\\b(?:el\\s+|los\\s+)?(?:dias?\\s+)?" + DAYN.replace("\\b(?!", "\\s+de\\s+cada\\s+mes\\b(?!"), "g"), setDia);
    w = blank(w, new RegExp("\\b(?:cada\\s+|el\\s+|los\\s+)?dias?\\s+" + DAYN, "g"), setDia);
    w = blank(w, new RegExp("\\b(?:el|los)\\s+" + DAYN, "g"), setDia);
    w = blank(w, /(?:\bal\s+|\b(?:interes|tasa)(?:\s+anual)?(?:\s+(?:de|del|es))?\s+)?(\d+(?:[.,]\d+)?)\s*(?:%|por\s*ciento)(?:\s+(?:anual|de\s+interes|interes|mensual))?/g, m => { let v = parseFloat(m[1].replace(",", ".")); if (/mensual/.test(m[0])) v *= 12; o.t = v; });
    w = blank(w, /\b(?:interes|tasa)(?:\s+anual)?[\s:]+(?:de\s+|del\s+|es\s+)?(\d+(?:[.,]\d+)?)\b/g, m => { o.t = parseFloat(m[1].replace(",", ".")); });
    w = blank(w, new RegExp("\\b(?:(?:pago\\s+)?(?:minimo|mensualidad(?:es)?|cuotas?|abonos?|letras?)(?:\\s+mensual(?:es)?)?(?:\\s+es)?[\\s:]+(?:es\\s+)?(?:de\\s+)?|pagos?\\s+(?:mensual(?:es)?\\s+)?de\\s+)(?:como\\s+)?" + NUMS, "g"), m => { o.p = numVal(m[1], m[2]); });
    w = blank(w, new RegExp(NUMS + "\\s+(?:de\\s+)?(minimo|mensualidad|mensuales|mensual|al\\s+mes|por\\s+mes|cada\\s+mes|de\\s+pago\\s+minimo)\\b", "g"), m => { const v = numVal(m[1], m[2]); if (/minimo|mensualidad/.test(m[3])) o.p = v; else o.pm = v; });
    w = blank(w, /\b(?:(?:a|por|cada)\s+(?:la\s+)?semana|semanal(?:es|mente)?)\b/g, () => { o.freq = 4.33; });
    w = blank(w, /\b(?:(?:a|por|cada)\s+(?:la\s+)?quincena|quincenal(?:es|mente)?|cada\s+(?:quince|15)\s+dias)\b/g, () => { o.freq = 2; });
    w = blank(w, /\b(?:(?:al|por)\s+dia\b(?!\s+\d)|diari[oa]s?|diariamente)\b/g, () => { o.freq = 30; });
    w = blank(w, /\b(?:(?:al|por|cada)\s+ano|anual(?:es|mente)?)\b/g, () => { o.freq = 1 / 12; });
    w = blank(w, new RegExp(NUMS, "g"), m => { const v = numVal(m[1], m[2]); if (v > 0) o.amts.push(v); });
    const WR = /[a-z]+/g; let x;
    while ((x = WR.exec(w))) o.words.push({w: x[0], i: a + x.index, l: x[0].length, stop: STOP.has(x[0]) || x[0].length < 2});
    o.content = o.words.filter(z => !z.stop);
    o.hasAmt = o.amts.length > 0 || o.pm > 0 || o.p !== "";
    o.hasAttr = o.auto || o.corte || o.dia || o.t !== "" || o.plazo !== "" || o.pagados !== "";
    const f = full;
    if (o.plazo || (o.pagados !== "" && /mes|mensualidad/.test(f))) o.cat = "deuda";
    else if (/\bya\s+(?:termine(?:\s+de\s+pagar)?|acabe(?:\s+de\s+pagar)?|liquide|no\s+(?:tengo|pago|debo))\b/.test(f)) o.cat = "quitar";
    else if (/\bya\s+(?:lo\s+|la\s+|los\s+|las\s+)?(?:pague|pagamos|pagaste|cubri|abone|deposite)\b/.test(f)) o.cat = "pagado";
    else if (!o.hasAmt && /\b(?:bola de nieve|menor saldo|(?:mas )?(?:chica|pequena|chiquita) primero)\b/.test(f)) { o.cat = "estrategia"; o.e = "bola"; }
    else if (!o.hasAmt && /\b(?:avalancha|mayor interes|interes mas alto|mas interes primero)\b/.test(f)) { o.cat = "estrategia"; o.e = "avalancha"; }
    else if (/\b(?:me\s+(?:cayo|cayeron|llego|llegaron|dieron|regalaron|depositaron)|vendi|gane\s+extra|aguinaldo|bono|prima|utilidades|dinero\s+extra|ingreso\s+extra|un\s+extra|premio|reembolso|devolucion)\b/.test(f) && !/\b(?:prestamo|credito|debo)\b/.test(f)) o.cat = "extra";
    else if (/\b(?:gano|ganamos|gana|ganancia|sueldo|salario|ingresos?|me pagan|nos pagan|cobro|me depositan|nomina|me entra|entran)\b|\brecibo\b(?!\s+de\s+(?:luz|agua|gas|telefono|internet|cable|celular))/.test(f)) o.cat = "ingreso";
    else if (/\b(?:debo|debemos|deuda|deudas|adeudo|tarjetas?|prestamos?|creditos?|financiamiento|hipoteca)\b/.test(f) || o.corte || (o.t !== "" && !/\bpara mi\b/.test(f))) o.cat = "deuda";
    else if (/\b(?:ahorrar|ahorro|ahorrado|meta|juntar|guardar|guardado|para mi|ya tengo|llevo)\b/.test(f)) o.cat = "meta";
    else if (o.hasAmt) o.cat = "gasto";
    else o.cat = null;
    return o;
  }
  let parts = spans.map(s => ({...s}));
  for (let guard = 0; guard < 200; guard++) {
    let ch = false;
    for (let i = 0; i < parts.length; i++) {
      const o = analyze(parts[i].a, parts[i].b);
      if (!o.content.length && !o.hasAmt && !o.hasAttr && !o.cat) { if (i > 0) parts[i - 1].strong = parts[i - 1].strong || parts[i].strong; parts.splice(i, 1); ch = true; break; }
      const attrOnly = !o.content.length && !o.amts.length && !o.pm && (o.hasAttr || o.p !== "") && !/\b(?:debo|debemos|deuda|tarjetas?|prestamos?|creditos?|gano|ganamos|sueldo|ya)\b/.test(o.full);
      const payOnly = i > 0 && !o.content.length && !o.amts.length && (o.pm || o.p !== "") && analyze(parts[i - 1].a, parts[i - 1].b).cat === "deuda";
      if ((attrOnly || payOnly) && i > 0) { parts[i - 1] = {a: parts[i - 1].a, b: parts[i].b, strong: parts[i].strong}; parts.splice(i, 1); ch = true; break; }
      if (!o.cat && o.content.length && !o.hasAmt && !parts[i].strong && i < parts.length - 1) {
        const prev = i > 0 ? analyze(parts[i - 1].a, parts[i - 1].b) : null;
        if (!(prev && (prev.cat === "pagado" || prev.cat === "quitar"))) { parts[i] = {a: parts[i].a, b: parts[i + 1].b, strong: parts[i + 1].strong}; parts.splice(i + 1, 1); ch = true; break; }
      }
    }
    if (!ch) break;
  }
  const nameOf = (o, skip) => {
    const ws = o.words, ok = z => !z.stop && !(skip && skip.test(z.w));
    const ci = ws.map((z, k) => ok(z) ? k : -1).filter(k => k >= 0);
    if (!ci.length) return "";
    const KEEP = /^(de|del|e|y|la|a|al|en|mi|mis)$/, out = [];
    for (let k = ci[0]; k <= ci[ci.length - 1]; k++) { const z = ws[k]; if (ok(z) || KEEP.test(z.w)) out.push(chars.slice(z.i, z.i + z.l).join("")); }
    while (out.length && KEEP.test(keyOf(out[out.length - 1]))) out.pop();
    const s = out.join(" ").slice(0, 60);
    return s ? s[0].toUpperCase() + s.slice(1) : "";
  };
  const ops = [], unk = []; let lastCat = null, lastDebt = null, income = 0, incomeSet = false, dias = [];
  for (const pt of parts) {
    const o = analyze(pt.a, pt.b), raw = chars.slice(pt.a, pt.b).join("").trim();
    let cat = o.cat;
    if (!cat && (lastCat === "pagado" || lastCat === "quitar") && o.content.length && !o.hasAmt) cat = lastCat;
    if (!cat && lastDebt && (o.hasAttr || o.p !== "")) cat = "deuda";
    if (cat === "ingreso") {
      const v = (o.pm || Math.max(0, ...o.amts)) * o.freq;
      if (o.dias.length) dias = dias.concat(o.dias);
      if (v > 0) { income += v; incomeSet = true; } else if (!o.dias.length && raw) unk.push(raw);
    } else if (cat === "extra") {
      const m = o.amts.length ? Math.max(...o.amts) : o.pm || 0;
      if (m) ops.push({type: "extra", n: nameOf(o) || "Dinero extra", m}); else if (raw) unk.push(raw);
    } else if (cat === "gasto") {
      const m = (o.pm || o.amts[0] || (o.p !== "" ? o.p : 0)) * o.freq;
      ops.push({type: "gasto", n: nameOf(o) || "Gasto", m: Math.round(m * 100) / 100, dia: o.dia, auto: o.auto});
    } else if (cat === "deuda") {
      const esMeses = o.plazo !== "" || o.msi;
      const tipo = esMeses ? "meses" : /\btarjetas?\b/.test(o.full) ? "tarjeta" : /\b(?:prestamos?|creditos?|hipoteca|financiamiento)\b/.test(o.full) ? "prestamo" : "";
      let s = o.amts.length ? Math.max(...o.amts) : 0, p = o.p !== "" ? o.p : o.pm || "";
      if (esMeses) {
        const total = /\b(?:total|precio|costo|costa|vale|valio|en total)\b/.test(o.full);
        if (p === "" && s) { p = total && o.plazo ? Math.round(s / o.plazo * 100) / 100 : s; }
        s = "";
      }
      let n = nameOf(o, /^(?:debo|deuda|sin|intereses)$/);
      if (/^tele$/i.test(n)) n = "Televisión";
      const who = !tipo && /\bdebo\b.*?\ba\s+((?:mi|mis|su|sus)\s+[a-z]+|[a-z]{3,})/.exec(o.full);
      if (who) { const st = o.a + who.index + who[0].length - who[1].length; n = "Deuda con " + chars.slice(st, st + who[1].length).join(""); }
      const op = {type: "deuda", n, tipo, s, t: o.t, p, corte: o.corte, dia: o.dia, auto: o.auto, plazo: o.plazo, pagados: o.pagados};
      const fields = ["t", "p", "corte", "dia", "plazo", "pagados"];
      if (!n && lastDebt && !s) { for (const k of fields) if (op[k] !== "") lastDebt[k] = op[k]; if (op.auto) lastDebt.auto = true; if (tipo) lastDebt.tipo = tipo; }
      else if (!n && lastDebt && s && !lastDebt.s) { lastDebt.s = s; for (const k of fields) if (op[k] !== "") lastDebt[k] = op[k]; if (op.auto) lastDebt.auto = true; }
      else if (!s && p === "" && op.t === "" && !op.corte && !op.dia && !op.auto && op.plazo === "") { if (raw) unk.push(raw); }
      else { if (!op.n) op.n = tipo === "tarjeta" ? "Tarjeta de crédito" : tipo === "prestamo" ? "Préstamo" : tipo === "meses" ? "Compra a meses" : "Deuda"; ops.push(op); lastDebt = op; }
    } else if (cat === "meta") {
      if (o.t !== "" && !o.amts.length) ops.push({type: "pct", v: /\b(?:a|para)\s+(?:las\s+)?deudas\b/.test(o.full) ? o.t : 100 - o.t});
      else {
        const have = /\b(?:ya\s+tengo|tengo\s+(?:ahorrado|guardado|juntado)|llevo)\b/.test(o.full);
        const pi = o.full.search(/\bpara\s+(?!mi\b)/);
        let n = "";
        if (pi >= 0) n = nameOf(analyze(o.a + pi, o.b), /^(?:para|ahorrar|juntar|guardar|quiero)$/);
        const v = o.amts.length ? Math.max(...o.amts) : o.pm || 0;
        const prev = ops[ops.length - 1], mo = {type: "meta", n, o: have ? "" : v || "", y: have ? v : ""};
        if (prev && prev.type === "meta") { if (mo.n) prev.n = mo.n; if (mo.o) prev.o = mo.o; if (mo.y) prev.y = mo.y; } else ops.push(mo);
      }
    } else if (cat === "estrategia") ops.push({type: "estrategia", e: o.e});
    else if (cat === "pagado" || cat === "quitar") { const n = nameOf(o, /^(?:ya|pague|pagamos|cubri|liquide|abone|deposite|termine|acabe|pagar|tengo|debo|no)$/); if (n) ops.push({type: cat, n}); else if (raw) unk.push(raw); }
    else if (raw && /[a-z0-9]/i.test(raw)) unk.push(raw);
    lastCat = cat; if (cat !== "deuda" && cat) lastDebt = null;
  }
  if (incomeSet) ops.unshift({type: "ingreso", v: Math.round(income * 100) / 100});
  if (dias.length) ops.splice(incomeSet ? 1 : 0, 0, {type: "cobro", dias: [...new Set(dias)].sort((a, b) => a - b).slice(0, 2)});
  return {ops, unk};
}

/* convertir la respuesta de la IA en las mismas acciones */
function aiOps(r) {
  const ops = [], unk = (Array.isArray(r.noEntendi) ? r.noEntendi : []).map(String).slice(0, 10);
  const arr = a => Array.isArray(a) ? a : [];
  if (N(r.ingresoMensual)) ops.push({type: "ingreso", v: N(r.ingresoMensual)});
  const dias = arr(r.diasDeCobro).map(D).filter(Boolean); if (dias.length) ops.push({type: "cobro", dias: [...new Set(dias)].sort((a, b) => a - b).slice(0, 2)});
  for (const g of arr(r.gastos)) if (g && g.nombre) ops.push({type: "gasto", n: String(g.nombre).slice(0, 60), m: N(g.montoMensual), dia: D(g.diaPago), auto: !!g.automatico});
  for (const d of arr(r.deudas)) if (d && d.nombre) ops.push({type: "deuda", n: String(d.nombre).slice(0, 60), tipo: TIPOS.includes(d.tipo) ? d.tipo : "", s: d.tipo === "meses" ? "" : N(d.saldo) || "", t: d.interesAnual != null && +d.interesAnual >= 0 ? +d.interesAnual : "", p: N(d.pagoMensual) || "", corte: D(d.diaCorte), dia: D(d.diaPago), auto: !!d.automatico, plazo: N(d.mesesTotales) || "", pagados: d.mesesPagados != null && +d.mesesPagados >= 0 ? +d.mesesPagados : ""});
  if (r.meta && (r.meta.nombre || N(r.meta.objetivo) || N(r.meta.yaTengo))) ops.push({type: "meta", n: String(r.meta.nombre || "").slice(0, 60), o: N(r.meta.objetivo) || "", y: N(r.meta.yaTengo) || ""});
  for (const n of arr(r.pagadosEsteMes)) ops.push({type: "pagado", n: String(n).slice(0, 60)});
  for (const n of arr(r.terminados)) ops.push({type: "quitar", n: String(n).slice(0, 60)});
  for (const x of arr(r.dineroExtra)) if (x && N(x.monto)) ops.push({type: "extra", n: String(x.descripcion || "Dinero extra").slice(0, 60), m: N(x.monto)});
  if (r.estrategia === "bola" || r.estrategia === "avalancha") ops.push({type: "estrategia", e: r.estrategia});
  return {ops, unk};
}

function findIdx(list, op) {
  const k = keyOf(op.n); if (!k) return -1;
  let i = list.findIndex(x => keyOf(x.n) === k); if (i >= 0) return i;
  if (op.type === "deuda" && /^tarjeta( de credito)?$/.test(k)) { const ts = list.filter(x => x.tipo === "tarjeta"); if (ts.length === 1) return list.indexOf(ts[0]); }
  return list.findIndex(x => { const a = keyOf(x.n); return a && Math.min(a.length, k.length) >= 3 && (a.includes(k) || k.includes(a)); });
}
function applyOps(base, ops) {
  const T = norm(base), out = [], extras = [], mk = monthKey();
  const dias = o => [o.dia ? "día de pago " + o.dia : "", o.auto ? "se paga solo" : ""].filter(Boolean);
  for (const op of ops) {
    if (op.type === "ingreso") { T.ingreso = op.v; out.push(["Ingreso al mes", money(op.v)]); }
    else if (op.type === "cobro") { T.cobro = {tipo: op.dias.length > 1 ? "quincenal" : "mensual", dias: op.dias}; out.push(["Te pagan", (op.dias.length > 1 ? "los días " : "el día ") + op.dias.join(" y ")]); }
    else if (op.type === "gasto") {
      const i = findIdx(T.gastos, op), g = i >= 0 ? T.gastos[i] : {id: uid(), n: op.n, m: "", dia: "", auto: false};
      if (op.m) g.m = op.m; if (op.dia) g.dia = op.dia; if (op.auto) g.auto = true;
      if (i < 0) T.gastos.push(g);
      out.push([(i < 0 ? "Nuevo gasto: " : "Actualizo gasto: ") + g.n, [op.m ? money(op.m) + " al mes" : "", ...dias(op)].filter(Boolean).join(" · ")]);
    } else if (op.type === "deuda") {
      const i = findIdx(T.deudas, op), d = i >= 0 ? T.deudas[i] : {id: uid(), n: op.n, tipo: op.tipo || guessTipo(op.n), s: "", t: "", p: "", corte: "", dia: "", auto: false, plazo: "", pagados: "", ref: mk};
      if (op.tipo) d.tipo = op.tipo;
      for (const k of ["s", "t", "p", "corte", "dia", "plazo"]) if (op[k] !== "" && op[k] !== 0 && op[k] != null) d[k] = op[k];
      if (op.pagados !== "" && op.pagados != null) { d.pagados = op.pagados; d.ref = mk; }
      if (op.auto) d.auto = true;
      if (i < 0) T.deudas.push(d);
      const det = d.tipo === "meses"
        ? [op.p !== "" ? "mensualidad " + money(op.p) : "", op.plazo ? op.plazo + " meses" : "", op.pagados !== "" && op.pagados != null ? "llevas " + Math.floor(op.pagados) : ""]
        : [op.s ? "debes " + money(op.s) : "", op.t !== "" && op.t != null ? op.t + "% anual" : "", op.p !== "" ? (d.tipo === "tarjeta" ? "mínimo " : "pago ") + money(op.p) : "", op.corte ? "corte día " + op.corte : ""];
      out.push([(i < 0 ? "Nueva deuda: " : "Actualizo deuda: ") + d.n + (d.tipo === "meses" ? " (a meses)" : ""), [...det, ...dias(op)].filter(Boolean).join(" · ")]);
    } else if (op.type === "meta") {
      if (op.n) T.meta.n = op.n; if (op.o) T.meta.o = op.o; if (op.y) T.meta.y = op.y;
      out.push(["Tu meta" + (T.meta.n ? ": " + T.meta.n : ""), [op.o ? "necesitas " + money(op.o) : "", op.y ? "ya tienes " + money(op.y) : ""].filter(Boolean).join(" · ")]);
    } else if (op.type === "pct") { T.pct = Math.min(100, Math.max(0, Math.round(op.v / 5) * 5)); out.push(["Reparto de tu dinero libre", T.pct + "% a deudas · " + (100 - T.pct) + "% para ti"]); }
    else if (op.type === "estrategia") { T.estrategia = op.e; out.push(["Orden para pagar", op.e === "bola" ? "primero la de menor saldo" : "primero la de mayor interés"]); }
    else if (op.type === "pagado") {
      const it = T.gastos[findIdx(T.gastos, op)] || T.deudas[findIdx(T.deudas, op)];
      if (it) { const s = new Set(T.pagos[mk] || []); s.add(it.id); T.pagos[mk] = [...s]; out.push(["Marco como pagado este mes", it.n]); }
      else out.push(["No encontré «" + op.n + "»", "Agrégalo primero como gasto o deuda"]);
    } else if (op.type === "quitar") {
      let i = findIdx(T.deudas, op);
      if (i >= 0) { out.push(["Quito la deuda: " + T.deudas[i].n, "¡Felicidades por terminarla!"]); T.deudas.splice(i, 1); }
      else if ((i = findIdx(T.gastos, op)) >= 0) { out.push(["Quito el gasto: " + T.gastos[i].n, ""]); T.gastos.splice(i, 1); }
      else out.push(["No encontré «" + op.n + "»", "No quité nada"]);
    } else if (op.type === "extra") { extras.push(op); out.push(["Dinero extra: " + money(op.m), op.n + " · después te ayudo a decidir en qué usarlo"]); }
  }
  T.gastos = T.gastos.filter(g => g.n || N(g.m));
  T.deudas = T.deudas.filter(d => d.n || saldoDe(d));
  const cut = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 3, 1));
  for (const k of Object.keys(T.pagos)) if (k < cut) delete T.pagos[k];
  return {T, out, extras};
}

const EXS = [
  "Me pagan 7,500 cada quincena, el 15 y el 30. Pago renta 4,000 el día 1. Comida 3,000 al mes. Luz e internet 600, se paga solo el 10. Debo 12,000 en la tarjeta BBVA al 45%, mínimo 900, corta el 15 y se paga el 5. Compré una tele a 12 meses sin intereses de 500, llevo 3. Quiero ahorrar 10 mil para un fondo de emergencia.",
  "La tarjeta Nu corta el 20 y se paga el 10. Debo 1,200 y el mínimo es 60.",
  "Compré un celular a 18 meses de 350 y voy en el 5 de 18, se paga el 12.",
  "Me cayeron 3,000 de vender mi bici.",
  "Ya pagué la renta y la luz."
];
let pending = null, pendingExtras = [];
function aiModeUI() {
  $("aiMode").textContent = S.iaKey ? "Con IA: te entiende mejor" : "Entender: lector básico del teléfono";
  $("aiMode").className = "aitag" + (S.iaKey ? "" : " off");
  $("freeBox").hidden = !!S.iaKey; $("claudeMsg").hidden = true;
}
function preview(res, via) {
  const base = demo ? {...VACIO, gastos: [], deudas: [], iaKey: S.iaKey} : S;
  const {T, out, extras} = applyOps(base, res.ops);
  pending = res.ops.length ? T : null; pendingExtras = extras;
  $("pvVia").textContent = via;
  $("pvDemo").hidden = !demo || !res.ops.length;
  $("pvList").innerHTML = out.map(([a, b]) => `<li><b>${esc(a)}</b>${b ? `<span>${esc(b)}</span>` : ""}</li>`).join("") || `<li><b>No encontré datos para llenar.</b><span>Prueba con frases como «gano 2000 al mes» o «debo 500 en la tarjeta».</span></li>`;
  $("pvUnk").hidden = !res.unk.length; $("pvUnk").textContent = res.unk.length ? "No entendí: " + res.unk.map(u => "«" + String(u).slice(0, 80) + "»").join(", ") + ". Puedes escribirlo de otra forma o llenarlo a mano." : "";
  $("pvApply").disabled = !pending;
  $("wStep1").hidden = true; $("wStep2").hidden = false;
}
$("understand").addEventListener("click", async () => {
  const txt = $("txt").value.trim();
  if (!txt) { $("txt").focus(); return; }
  if (!S.iaKey) { preview(parse(txt), "Con el lector básico. Activa la IA en Ajustes para que te entienda mejor."); return; }
  const btn = $("understand"); btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Entendiendo…';
  try {
    const r = await withAI(M => M.entender(S.iaKey, txt, contextoIA()));
    preview(aiOps(r), "Entendido con IA.");
  } catch (e) {
    preview(parse(txt), aiMsg(e.code, e.det) + " Usé el lector básico del teléfono.");
  }
  btn.disabled = false; btn.textContent = "Entender";
});
$("pvBack").addEventListener("click", () => { $("wStep1").hidden = false; $("wStep2").hidden = true; });
$("pvApply").addEventListener("click", () => {
  if (!pending) return;
  const k = S.iaKey; S = pending; S.iaKey = k; pending = null; demo = false; fill(); changed(); closeSheets(); $("txt").value = ""; show("resumen");
  if (pendingExtras.length) { const m = sum(pendingExtras, x => x.m); openExtra(m, pendingExtras.map(x => x.n).join(", ").slice(0, 60)); }
  else toast("Listo. Actualicé tu app con lo que escribiste.");
});
document.querySelectorAll("[data-ex]").forEach(b => b.addEventListener("click", () => { $("txt").value = EXS[+b.dataset.ex]; $("txt").focus(); }));

/* =================== gratis con la app de Claude (copiar y pegar) =================== */
const PLANTILLA = {ingresoMensual: null, diasDeCobro: [], gastos: [{nombre: "", montoMensual: null, diaPago: null, automatico: false}], deudas: [{nombre: "", tipo: "tarjeta | meses | prestamo | otro", saldo: null, interesAnual: null, pagoMensual: null, diaCorte: null, diaPago: null, automatico: false, mesesTotales: null, mesesPagados: null}], meta: {nombre: null, objetivo: null, yaTengo: null}, pagadosEsteMes: [], terminados: [], dineroExtra: [{descripcion: "", monto: 0}], estrategia: null, noEntendi: []};
function promptEntender(txt) {
  const a = contextoIA().actual, nombres = [...a.gastos, ...a.deudas.map(d => d.nombre)];
  return `Ayúdame a llenar mi app "Mis finanzas". Convierte lo que escribo abajo en datos.

Reglas:
- Solo lo que digo. Si algo no lo digo, pon null o lista vacía. No inventes montos, tasas ni fechas.
- Montos como números sin símbolos (15 mil = 15000). ingresoMensual es el total que me entra al mes (quincenal x2, semanal x4.33).
- diasDeCobro: días del mes en que me pagan (por ejemplo [15, 30]).
- gastos: gastos fijos al mes. diaPago si digo qué día. automatico = true si está domiciliado o se cobra solo.
- deudas: tipo "tarjeta" (con diaCorte), "meses" (mensualidades fijas: pagoMensual, mesesTotales y mesesPagados; saldo null), "prestamo" u "otro" (por ejemplo, con un familiar). saldo = lo que debo hoy. pagoMensual = mínimo o mensualidad. interesAnual en % al año.
- ${nombres.length ? "Lo que ya tiene mi app (usa el mismo nombre si hablo de eso): " + nombres.join(", ") + "." : "Mi app todavía está vacía."}
- pagadosEsteMes: lo que ya pagué este mes. terminados: deudas que ya terminé de pagar o gastos que ya no tengo.
- dineroExtra: dinero que me llegó una sola vez (vendí algo, bono, aguinaldo). estrategia: "bola" o "avalancha" solo si lo digo.
- noEntendi: frases que no pudiste convertir.

Responde SOLO con un bloque de código JSON con exactamente esta forma (quita los ejemplos vacíos que no uses):
\`\`\`json
${JSON.stringify(PLANTILLA, null, 1)}
\`\`\`

Hoy es ${todayISO()}. Moneda: ${S.moneda}.

Lo que escribo:
${txt}`;
}
function promptConsejos() {
  return `Eres mi asesor de finanzas personales. Háblame en español claro, cálido y sin juzgar. Con estos datos de mi app "Mis finanzas" (montos al mes, moneda ${S.moneda}), dame:
1. Un resumen de cómo estoy, en 2 o 3 frases.
2. De 3 a 6 ideas concretas para gastar menos, basadas en mis gastos, con cuánto ahorraría al mes.
3. De 3 a 6 formas de hacer mis deudas más flexibles: negociar la tasa, pedir reestructura, cambiar la fecha de pago para que caiga después de que me pagan, consolidar deudas caras, cuál atacar primero. Usa mis números.
4. Algo urgente, si lo hay.
No me recomiendes préstamos de apps, casas de empeño ni créditos más caros que los que ya tengo.

Mis datos:
${JSON.stringify(datosIA(), null, 1)}`;
}
async function copiar(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); return true; }
  catch (e) { $("copyBox").value = text; openSheet("csheet"); setTimeout(() => { $("copyBox").focus(); $("copyBox").select(); }, 80); return false; }
}
function leerRespuesta(t) {
  let s = String(t || "").replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, '"');
  const f = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (f) s = f[1];
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("sin json");
  const r = JSON.parse(s.slice(a, b + 1));
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("sin json");
  return r;
}
$("copyClaude").addEventListener("click", () => {
  const txt = $("txt").value.trim();
  if (!txt) { $("claudeMsg").hidden = false; $("claudeMsg").textContent = "Primero escribe arriba tu situación."; $("txt").focus(); return; }
  $("claudeMsg").hidden = true;
  copiar(promptEntender(txt), "Copiado. Ahora abre Claude, pégalo y envíalo.");
});
$("useClaude").addEventListener("click", () => {
  try {
    const r = leerRespuesta($("claudeResp").value);
    const res = aiOps(r);
    if (!res.ops.length && !res.unk.length) throw new Error("vacio");
    preview(res, "Entendido con tu app de Claude.");
    $("claudeResp").value = "";
  } catch (e) {
    $("claudeMsg").hidden = false;
    $("claudeMsg").textContent = "No encontré el código en lo que pegaste. En Claude, copia toda su respuesta (el bloque que empieza con «{») y pégala aquí.";
  }
});
$("copyAdv").addEventListener("click", () => copiar(promptConsejos(), "Copiado. Ahora abre Claude, pégalo y envíalo."));

let toastT = null;
function toast(s) { $("toast").textContent = s; $("toast").hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $("toast").hidden = true, 3600); }

/* =================== eventos =================== */
document.addEventListener("input", e => {
  const t = e.target, k = t.dataset.k;
  if (t.dataset.g !== undefined) { const g = S.gastos[t.dataset.g]; if (!g) return; g[k] = k === "auto" ? t.checked : k === "dia" ? D(t.value) : t.value; }
  else if (t.dataset.d !== undefined) {
    const d = S.deudas[t.dataset.d]; if (!d) return;
    if (k === "auto") d.auto = t.checked;
    else if (k === "dia" || k === "corte") d[k] = D(t.value);
    else if (k === "pagados") { d.pagados = t.value === "" ? "" : Math.max(0, parseInt(t.value, 10) || 0); d.ref = monthKey(); }
    else if (k === "plazo") d.plazo = Math.max(0, parseInt(t.value, 10) || 0) || "";
    else d[k] = t.value;
    if (k === "tipo") { if (d.tipo === "meses" && d.pagados === "") { d.pagados = 0; d.ref = monthKey(); } rowsD(); }
  }
  else if (t.id === "ingreso") S.ingreso = t.value; else if (t.id === "moneda") S.moneda = t.value; else if (t.id === "saldoHoy") S.saldoHoy = t.value;
  else if (t.id === "cobro0") S.cobro.dias[0] = D(t.value); else if (t.id === "cobro1") S.cobro.dias[1] = D(t.value);
  else if (t.id === "mN") S.meta.n = t.value; else if (t.id === "mO") S.meta.o = t.value; else if (t.id === "mY") S.meta.y = t.value;
  else if (t.id === "pct") S.pct = +t.value; else return;
  changed();
});
let wipeArm = null;
function armWipe(btn, fn) {
  const label = "Borrar todo y empezar de cero";
  if (wipeArm !== btn) { wipeArm = btn; btn.textContent = "¿Seguro? Toca otra vez para borrar todo"; setTimeout(() => { if (wipeArm === btn) { wipeArm = null; btn.textContent = label; } }, 4000); return; }
  wipeArm = null; btn.textContent = label; fn();
}
function wipeAll() { ls.del(KEY); ls.del(FAILS); ls.del("mf-tab"); location.reload(); }
document.addEventListener("click", e => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.close) { closeSheets(); return; }
  if (t.dataset.tab) { closeSheets(); show(t.dataset.tab); return; }
  if (t.dataset.day) { selDay = +t.dataset.day; renderCal(); return; }
  if (t.dataset.xp) { xPct = +t.dataset.xp; xRender(); return; }
  if (t.dataset.cut) { cutState[t.dataset.cut] = +t.dataset.p; renderAhorrar(); return; }
  if (t.dataset.paid) { const mk = monthKey(), s = new Set(S.pagos[mk] || []); s.has(t.dataset.paid) ? s.delete(t.dataset.paid) : s.add(t.dataset.paid); S.pagos[mk] = [...s]; }
  else if (t.dataset.cobro) { S.cobro.tipo = t.dataset.cobro; fillCobro(); }
  else if (t.id === "calPrev" || t.id === "calNext") { calK = Math.max(0, Math.min(24, calK + (t.id === "calNext" ? 1 : -1))); selDay = calK === 0 ? new Date().getDate() : 1; renderCal(); return; }
  else if (t.id === "addG") { S.gastos.push({id: uid(), n: "", m: "", dia: "", auto: false}); rowsG(); $("gn" + (S.gastos.length - 1)).focus(); }
  else if (t.id === "addD") { S.deudas.push({id: uid(), n: "", tipo: "tarjeta", s: "", t: "", p: "", corte: "", dia: "", auto: false, plazo: "", pagados: "", ref: monthKey()}); rowsD(); $("dn" + (S.deudas.length - 1)).focus(); }
  else if (t.dataset.dg) { S.gastos.splice(+t.dataset.dg, 1); rowsG(); }
  else if (t.dataset.dd) { S.deudas.splice(+t.dataset.dd, 1); rowsD(); }
  else if (t.dataset.e) S.estrategia = t.dataset.e;
  else if (t.id === "cutApply") { for (const g of S.gastos) if (cutState[g.id]) g.m = Math.round(N(g.m) * (100 - cutState[g.id])) / 100; for (const k in cutState) delete cutState[k]; rowsG(); toast("Listo. Bajé esos gastos en tu plan."); }
  else if (t.id === "startHand") { const k = S.iaKey; S = norm(VACIO); S.iaKey = k; fill(); show("dinero"); }
  else if (t.id === "startWrite" || t.id === "write") { aiModeUI(); openSheet("sheet"); $("wStep1").hidden = false; $("wStep2").hidden = true; setTimeout(() => $("txt").focus(), 80); return; }
  else if (t.id === "openExtra" || t.id === "openExtra2") { openExtra(); return; }
  else if (t.id === "gear") { secUI(); openSheet("cfg"); return; }
  else if (t.id === "wipe" || t.id === "wipeLock") { armWipe(t, wipeAll); return; }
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
