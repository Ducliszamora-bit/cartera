import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth, db, isFirebaseConfigured } from "./lib/firebase.js";
import {
  createInstallments,
  createLoanSchedule,
  dateOnly,
  dateTime,
  getInstallmentBalance,
  getInstallmentLateInterest,
  getInterestLevel,
  getPaidTotal,
  getPaymentTiming,
  getProjectedProfit,
  getRecordStatus,
  getRemaining,
  money,
  roundMoney,
  toDateTimeLocal,
} from "./lib/model.js";
import { createRecord, registerPayment, watchRecords } from "./lib/records.js";
import "./index.css";

const root = document.querySelector("#root");
const state = {
  authReady: false,
  user: null,
  authError: "",
  authMode: "login",
  records: [],
  recordsLoading: true,
  loadError: "",
  actionError: "",
  screen: "overview",
  period: "30days",
  rangeStart: "",
  rangeEnd: "",
  modal: null,
  modalError: "",
};

const iconPaths = {
  flask: '<path d="M9 3h6M10 3v7.5L4.5 20a1 1 0 0 0 .85 1.5h13.3a1 1 0 0 0 .85-1.5L14 10.5V3"/><path d="M7 16h10"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  box: '<path d="m21 8-9-5-9 5 9 5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9"/>',
  hand: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  user: '<path d="M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8h18M16 14h2"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M15.5 10.5A6 6 0 1 1 10.5 15.5"/><path d="M8 5v6M5 8h6"/>',
  down: '<path d="M12 3v18M5 14l7 7 7-7"/>',
  receipt: '<path d="M4 3h16v18l-4-2-4 2-4-2-4 2V3Z"/><path d="M8 8h8M8 12h8"/>',
  sparkle: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3ZM19 14l1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
};

