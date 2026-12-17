import { signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { auth } from "./firebase.js";
import { subscribeRecords } from "./records.js";

const currency = new Intl.NumberFormat("es-NI", {
  style: "currency",
  currency: "NIO",
  maximumFractionDigits: 2,
});

const navItems = [
  ["dashboard", "Dashboard"],
  ["inventory", "Inventario"],
  ["sales", "Ventas"],
  ["clients", "Clientes"],
  ["loans", "Préstamos"],
  ["payments", "Pagos"],
  ["expenses", "Gastos"],
  ["reports", "Reportes"],
];

function metric(label, value, detail = "") {
  return `
    <article class="metric-card">
      <div class="metric-card__label">${label}</div>
      <div class="metric-card__value">${value}</div>
      ${detail ? `<div class="metric-card__detail">${detail}</div>` : ""}
    </article>
  `;
}

function normalizeRecords(records) {
  return {
    perfumes: records.filter((record) => record.type === "perfume"),
    ventas: records.filter((record) => record.type === "sale"),
    prestamos: records.filter((record) => record.type === "loan"),
    pagos: records.filter((record) => record.type === "payment"),
    gastos: records.filter((record) => record.type === "expense"),
  };
}

function calculateDashboard(records) {
  const data = normalizeRecords(records);

  const perfumeValue = data.perfumes.reduce(
    (sum, perfume) => sum + Number(perfume.quantityAvailable || 0) * Number(perfume.salePrice || 0),
    0,
  );
  const invested = data.perfumes.reduce(
    (sum, perfume) => sum + Number(perfume.quantityPurchased || perfume.quantity || 0) * Number(perfume.purchasePrice || 0),
    0,
  );
  const salesRevenue = data.ventas.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const salesProfit = data.ventas.reduce((sum, sale) => sum + Number(sale.profit || 0), 0);
  const loanCapital = data.prestamos.reduce((sum, loan) => sum + Number(loan.principal || 0), 0);
  const balance = data.prestamos.reduce(
    (sum, loan) => sum + Number(loan.balance || 0) + Number(loan.lateBalance || 0),
    0,
  );
  const capitalRecovered = data.pagos.reduce((sum, payment) => sum + Number(payment.capitalApplied || 0), 0);
  const expenseTotal = data.gastos.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const interestCollected = data.pagos.reduce((sum, payment) => sum + Number(payment.interestApplied || 0), 0);
  const availableUnits = data.perfumes.reduce(
    (sum, perfume) => sum + Number(perfume.quantityAvailable || 0),
    0,
  );
  const activeLoans = data.prestamos.filter((loan) => Number(loan.balance || 0) > 0).length;
  const now = Date.now();
  const overdueLoans = data.prestamos.filter((loan) => {
    if (Number(loan.balance || 0) <= 0) return false;
    const due = loan.dueDate?.toMillis ? loan.dueDate.toMillis() : new Date(loan.dueDate || 0).getTime();
    return due && due < now;
  }).length;

  return {
    invested,
    perfumeValue,
    salesProfit,
    availableUnits,
    loanCapital,
    salesRevenue,
    interestCollected,
    balance,
    activeLoans,
    overdueLoans,
    capitalRecovered,
    expenseTotal,
  };
}

export function renderDashboard(app, user) {
  const name = user.displayName || user.email;

  app.innerHTML = `
    <main class="dashboard-layout">
      <aside id="sidebar" class="sidebar">
        <div class="sidebar-brand">
          <span class="sidebar-brand__mark">AC</span>
          <span>AROMA Y CARTERA</span>
        </div>

        <nav aria-label="Navegación principal">
          <ul class="nav-list">
            ${navItems.map(([id, label], index) => `
              <li>
                <button class="nav-button${index === 0 ? " active" : ""}" type="button" data-section="${id}">
                  ${label}
                </button>
              </li>
            `).join("")}
          </ul>
        </nav>

        <div class="sidebar-footer">
          <p class="sidebar-user">${name}</p>
          <button id="logout-button" class="button button-danger" type="button" style="width: 100%">Cerrar sesión</button>
        </div>
      </aside>

      <section class="dashboard-main">
        <header class="dashboard-header">
          <div>
            <h1>Dashboard</h1>
            <p>Resumen actualizado desde Firestore</p>
          </div>
          <button id="mobile-menu" class="button button-secondary mobile-menu-button" type="button">Menú</button>
        </header>

        <div id="dashboard-content" class="dashboard-content">
          <div class="metric-grid" id="metric-grid">
            ${[
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
              ["Cargando...", "0"],
            ].map(([label, value]) => metric(label, value)).join("")}
          </div>

          <div class="chart-grid">
            <section class="panel">
              <h2>Ventas por mes</h2>
              <div class="chart-empty">Esperando registros reales.</div>
            </section>
            <section class="panel">
              <h2>Ingresos y egresos</h2>
              <div class="chart-empty">Esperando movimientos reales.</div>
            </section>
          </div>
        </div>
      </section>
    </main>
  `;

  document.querySelector("#mobile-menu").addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
  });

  document.querySelector("#logout-button").addEventListener("click", () => signOut(auth));

  document.querySelectorAll(".nav-button").forEach((button) => {
    button.addEventListener("click", async () => {
      document.querySelectorAll(".nav-button").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      document.querySelector("#sidebar").classList.remove("open");

      if (button.dataset.section === "inventory") {
        document.querySelector(".dashboard-header h1").textContent = "Inventario";
        document.querySelector(".dashboard-header p").textContent = "Perfumes, lotes y existencias";
        const { renderInventory } = await import("./inventory.js");
        renderInventory(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "sales") {
        document.querySelector(".dashboard-header h1").textContent = "Ventas";
        document.querySelector(".dashboard-header p").textContent = "Historial y registro de ventas";
        const { renderSales } = await import("./sales.js");
        renderSales(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "clients") {
        document.querySelector(".dashboard-header h1").textContent = "Clientes";
        document.querySelector(".dashboard-header p").textContent = "Personas y historial de operaciones";
        const { renderClients } = await import("./clients.js");
        renderClients(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "loans") {
        document.querySelector(".dashboard-header h1").textContent = "Préstamos";
        document.querySelector(".dashboard-header p").textContent = "Capital, intereses y amortización";
        const { renderLoans } = await import("./loans.js");
        renderLoans(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "payments") {
        document.querySelector(".dashboard-header h1").textContent = "Pagos";
        document.querySelector(".dashboard-header p").textContent = "Abonos, mora e historial";
        const { renderPayments } = await import("./payments.js");
        renderPayments(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "expenses") {
        document.querySelector(".dashboard-header h1").textContent = "Gastos";
        document.querySelector(".dashboard-header p").textContent = "Egresos y movimientos";
        const { renderExpenses } = await import("./expenses.js");
        renderExpenses(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "reports") {
        document.querySelector(".dashboard-header h1").textContent = "Reportes";
        document.querySelector(".dashboard-header p").textContent = "Consultas, exportación e impresión";
        const { renderReports } = await import("./reports.js");
        renderReports(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section !== "dashboard") {
        document.querySelector(".dashboard-header h1").textContent = button.textContent.trim();
        document.querySelector(".dashboard-header p").textContent =
          "Este módulo se habilitará en la siguiente etapa.";
      } else {
        document.querySelector(".dashboard-header h1").textContent = "Dashboard";
        document.querySelector(".dashboard-header p").textContent = "Resumen actualizado desde Firestore";
        document.querySelector("#dashboard-content").innerHTML = `
          <div class="metric-grid" id="metric-grid"></div>
          <div class="chart-grid">
            <section class="panel"><h2>Ventas por mes</h2><div class="chart-empty">Esperando registros reales.</div></section>
            <section class="panel"><h2>Ingresos y egresos</h2><div class="chart-empty">Esperando movimientos reales.</div></section>
          </div>
        `;
      }
    });
  });

  subscribeRecords(
    user.uid,
    (records) => {
      const totals = calculateDashboard(records);
      const metricGrid = document.querySelector("#metric-grid");
      if (!metricGrid) return;
      metricGrid.innerHTML = [
        metric("Invertido en perfumes", currency.format(totals.invested)),
        metric("Valor disponible", currency.format(totals.perfumeValue)),
        metric("Ganancia de ventas", currency.format(totals.salesProfit)),
        metric("Unidades en inventario", totals.availableUnits),
        metric("Dinero prestado", currency.format(totals.loanCapital)),
        metric("Capital recuperado", currency.format(totals.capitalRecovered)),
        metric("Intereses cobrados", currency.format(totals.interestCollected)),
        metric("Dinero pendiente", currency.format(totals.balance)),
        metric("Préstamos activos", totals.activeLoans),
        metric("Préstamos vencidos", totals.overdueLoans),
      ].join("");
      const salesByMonth = {};
      records.filter((record) => record.type === "sale" && record.status !== "cancelled").forEach((sale) => {
        const key = String(sale.date || "").slice(0, 7) || "Sin fecha";
        salesByMonth[key] = (salesByMonth[key] || 0) + Number(sale.total || 0);
      });
      const expenseByMonth = {};
      records.filter((record) => record.type === "expense").forEach((expense) => {
        const key = String(expense.date || "").slice(0, 7) || "Sin fecha";
        expenseByMonth[key] = (expenseByMonth[key] || 0) + Number(expense.amount || 0);
      });
      const months = [...new Set([...Object.keys(salesByMonth), ...Object.keys(expenseByMonth)])].sort().slice(-12);
      const maxSales = Math.max(1, ...months.map((month) => salesByMonth[month] || 0));
      const maxExpense = Math.max(1, ...months.map((month) => expenseByMonth[month] || 0));
      const chartGrid = document.querySelector(".chart-grid");
      if (chartGrid) {
        chartGrid.innerHTML = `
          <section class="panel"><h2>Ventas por mes</h2>${months.length ? `<div class="bar-chart">${months.map((month) => `<div class="bar-column"><div class="bar-value" style="height:${Math.max(4, ((salesByMonth[month] || 0) / maxSales) * 180)}px" title="${currency.format(salesByMonth[month] || 0)}"></div><span>${month.slice(5) || month}</span></div>`).join("")}</div>` : `<div class="chart-empty">Esperando ventas reales.</div>`}</section>
          <section class="panel"><h2>Ingresos y egresos</h2>${months.length ? `<div class="bar-chart">${months.map((month) => `<div class="bar-column"><div class="bar-value" style="height:${Math.max(4, ((salesByMonth[month] || 0) / maxSales) * 180)}px" title="Ingresos: ${currency.format(salesByMonth[month] || 0)}"></div><div class="bar-value expense" style="height:${Math.max(4, ((expenseByMonth[month] || 0) / maxExpense) * 180)}px" title="Egresos: ${currency.format(expenseByMonth[month] || 0)}"></div><span>${month.slice(5) || month}</span></div>`).join("")}</div>` : `<div class="chart-empty">Esperando movimientos reales.</div>`}</section>
        `;
      }
    },
    (error) => {
      document.querySelector("#dashboard-content").insertAdjacentHTML(
        "afterbegin",
        `<p class="auth-message error">No fue posible leer Firestore: ${error.message}</p>`,
      );
    },
  );
}
