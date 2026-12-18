import { signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { auth } from "./firebase.js";
import { subscribeRecords } from "./records.js";
import { calculateMoneyBalances, currency } from "./financials.js";
import { calculateLate } from "./payments.js";

const navItems = [
  ["dashboard", "Dashboard"],
  ["sales", "Ventas"],
  ["loans", "Préstamos"],
  ["payments", "Pagos"],
  ["expenses", "Gastos"],
  ["finances", "Dinero usable"],
  ["debts", "Deudas"],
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
    ventas: records.filter((record) => record.type === "sale"),
    prestamos: records.filter((record) => record.type === "loan"),
    pagos: records.filter((record) => record.type === "payment"),
    gastos: records.filter((record) => record.type === "expense"),
  };
}

function calculateDashboard(records) {
  const data = normalizeRecords(records);

  const activeSales = data.ventas.filter((sale) => sale.status !== "cancelled");
  const salesRevenue = activeSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const salesProfit = activeSales.reduce((sum, sale) => sum + Number(sale.netProfit ?? sale.profit ?? 0), 0);
  const salesReceivable = activeSales.reduce((sum, sale) => sum + Number(sale.balance || 0), 0);
  const loanCapital = data.prestamos.reduce((sum, loan) => sum + Number(loan.principal || 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const balance = data.prestamos.reduce(
    (sum, loan) => sum + Number(loan.balance || 0) + calculateLate(loan, today),
    0,
  );
  const interestOutstanding = data.prestamos.reduce((sum, loan) => sum + Number(loan.interestBalance || 0), 0);
  const debts = records.filter((record) => record.type === "debt")
    .reduce((sum, debt) => sum + Number(debt.balance || 0), 0);
  const money = calculateMoneyBalances(records);
  const capitalRecovered = data.pagos.reduce((sum, payment) => sum + Number(payment.capitalApplied || 0), 0);
  const expenseTotal = data.gastos.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const interestCollected = data.pagos.reduce((sum, payment) => sum + Number(payment.interestApplied || 0), 0);
  const activeLoans = data.prestamos.filter((loan) => Number(loan.balance || 0) > 0).length;
  const now = Date.now();
  const overdueLoans = data.prestamos.filter((loan) => {
    if (Number(loan.balance || 0) <= 0) return false;
    const due = loan.dueDate?.toMillis ? loan.dueDate.toMillis() : new Date(loan.dueDate || 0).getTime();
    return due && due < now;
  }).length;

  return {
    salesProfit,
    salesCount: activeSales.length,
    salesReceivable,
    loanCapital,
    salesRevenue,
    interestCollected,
    balance,
    interestOutstanding,
    debts,
    money,
    netWorth: money.cash + money.transfer + salesReceivable + balance + interestOutstanding - debts,
    activeLoans,
    overdueLoans,
    capitalRecovered,
    expenseTotal,
  };
}

export function renderDashboard(app, user) {
  const name = user.displayName || user.email;
  let latestRecords = [];

  function renderDashboardData(records) {
    const totals = calculateDashboard(records);
    const metricGrid = document.querySelector("#metric-grid");
    const chartGrid = document.querySelector(".chart-grid");
    if (!metricGrid || !chartGrid) return;

    metricGrid.innerHTML = [
      metric("Ventas registradas", totals.salesCount),
      metric("Total vendido", currency.format(totals.salesRevenue)),
      metric("Ganancia neta en ventas", currency.format(totals.salesProfit)),
      metric("Ventas pendientes de cobro", currency.format(totals.salesReceivable)),
      metric("Dinero prestado", currency.format(totals.loanCapital)),
      metric("Préstamos + rédito pendiente", currency.format(totals.balance + totals.interestOutstanding)),
      metric("Capital recuperado", currency.format(totals.capitalRecovered)),
      metric("Intereses cobrados", currency.format(totals.interestCollected)),
      metric("Efectivo usable", currency.format(totals.money.cash)),
      metric("Débito / transferencia usable", currency.format(totals.money.transfer)),
      metric("Deudas pendientes", currency.format(totals.debts)),
      metric("Patrimonio neto estimado", currency.format(totals.netWorth)),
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
    chartGrid.innerHTML = `
      <section class="panel"><h2>Ventas por mes</h2>${months.length ? `<div class="bar-chart">${months.map((month) => `<div class="bar-column"><div class="bar-value" style="height:${Math.max(4, ((salesByMonth[month] || 0) / maxSales) * 180)}px" title="${currency.format(salesByMonth[month] || 0)}"></div><span>${month.slice(5) || month}</span></div>`).join("")}</div>` : `<div class="chart-empty">Esperando ventas reales.</div>`}</section>
      <section class="panel"><h2>Ingresos y egresos</h2>${months.length ? `<div class="bar-chart">${months.map((month) => `<div class="bar-column"><div class="bar-value" style="height:${Math.max(4, ((salesByMonth[month] || 0) / maxSales) * 180)}px" title="Ingresos: ${currency.format(salesByMonth[month] || 0)}"></div><div class="bar-value expense" style="height:${Math.max(4, ((expenseByMonth[month] || 0) / maxExpense) * 180)}px" title="Egresos: ${currency.format(expenseByMonth[month] || 0)}"></div><span>${month.slice(5) || month}</span></div>`).join("")}</div>` : `<div class="chart-empty">Esperando movimientos reales.</div>`}</section>
    `;
  }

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
            ${Array.from({ length: 14 }, () => metric("Cargando...", "0")).join("")}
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

      if (button.dataset.section === "sales") {
        document.querySelector(".dashboard-header h1").textContent = "Ventas";
        document.querySelector(".dashboard-header p").textContent = "Pedidos, ventas y cobros";
        const { renderSales } = await import("./sales.js");
        renderSales(document.querySelector("#dashboard-content"), user.uid);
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
      } else if (button.dataset.section === "finances") {
        document.querySelector(".dashboard-header h1").textContent = "Dinero usable";
        document.querySelector(".dashboard-header p").textContent = "Saldos disponibles y patrimonio";
        const { renderFinance } = await import("./finance.js");
        renderFinance(document.querySelector("#dashboard-content"), user.uid);
      } else if (button.dataset.section === "debts") {
        document.querySelector(".dashboard-header h1").textContent = "Deudas";
        document.querySelector(".dashboard-header p").textContent = "Obligaciones, pagos y proyección";
        const { renderDebts } = await import("./debts.js");
        renderDebts(document.querySelector("#dashboard-content"), user.uid);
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
        renderDashboardData(latestRecords);
      }
    });
  });

  subscribeRecords(
    user.uid,
    (records) => {
      latestRecords = records;
      renderDashboardData(records);
    },
    (error) => {
      document.querySelector("#dashboard-content").insertAdjacentHTML(
        "afterbegin",
        `<p class="auth-message error">No fue posible leer Firestore: ${error.message}</p>`,
      );
    },
  );
}