function icon(name, size = 17) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || ""}</svg>`;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function brandMark() {
  return `<div class="brand-mark">${icon("flask", 21)}</div>`;
}

function setupScreen() {
  return `<main class="setup-page"><section class="setup-card">
    ${brandMark()}<span class="eyebrow">CASI LISTO PARA EMPEZAR</span>
    <h1>Conecta tu proyecto de Firebase</h1>
    <p>La aplicación guarda la cartera en tu propio proyecto. Agrega la configuración de Firebase para habilitar el inicio de sesión y sincronizar tus datos.</p>
    <ol class="setup-steps">
      <li><span>1</span><div>En Firebase Console, abre <strong>Configuración del proyecto → Tus apps</strong> y registra una aplicación web.</div></li>
      <li><span>2</span><div>Copia sus valores al archivo <code>.env.local</code>, usando como guía <code>.env.example</code>.</div></li>
      <li><span>3</span><div>Activa <strong>Authentication → Correo electrónico/contraseña</strong> y crea la base de datos en <strong>Firestore Database</strong>.</div></li>
      <li><span>4</span><div>Sigue la guía de <code>README.md</code> para publicar las reglas y alojar el sitio.</div></li>
    </ol>
    <div class="setup-note">${icon("shield", 18)}<span>Nunca pongas una clave de cuenta de servicio en la página. La configuración web de Firebase se protege con las reglas de Firestore incluidas.</span></div>
  </section></main>`;
}

function authScreen() {
  const registering = state.authMode === "register";
  return `<main class="auth-page">
    <section class="auth-intro">
      <div class="auth-brand">${brandMark()}<span>Aroma <i>&amp;</i> Cartera</span></div>
      <div class="auth-message"><span class="eyebrow">TU NEGOCIO, EN ORDEN</span>
        <h1>Vende con confianza.<br><em>Cobra con claridad.</em></h1>
        <p>Perfumes, préstamos y pagos en un solo lugar. Lleva tus números al día y ten siempre a la vista quién te debe.</p>
        <div class="auth-points"><span>${icon("check", 16)} Cuotas y fechas de vencimiento</span><span>${icon("check", 16)} Ganancia por artículo y préstamo</span><span>${icon("check", 16)} Tu información privada en Firebase</span></div>
      </div><span class="auth-footer">Control sencillo para crecer con tranquilidad.</span>
    </section>
    <section class="auth-panel"><div class="auth-form-wrap">
      <span class="eyebrow">${registering ? "COMIENZA AQUÍ" : "QUÉ BUENO VERTE"}</span>
      <h2>${registering ? "Crea tu cuenta" : "Inicia sesión"}</h2>
      <p class="auth-subtitle">${registering ? "Tu espacio privado para organizar tus ventas y cobros." : "Ingresa para revisar tu cartera."}</p>
      <form class="auth-form" data-form="auth">
        ${registering ? `<label class="field"><span>Tu nombre</span><div class="input-icon">${icon("user")}<input name="name" autocomplete="name" placeholder="Nombre"></div></label>` : ""}
        <label class="field"><span>Correo electrónico</span><div class="input-icon">${icon("mail")}<input name="email" type="email" autocomplete="email" required placeholder="tu@correo.com"></div></label>
        <label class="field"><span>Contraseña</span><div class="input-icon">${icon("lock")}<input name="password" type="password" autocomplete="${registering ? "new-password" : "current-password"}" minlength="6" required placeholder="Al menos 6 caracteres"></div></label>
        ${state.modalError ? `<div class="inline-message error-message">${icon("alert", 16)}${escapeHtml(state.modalError)}</div>` : ""}
        <button class="button button-dark auth-submit" type="submit">${registering ? "Crear cuenta" : "Entrar a mi cartera"} ${icon("right")}</button>
      </form>
      ${registering ? "" : `<button class="text-button forgot-link" data-action="forgot">¿Olvidaste tu contraseña?</button>`}
      <div class="auth-switch">${registering ? "¿Ya tienes una cuenta?" : "¿Primera vez por aquí?"}<button class="text-button" data-action="switch-auth">${registering ? "Iniciar sesión" : "Crear cuenta"}</button></div>
      <div class="auth-secure">${icon("shield", 15)} Acceso seguro y datos protegidos por Firebase</div>
    </div></section>
    ${state.authError ? `<div class="floating-error">${escapeHtml(state.authError)}</div>` : ""}
  </main>`;
}

function localDateLong() {
  return new Intl.DateTimeFormat("es-NI", { dateStyle: "long" }).format(new Date());
}

function filteredRecords() {
  const now = new Date();
  let start = Number.NEGATIVE_INFINITY;
  let end = Number.POSITIVE_INFINITY;
  if (state.period === "7days") start = now.getTime() - 7 * 86400000;
  if (state.period === "30days") start = now.getTime() - 30 * 86400000;
  if (state.period === "custom" && state.rangeStart) start = new Date(state.rangeStart).getTime();
  if (state.period === "custom" && state.rangeEnd) end = new Date(state.rangeEnd).getTime();
  if (state.period !== "all" && state.period !== "custom") end = now.getTime();
  return state.records.filter((record) => {
    const created = new Date(record.createdAt).getTime();
    return created >= start && created <= end;
  });
}

function statusBadge(status) {
  if (status === "paid") return `<span class="status-badge paid">${icon("checkCircle", 13)} Pagado</span>`;
  if (status === "overdue") return `<span class="status-badge overdue">${icon("alert", 13)} Fuera de periodo</span>`;
  return `<span class="status-badge active">${icon("clock", 13)} Vigente</span>`;
}

function tableContent(records) {
  if (records.length === 0) {
    if (state.recordsLoading) return `<div class="loading-card">${icon("clock", 20)} Cargando registros...</div>`;
    if (state.loadError && state.records.length === 0) {
      return `<div class="empty-table"><div class="empty-icon">${icon("alert", 21)}</div><strong>No se pudieron consultar tus registros</strong><span>Revisa la conexión e intenta cargar los datos de nuevo.</span></div>`;
    }
    return `<div class="empty-table"><div class="empty-icon">${icon("receipt", 21)}</div><strong>Aún no hay operaciones para mostrar</strong><span>Cuando registres una venta o un préstamo aparecerán aquí.</span></div>`;
  }
  return `<div class="table-scroll"><table class="records-table">
    <thead><tr><th>CLIENTE / ARTÍCULO</th><th>TIPO</th><th>CAPITAL</th><th>TOTAL ACORDADO</th><th>GANANCIA</th><th>SALDO PENDIENTE</th><th>ESTADO</th><th>FECHA Y HORA</th><th></th></tr></thead>
    <tbody>${records.map((record) => {
      const remaining = getRemaining(record);
      return `<tr>
        <td><button class="table-person" data-action="details" data-id="${escapeHtml(record.id)}"><span class="table-avatar ${record.kind}">${icon(record.kind === "perfume" ? "box" : "hand", 15)}</span><span><strong>${escapeHtml(record.customerName)}</strong><small>${escapeHtml(record.description)}</small></span></button></td>
        <td><span class="type-chip ${record.kind}">${record.kind === "perfume" ? "Perfume" : `Préstamo · ${getInterestLevel(record).toUpperCase()}`}</span></td>
        <td>${money(record.capital)}</td><td class="strong-cell">${money(record.totalDue)}</td>
        <td class="${getProjectedProfit(record) < 0 ? "negative-amount" : "profit-cell"}">${money(getProjectedProfit(record))}</td>
        <td class="${remaining > 0.01 ? "balance-cell" : "muted-cell"}">${money(remaining)}</td><td>${statusBadge(getRecordStatus(record))}</td>
        <td class="date-cell">${dateTime(record.createdAt)}</td>
        <td><div class="row-actions"><button class="icon-button details-action" aria-label="Ver detalle" data-action="details" data-id="${escapeHtml(record.id)}">${icon("right")}</button>${remaining > 0.01 ? `<button class="button button-light collect-button" data-action="payment" data-id="${escapeHtml(record.id)}">${icon("plus", 14)} Abono</button>` : ""}</div></td>
      </tr>`;
    }).join("")}</tbody>
  </table></div>`;
}

function dashboard() {
  const items = filteredRecords();
  const visible = items.filter((record) =>
    state.screen === "perfumes" ? record.kind === "perfume" :
    state.screen === "loans" ? record.kind === "loan" : true,
  );
  const totals = items.reduce((result, record) => {
    const profit = getProjectedProfit(record);
    result.capital += record.capital;
    result.profit += profit;
    result.paid += getPaidTotal(record);
    result.outstanding += getRemaining(record);
    if (record.kind === "perfume") {
      result.perfumeCapital += record.capital;
      result.perfumeProfit += profit;
    } else {
      result.loanCapital += record.capital;
      result.loanProfit += profit;
    }
    return result;
  }, { capital: 0, profit: 0, paid: 0, outstanding: 0, perfumeCapital: 0, perfumeProfit: 0, loanCapital: 0, loanProfit: 0 });
  const debtors = state.records.filter((record) => getRemaining(record) > 0.01);
  const unavailable = state.recordsLoading || (Boolean(state.loadError) && state.records.length === 0);
  const displayName = state.user.displayName?.trim() || state.user.email?.split("@")[0] || "Mi cuenta";
  const title = state.screen === "overview" ? "Resumen de cartera" : state.screen === "perfumes" ? "Ventas de perfumes" : "Préstamos";
  const numberOfRecords = visible.length;

  return `<div class="app-shell">
    <aside class="sidebar">
      <div class="sidebar-brand">${brandMark()}<span>Aroma <i>&amp;</i> Cartera</span></div>
      <div class="sidebar-label">MENÚ PRINCIPAL</div>
      <nav class="main-nav" aria-label="Navegación principal">
        <button class="nav-item ${state.screen === "overview" ? "active" : ""}" data-action="screen" data-screen="overview">${icon("grid")} Resumen</button>
        <button class="nav-item ${state.screen === "perfumes" ? "active" : ""}" data-action="screen" data-screen="perfumes">${icon("box")} Perfumes</button>
        <button class="nav-item ${state.screen === "loans" ? "active" : ""}" data-action="screen" data-screen="loans">${icon("hand")} Préstamos</button>
      </nav>
      <div class="sidebar-bottom">
        <div class="sidebar-tip">${icon("sparkle")}<strong>Un paso a la vez</strong><span>Registra cada abono para mantener tu cartera al día.</span></div>
        <div class="account-row"><div class="avatar">${escapeHtml(displayName.slice(0, 1).toUpperCase())}</div><div class="account-copy"><strong>${escapeHtml(displayName)}</strong><span>Mi cuenta</span></div><button class="icon-button logout-button" title="Cerrar sesión" aria-label="Cerrar sesión" data-action="logout">${icon("logout")}</button></div>
      </div>
    </aside>
    <main class="main-content">
      <header class="topbar"><div><div class="breadcrumb">MI NEGOCIO ${icon("right", 13)} ${title.toUpperCase()}</div><h1>${title}</h1></div>
        <div class="topbar-actions"><span class="today-label">${icon("calendar", 16)}${localDateLong()}</span><button class="button button-dark top-add" data-action="new" data-kind="${state.screen === "loans" ? "loan" : "perfume"}">${icon("plus", 17)} Nuevo ${state.screen === "loans" ? "préstamo" : "registro"}</button></div>
      </header>
      <section class="page-body">
        ${state.loadError ? `<div class="inline-message error-message page-alert">${icon("alert", 17)}<span>No se pudieron cargar tus registros: ${escapeHtml(state.loadError)}</span><button class="button button-light button-small" data-action="retry">Reintentar</button></div>` : ""}
        ${state.actionError ? `<div class="inline-message error-message page-alert">${escapeHtml(state.actionError)}<button class="dismiss-alert" data-action="dismiss" aria-label="Cerrar">${icon("close", 15)}</button></div>` : ""}
        ${state.recordsLoading ? `<div class="loading-banner">${icon("clock", 17)} Cargando tus datos; puedes usar el panel mientras se sincronizan.</div>` : ""}
        <div class="greeting-row"><div><p class="eyebrow">${state.screen === "overview" ? "VISTA GENERAL" : "REGISTROS Y SEGUIMIENTO"}</p><h2>${state.screen === "overview" ? `Hola, ${escapeHtml(displayName.split(" ")[0])} <span class="wave">✦</span>` : title}</h2><p class="muted">${state.screen === "overview" ? "Aquí tienes el estado de tus ventas, préstamos y cobros." : "Consulta saldos, fechas acordadas y abonos registrados."}</p></div>
          <div class="filter-control">${icon("calendar", 16)}<select name="period" aria-label="Filtrar por periodo">
            <option value="30days" ${state.period === "30days" ? "selected" : ""}>Últimos 30 días</option><option value="7days" ${state.period === "7days" ? "selected" : ""}>Últimos 7 días</option><option value="all" ${state.period === "all" ? "selected" : ""}>Todo el tiempo</option><option value="custom" ${state.period === "custom" ? "selected" : ""}>Elegir fechas</option>
          </select></div>
        </div>
        ${state.period === "custom" ? `<div class="date-filter"><label>Desde <input name="rangeStart" type="datetime-local" value="${escapeHtml(state.rangeStart)}"></label><label>Hasta <input name="rangeEnd" type="datetime-local" value="${escapeHtml(state.rangeEnd)}"></label><span>El filtro usa la fecha y hora de cada venta o préstamo.</span></div>` : ""}
        ${state.screen === "overview" ? `<section class="metrics-grid" aria-label="Indicadores de cartera">
          ${metricCard("Capital invertido", unavailable ? "—" : money(totals.capital), "En perfumes y préstamos", "wallet", "capital")}
          ${metricCard("Ganancia proyectada", unavailable ? "—" : money(totals.profit), "Al completar todos los cobros", "trend", "profit")}
          ${metricCard("Por cobrar", unavailable ? "—" : money(totals.outstanding), "Saldo pendiente de tus clientes", "coins", "outstanding")}
          ${metricCard("Total recaudado", unavailable ? "—" : money(totals.paid), "Abonos registrados", "down", "collected")}
        </section>
        <section class="breakdown-row"><div class="breakdown-title"><span class="breakdown-icon">${icon("receipt", 17)}</span><div><strong>Tu capital está trabajando</strong><span>Desglose del periodo seleccionado</span></div></div>
          ${breakdown("Perfumes", unavailable ? "—" : money(totals.perfumeCapital), "invertido")}${breakdown("Ganancia perfumes", unavailable ? "—" : money(totals.perfumeProfit), "proyectada")}${breakdown("Préstamos", unavailable ? "—" : money(totals.loanCapital), "capital prestado")}${breakdown("Ganancia préstamos", unavailable ? "—" : money(totals.loanProfit), "proyectada")}${breakdown("Ganancia total", unavailable ? "—" : money(totals.profit), "proyectada", "breakdown-profit")}
        </section>
        <section class="content-grid"><div class="panel debtors-panel"><div class="panel-heading"><div><h3>Personas que te deben</h3><p>Perfumes y préstamos pendientes</p></div><span class="count-badge">${unavailable ? "…" : debtors.length}</span></div>
          ${state.recordsLoading ? `<div class="loading-card">${icon("clock", 20)} Cargando saldos...</div>` : state.loadError && state.records.length === 0 ? `<div class="empty-compact"><div class="empty-icon">${icon("alert", 20)}</div><strong>Datos no disponibles</strong><span>Reintenta la conexión para consultar tus saldos.</span></div>` : debtors.length === 0 ? `<div class="empty-compact"><div class="empty-icon success">${icon("checkCircle", 20)}</div><strong>Todo al día</strong><span>No hay saldos pendientes en este periodo.</span></div>` : `<div class="debtor-list">${debtors.map((record) => `<button class="debtor-row" data-action="details" data-id="${escapeHtml(record.id)}"><div class="person-avatar ${record.kind}">${icon("user", 16)}</div><div class="debtor-info"><strong>${escapeHtml(record.customerName)}</strong><span>${escapeHtml(record.kind === "perfume" ? record.description : "Préstamo")} · ${getRecordStatus(record) === "overdue" ? "Fuera de periodo" : "Pendiente"}</span></div><div class="debtor-balance"><strong>${money(getRemaining(record))}</strong><span>por cobrar</span></div>${icon("right", 16)}</button>`).join("")}</div>`}
        </div><div class="panel quick-panel"><div class="panel-heading"><div><h3>Accesos rápidos</h3><p>Registra una nueva operación</p></div>${icon("sparkle", 18)}</div>
          <button class="quick-action" data-action="new" data-kind="perfume"><span class="quick-icon perfume">${icon("box", 19)}</span><span><strong>Nueva venta de perfume</strong><small>Producto, proveedor y cuotas</small></span>${icon("right", 17)}</button>
          <button class="quick-action" data-action="new" data-kind="loan"><span class="quick-icon loan">${icon("hand", 19)}</span><span><strong>Nuevo préstamo</strong><small>Capital, interés y plazo</small></span>${icon("right", 17)}</button>
          <div class="quick-tip">${icon("clock", 15)}<span>Registra los abonos el día que los recibas para mantener tus fechas al día.</span></div>
        </div></section>` : ""}
        <section class="panel records-panel ${state.screen === "overview" ? "overview-records" : ""}">
          <div class="panel-heading records-heading"><div><h3>${state.screen === "overview" ? "Actividad reciente" : "Todos los registros"}</h3><p>${state.recordsLoading ? "Cargando cartera..." : unavailable ? "Datos no disponibles" : `${numberOfRecords} ${numberOfRecords === 1 ? "operación" : "operaciones"} en el periodo`}</p></div>
            ${state.screen !== "overview" ? `<button class="button button-light button-small" data-action="new" data-kind="${state.screen === "loans" ? "loan" : "perfume"}">${icon("plus", 16)} Agregar</button>` : ""}
          </div>${tableContent(state.screen === "overview" ? visible.slice(0, 6) : visible)}
        </section>
      </section>
    </main>
    ${renderModal()}
  </div>`;
}

function metricCard(label, value, note, iconName, variant) {
  return `<article class="metric-card metric-${variant}"><div class="metric-top"><span>${label}</span><span class="metric-icon">${icon(iconName, 18)}</span></div><strong>${value}</strong><small>${note}</small><div class="metric-accent"></div></article>`;
}

function breakdown(label, value, note, extraClass = "") {
  return `<div class="breakdown-item ${extraClass}"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
}

function modalFrame(content, wide = false) {
  return `<div class="modal-backdrop" data-action="backdrop"><section class="modal-card ${wide ? "modal-wide" : ""}" role="dialog" aria-modal="true">${content}</section></div>`;
}

function modalHeading(kind, eyebrow, heading, subtitle) {
  const symbol = kind === "perfume" ? "box" : kind === "loan" ? "hand" : "down";
  return `<div class="modal-heading"><span class="modal-icon ${kind}">${icon(symbol, 20)}</span><div><span class="eyebrow">${eyebrow}</span><h2>${heading}</h2><p>${subtitle}</p></div><button class="icon-button modal-close" data-action="close" aria-label="Cerrar">${icon("close", 19)}</button></div>`;
}

function renderRecordModal() {
  const modal = state.modal;
  const kind = modal.kind;
  const draft = modal.draft || {};
  const value = (key, fallback = "") => escapeHtml(draft[key] ?? fallback);
  const cash = draft.cashSale === "cash";
  const loan = kind === "loan";
  return modalFrame(`${modalHeading(kind, "NUEVA OPERACIÓN", loan ? "Registrar préstamo" : "Registrar venta de perfume", "Deja anotados los datos y las fechas acordadas.")}
    <form class="modal-form" data-form="record" data-kind="${kind}">
      <div class="form-section-label">DATOS DEL CLIENTE</div><div class="form-grid">
        <label class="field span-two"><span>Nombre del cliente / deudor</span><input name="customerName" value="${value("customerName")}" required placeholder="Nombre completo"></label>
        <label class="field"><span>${loan ? "Concepto (opcional)" : "Perfume vendido"}</span><input name="description" value="${value("description")}" ${loan ? "" : "required"} placeholder="${loan ? "Ej. capital de trabajo" : "Marca o nombre del perfume"}"></label>
        ${loan ? "" : `<label class="field"><span>Dónde lo compraste</span><input name="supplier" value="${value("supplier")}" placeholder="Proveedor o tienda"></label>`}
      </div>
      <div class="form-section-label">MONTOS Y CONDICIONES</div><div class="form-grid">
        <label class="field"><span>${loan ? "Monto prestado" : "Costo del perfume"}</span><div class="currency-input"><span>C$</span><input name="capital" value="${value("capital")}" type="number" min="0.01" step="0.01" required placeholder="0.00"></div></label>
        ${loan ? `<label class="field"><span>Nivel de interés</span><select name="interestMethod"><option value="flat" ${value("interestMethod", "flat") === "flat" ? "selected" : ""}>ALTO · interés normal fijo</option><option value="declining" ${value("interestMethod") === "declining" ? "selected" : ""}>BAJO · saldo pendiente, cuota fija</option></select><small>El nivel identifica el método acordado para esta persona.</small></label>
          <label class="field"><span>Tasa mensual acordada</span><div class="suffix-input"><input name="interestRate" value="${value("interestRate", "10")}" type="number" min="0" step="0.01" required><span>% / mes</span></div><small>La tasa se aplica cada mes o a la mitad por quincena.</small></label>
          <label class="field"><span>Plazo de pago</span><div class="suffix-input"><input name="termMonths" value="${value("termMonths", "1")}" type="number" min="1" step="1" required><span>meses</span></div></label>
          <label class="field"><span>Frecuencia de pago</span><select name="frequency"><option value="monthly" ${value("frequency", "monthly") === "monthly" ? "selected" : ""}>Mensual</option><option value="biweekly" ${value("frequency") === "biweekly" ? "selected" : ""}>Quincenal</option></select></label>` :
          `<label class="field"><span>Precio de venta acordado</span><div class="currency-input"><span>C$</span><input name="salePrice" value="${value("salePrice")}" type="number" min="0.01" step="0.01" required placeholder="0.00"></div></label>
          <label class="field span-two"><span>Forma de pago</span><select name="cashSale"><option value="installments" ${cash ? "" : "selected"}>A crédito, en cuotas</option><option value="cash" ${cash ? "selected" : ""}>De contado, pago inmediato</option></select></label>
          ${cash ? `<div class="cash-note span-two">${icon("checkCircle", 16)}<span>El pago completo vence en la fecha y hora de venta.</span></div>` :
          `<label class="field"><span>Plazo de pago</span><div class="suffix-input"><input name="termMonths" value="${value("termMonths", "1")}" type="number" min="1" step="1" required><span>meses</span></div></label>
          <label class="field"><span>Número de cuotas</span><input name="installmentCount" value="${value("installmentCount", "2")}" type="number" min="1" step="1" required><small>La última cuota vence al final del plazo.</small></label>`}`}
        <label class="field span-two"><span>Fecha y hora de inicio</span><input name="createdAt" value="${value("createdAt", toDateTimeLocal(new Date()))}" type="datetime-local" required></label>
      </div>
      <div class="calculation-box"><div class="calculation-title">${icon("sparkle", 16)} Resumen del acuerdo</div>
        <div class="calculation-row"><span>${loan ? "Interés mensual y plazo calculados al guardar" : "Ganancia estimada en la venta"}</span><strong>${loan ? "Se mostrará en el resumen" : "El precio menos el costo"}</strong></div>
        <p class="calculation-note">Las fechas de vencimiento se distribuyen uniformemente desde la fecha de inicio. La última cuota ajusta cualquier diferencia de centavos.</p>
      </div>
      ${state.modalError ? `<div class="inline-message error-message">${icon("alert", 16)}${escapeHtml(state.modalError)}</div>` : ""}
      <div class="modal-actions"><button type="button" class="button button-light" data-action="close">Cancelar</button><button type="submit" class="button button-dark">${icon("check", 17)} Guardar operación</button></div>
    </form>`, true);
}

function renderDetailsModal(record) {
  const remaining = getRemaining(record);
  const paid = getPaidTotal(record);
  const transactions = [...record.transactions].sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  const installments = record.installments.map((installment, index) => {
    const lateInterest = getInstallmentLateInterest(record, installment);
    const balance = getInstallmentBalance(record, installment);
    const isPaid = balance <= 0.01;
    const isLate = !isPaid && new Date(installment.dueAt).getTime() < new Date().setHours(0, 0, 0, 0);
    return `<div class="installment-row"><span class="installment-number ${isPaid ? "completed" : ""}">${isPaid ? icon("check", 14) : String(index + 1).padStart(2, "0")}</span>
      <div class="installment-info"><strong>Cuota ${index + 1}</strong><span>Vence ${dateTime(installment.dueAt)}</span></div>
      <div class="installment-amount"><strong>${money(installment.amount)}</strong><span>${isPaid ? "Pagada" : `Pendiente ${money(balance)}`}</span>${lateInterest > 0.01 ? `<small>Mora: ${money(lateInterest)}</small>` : ""}</div>
      ${isLate ? `<span class="status-badge overdue small-status">${icon("alert", 12)} Fuera de periodo</span>` : ""}
      ${isPaid ? `<span class="status-badge paid small-status">${icon("checkCircle", 12)} Completa</span>` : ""}
    </div>`;
  }).join("");
  const history = transactions.length ? `<div class="transaction-list">${transactions.map((transaction) => {
    const timing = getPaymentTiming(transaction, record.installments);
    const installmentNumber = record.installments.findIndex((item) => item.id === transaction.installmentId) + 1;
    const timingText = timing === "late" ? "Fuera de periodo" : timing === "early" ? "Anticipado" : "En fecha";
    return `<div class="transaction-row"><span class="transaction-icon">${icon("down", 16)}</span><div><strong>Abono a cuota ${installmentNumber}</strong><span>${dateTime(transaction.paidAt)}${transaction.lateInterestPaid ? ` · Mora ${money(transaction.lateInterestPaid)}` : ""}</span></div><strong class="transaction-amount">${money(transaction.amount)}</strong><span class="timing-label ${timing === "on-time" ? "" : timing}">${timingText}</span></div>`;
  }).join("")}</div>` : `<div class="empty-history">Todavía no se registran abonos.</div>`;
  return modalFrame(`${modalHeading(record.kind, "DETALLE DE OPERACIÓN", escapeHtml(record.customerName), `${escapeHtml(record.description || "Préstamo")} · ${record.kind === "perfume" ? "Venta de perfume" : "Préstamo"}`)}
    <div class="detail-summary"><div><span>Capital</span><strong>${money(record.capital)}</strong></div><div><span>Ganancia proyectada</span><strong class="${getProjectedProfit(record) < 0 ? "negative-amount" : "positive-amount"}">${money(getProjectedProfit(record))}</strong></div><div><span>Pagado</span><strong>${money(paid)}</strong></div><div><span>Saldo pendiente</span><strong>${money(remaining)}</strong></div></div>
    <div class="detail-meta"><span>${icon("calendar", 15)} Inicio: ${dateTime(record.createdAt)}</span>${record.kind === "perfume" && record.supplier ? `<span>${icon("box", 15)} Proveedor: ${escapeHtml(record.supplier)}</span>` : ""}${record.kind === "loan" ? `<span>${icon("trend", 15)} Nivel ${getInterestLevel(record).toUpperCase()} · ${record.interestRate}% mensual · ${record.termMonths} ${record.termMonths === 1 ? "mes" : "meses"}</span>` : ""}</div>
    <div class="detail-section"><div class="detail-section-head"><div><h3>Plan de cuotas</h3><p>${record.installments.length} cuotas · vencimientos acordados</p></div>${remaining > 0.01 ? `<button class="button button-dark button-small" data-action="payment" data-id="${escapeHtml(record.id)}">${icon("plus", 15)} Registrar abono</button>` : ""}</div><div class="installment-list">${installments}</div></div>
    <div class="detail-section history-section"><div class="detail-section-head"><div><h3>Historial de abonos</h3><p>Fechas y montos recibidos</p></div></div>${history}</div>
    <div class="detail-footer">${statusBadge(getRecordStatus(record))}<span>Ganancia estimada: ${money(getProjectedProfit(record))}</span></div>`, true);
}

function paymentDraft(record) {
  const paidAt = state.modal?.draft?.paidAt || toDateTimeLocal(new Date());
  const effective = new Date(paidAt);
  const paymentDate = Number.isNaN(effective.getTime()) ? new Date() : effective;
  const available = record.installments.filter((item) => getInstallmentBalance(record, item, paymentDate) > 0.01);
  const selectedId = state.modal?.draft?.installmentId || available[0]?.id || "";
  const selected = available.find((item) => item.id === selectedId);
  const amount = state.modal?.draft?.amount ?? (selected ? String(getInstallmentBalance(record, selected, paymentDate)) : "");
  const outstanding = selected ? getInstallmentBalance(record, selected, paymentDate) : 0;
  const lateInterest = selected ? getInstallmentLateInterest(record, selected, paymentDate) : 0;
  return { paidAt, available, selectedId, selected, amount, outstanding, lateInterest };
}

function renderPaymentModal(record) {
  const draft = paymentDraft(record);
  const options = draft.available.map((installment) => {
    const number = record.installments.findIndex((item) => item.id === installment.id) + 1;
    return `<option value="${escapeHtml(installment.id)}" ${installment.id === draft.selectedId ? "selected" : ""}>Cuota ${number} · pendiente ${money(getInstallmentBalance(record, installment, new Date(draft.paidAt)))} · vence ${dateOnly(installment.dueAt)}</option>`;
  }).join("");
  return modalFrame(`${modalHeading("payment", "ENTRADA DE DINERO", "Registrar abono", `${escapeHtml(record.customerName)} · ${escapeHtml(record.description || "Préstamo")}`)}
    <form class="modal-form payment-form" data-form="payment" data-id="${escapeHtml(record.id)}">
      <label class="field"><span>Aplicar a la cuota</span><select name="installmentId" required ${draft.available.length ? "" : "disabled"}>${options}</select></label>
      <div class="form-grid">
        <label class="field"><span>Monto recibido</span><div class="currency-input"><span>C$</span><input name="amount" value="${escapeHtml(draft.amount)}" type="number" min="0.01" max="${draft.outstanding}" step="0.01" required></div><small>Saldo de esta cuota: ${money(draft.outstanding)}${draft.lateInterest > 0.01 ? ` (incluye mora ${money(draft.lateInterest)})` : ""}</small></label>
        <label class="field"><span>Fecha y hora del pago</span><input name="paidAt" value="${escapeHtml(draft.paidAt)}" type="datetime-local" required></label>
      </div>
      <div class="payment-reminder">${icon("clock", 17)}<span>${record.kind === "loan" ? "La mora se calcula proporcionalmente por día desde el día siguiente al vencimiento, según el nivel acordado." : "Si el abono se registra después del vencimiento, quedará marcado como Fuera de periodo."}</span></div>
      ${state.modalError ? `<div class="inline-message error-message">${icon("alert", 16)}${escapeHtml(state.modalError)}</div>` : ""}
      <div class="modal-actions"><button type="button" class="button button-light" data-action="close">Cancelar</button><button type="submit" class="button button-dark" ${draft.available.length ? "" : "disabled"}>${icon("check", 17)} Confirmar abono</button></div>
    </form>`);
}

function renderModal() {
  if (!state.modal) return "";
  if (state.modal.type === "record") return renderRecordModal();
  if (state.modal.type === "details") return renderDetailsModal(state.modal.record);
  return renderPaymentModal(state.modal.record);
}

function render() {
  if (!isFirebaseConfigured || !auth || !db) {
    root.innerHTML = setupScreen();
  } else if (!state.authReady) {
    root.innerHTML = `<div class="loading-screen">${icon("clock", 24)}<span>Preparando tu cartera...</span></div>`;
  } else if (!state.user) {
    root.innerHTML = authScreen();
  } else {
    root.innerHTML = dashboard();
  }
}

function authMessage(error) {
  const messages = {
    "auth/invalid-email": "Escribe un correo electrónico válido.",
    "auth/invalid-credential": "El correo o la contraseña no son correctos.",
    "auth/email-already-in-use": "Ya existe una cuenta con ese correo.",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/too-many-requests": "Hubo demasiados intentos. Espera un momento y vuelve a intentar.",
    "auth/network-request-failed": "No se pudo conectar. Revisa tu conexión a internet.",
    "auth/operation-not-allowed": "Activa el método Correo electrónico/contraseña en Firebase Authentication.",
  };
  return messages[error?.code] || error?.message || "No se pudo completar el acceso. Intenta de nuevo.";
}

function startWatchingRecords(user) {
  if (state.unsubscribe) state.unsubscribe();
  if (state.loadTimeout) window.clearTimeout(state.loadTimeout);
  state.records = [];
  state.recordsLoading = true;
  state.loadError = "";
  render();
  state.loadTimeout = window.setTimeout(() => {
    state.recordsLoading = false;
    state.loadError = "La conexión con Firebase está tardando más de lo esperado. Revisa tu conexión a internet e intenta de nuevo.";
    render();
  }, 15000);
  state.unsubscribe = watchRecords(
    db,
    user.uid,
    (records, fromCache) => {
      state.records = records;
      if (!fromCache || records.length > 0) {
        window.clearTimeout(state.loadTimeout);
        state.recordsLoading = false;
        state.loadError = "";
      }
      render();
    },
    (error) => {
      window.clearTimeout(state.loadTimeout);
      state.loadError = error.message || "Error al leer los registros en Firebase.";
      state.recordsLoading = false;
      render();
    },
  );
}

function closeModal() {
  state.modal = null;
  state.modalError = "";
  render();
}

function readFormValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function saveDraft(form) {
  if (state.modal?.type === "record" || state.modal?.type === "payment") {
    state.modal.draft = { ...state.modal.draft, ...readFormValues(form) };
  }
}

function setModalError(message) {
  state.modalError = message;
  render();
}

async function submitRecord(form) {
  const values = readFormValues(form);
  state.modal.draft = values;
  const kind = form.dataset.kind;
  const cash = kind === "perfume" && values.cashSale === "cash";
  const principal = Number(values.capital);
  const term = cash ? 0 : Number(values.termMonths);
  const startDate = new Date(values.createdAt);
  const frequency = values.frequency || "monthly";
  const interestMethod = values.interestMethod || "flat";
  let totalDue;
  let installments;

  if (!Number.isFinite(principal) || principal <= 0) {
    setModalError("Ingresa un capital válido y mayor que cero.");
    return;
  }
  if (Number.isNaN(startDate.getTime())) {
    setModalError("Ingresa una fecha y hora válidas.");
    return;
  }
  try {
    if (kind === "loan") {
      const rate = Number(values.interestRate);
      const schedule = createLoanSchedule(principal, rate, term, frequency, interestMethod, startDate);
      totalDue = schedule.totalDue;
      installments = schedule.installments;
    } else {
      totalDue = Number(values.salePrice);
      if (!Number.isFinite(totalDue) || totalDue <= 0) {
        setModalError("El precio de venta debe ser mayor que cero.");
        return;
      }
      const count = cash ? 1 : Number(values.installmentCount);
      installments = createInstallments(roundMoney(totalDue), count, startDate, term);
    }

    await createRecord(db, state.user.uid, {
      kind,
      customerName: values.customerName.trim(),
      description: (values.description || "").trim(),
      supplier: (values.supplier || "").trim(),
      capital: roundMoney(principal),
      totalDue: roundMoney(totalDue),
      interestRate: kind === "loan" ? Number(values.interestRate) : 0,
      ...(kind === "loan" ? { interestMethod } : {}),
      termMonths: term,
      frequency: kind === "loan" ? frequency : "custom",
      createdAt: startDate.toISOString(),
      installments,
      transactions: [],
    });
    state.modal = null;
    state.modalError = "";
    state.actionError = "";
    render();
  } catch (error) {
    setModalError(error instanceof Error ? error.message : "No se pudo guardar el registro.");
  }
}

async function submitPayment(form) {
  const values = readFormValues(form);
  state.modal.draft = values;
  const record = state.modal.record;
  const date = new Date(values.paidAt);
  const available = record.installments.filter((item) =>
    getInstallmentBalance(record, item, Number.isNaN(date.getTime()) ? new Date() : date) > 0.01,
  );
  const installment = available.find((item) => item.id === values.installmentId);
  const amount = Number(values.amount);
  const outstanding = installment && !Number.isNaN(date.getTime())
    ? getInstallmentBalance(record, installment, date)
    : 0;
  if (!installment) {
    setModalError("Selecciona una cuota pendiente.");
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding + 0.01) {
    setModalError(`El abono debe ser mayor que cero y no superar ${money(outstanding)}.`);
    return;
  }
  if (Number.isNaN(date.getTime())) {
    setModalError("Ingresa una fecha y hora válidas.");
    return;
  }
  try {
    await registerPayment(db, state.user.uid, record.id, installment.id, amount, date.toISOString());
    state.modal = null;
    state.modalError = "";
    state.actionError = "";
    render();
  } catch (error) {
    setModalError(error instanceof Error ? error.message : "No se pudo registrar el abono.");
  }
}

root.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "backdrop" && event.target !== target) return;
  if (action === "backdrop" || action === "close") return closeModal();
  if (action === "screen") {
    state.screen = target.dataset.screen;
    return render();
  }
  if (action === "new") {
    state.modalError = "";
    state.modal = { type: "record", kind: target.dataset.kind, draft: {} };
    return render();
  }
  if (action === "details") {
    const record = state.records.find((item) => item.id === target.dataset.id);
    if (record) {
      state.modalError = "";
      state.modal = { type: "details", record };
      render();
    }
    return;
  }
  if (action === "payment") {
    const record = state.records.find((item) => item.id === target.dataset.id) ||
      state.modal?.record;
    if (record) {
      state.modalError = "";
      state.modal = { type: "payment", record, draft: {} };
      render();
    }
    return;
  }
  if (action === "dismiss") {
    state.actionError = "";
    return render();
  }
  if (action === "retry") {
    if (state.user) startWatchingRecords(state.user);
    return;
  }
  if (action === "switch-auth") {
    state.authMode = state.authMode === "login" ? "register" : "login";
    state.modalError = "";
    return render();
  }
  if (action === "forgot") {
    const email = root.querySelector('[data-form="auth"] [name="email"]')?.value.trim();
    if (!email) {
      state.modalError = "Escribe tu correo para enviarte el enlace de recuperación.";
      return render();
    }
    try {
      await sendPasswordResetEmail(auth, email);
      state.modalError = "Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.";
    } catch (error) {
      state.modalError = authMessage(error);
    }
    return render();
  }
  if (action === "logout") {
    try {
      await signOut(auth);
    } catch (error) {
      state.actionError = authMessage(error);
      render();
    }
  }
});

root.addEventListener("input", (event) => {
  const form = event.target.closest("form[data-form]");
  if (form && (form.dataset.form === "record" || form.dataset.form === "payment")) saveDraft(form);
});

root.addEventListener("change", (event) => {
  const form = event.target.closest("form[data-form]");
  if (form && (form.dataset.form === "record" || form.dataset.form === "payment")) {
    saveDraft(form);
    if (event.target.name === "cashSale") return render();
    if (event.target.name === "installmentId") {
      const record = state.modal.record;
      const date = new Date(form.elements.paidAt.value);
      const installment = record.installments.find((item) => item.id === event.target.value);
      if (installment) state.modal.draft.amount = String(getInstallmentBalance(record, installment, Number.isNaN(date.getTime()) ? new Date() : date));
      return render();
    }
  }
  if (event.target.name === "period") {
    state.period = event.target.value;
    return render();
  }
  if (event.target.name === "rangeStart") {
    state.rangeStart = event.target.value;
    return render();
  }
  if (event.target.name === "rangeEnd") {
    state.rangeEnd = event.target.value;
    return render();
  }
});

root.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  if (form.dataset.form === "auth") {
    state.modalError = "";
    const values = readFormValues(form);
    try {
      if (state.authMode === "register") {
        const credential = await createUserWithEmailAndPassword(auth, values.email.trim(), values.password);
        if (values.name?.trim()) await updateProfile(credential.user, { displayName: values.name.trim() });
      } else {
        await signInWithEmailAndPassword(auth, values.email.trim(), values.password);
      }
    } catch (error) {
      state.modalError = authMessage(error);
      render();
    }
  } else if (form.dataset.form === "record") {
    await submitRecord(form);
  } else if (form.dataset.form === "payment") {
    await submitPayment(form);
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.modal) closeModal();
});

render();
if (isFirebaseConfigured && auth) {
  onAuthStateChanged(
    auth,
    (user) => {
      state.user = user;
      state.authReady = true;
      state.authError = "";
      if (user) startWatchingRecords(user);
      else {
        if (state.unsubscribe) state.unsubscribe();
        if (state.loadTimeout) window.clearTimeout(state.loadTimeout);
        state.records = [];
      }
      render();
    },
    () => {
      state.authError = "No se pudo verificar la sesión. Recarga la página e intenta nuevamente.";
      state.authReady = true;
      render();
    },
  );
}
