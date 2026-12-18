import { createRecord, subscribeRecords, updateRecord } from "./records.js";
import { calculateMoneyBalances, currency, escapeHtml } from "./financials.js";
import { calculateLate } from "./payments.js";

export function renderFinance(container, userId) {
  let records = [];
  container.innerHTML = `
    <div id="finance-summary" class="metric-grid"></div>
    <section class="panel finance-settings">
      <h2>Configurar dinero usable</h2>
      <p class="finance-help">Ingresa tus saldos actuales al comenzar. Los cobros, gastos, préstamos entregados y pagos de deudas registrados después ajustarán estos saldos automáticamente.</p>
      <form id="finance-form" class="form-grid">
        <div class="field"><label>Efectivo base</label><input name="cashBalance" type="number" min="0" step="0.01" required value="0" /></div>
        <div class="field"><label>Tarjeta de débito / transferencia base</label><input name="transferBalance" type="number" min="0" step="0.01" required value="0" /></div>
        <div class="modal-actions wide"><button class="button button-primary" type="submit">Guardar saldos base</button></div>
      </form>
    </section>
  `;
  const form = container.querySelector("#finance-form");
  const summary = container.querySelector("#finance-summary");

  function render() {
    const balances = calculateMoneyBalances(records);
    const salesReceivable = records.filter((record) => record.type === "sale" && record.status !== "cancelled")
      .reduce((sum, sale) => sum + Number(sale.balance || 0), 0);
    const today = new Date().toISOString().slice(0, 10);
    const loanPrincipal = records.filter((record) => record.type === "loan")
      .reduce((sum, loan) => sum + Number(loan.balance || 0) + Number(loan.interestBalance || 0) + calculateLate(loan, today), 0);
    const debtBalance = records.filter((record) => record.type === "debt")
      .reduce((sum, debt) => sum + Number(debt.balance || 0), 0);
    const gross = balances.cash + balances.transfer + salesReceivable + loanPrincipal;
    summary.innerHTML = `
      <article class="metric-card"><div class="metric-card__label">Efectivo usable</div><div class="metric-card__value">${currency.format(balances.cash)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Débito / transferencia usable</div><div class="metric-card__value">${currency.format(balances.transfer)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Ventas pendientes de cobro</div><div class="metric-card__value">${currency.format(salesReceivable)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Préstamos + rédito por cobrar</div><div class="metric-card__value">${currency.format(loanPrincipal)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Patrimonio antes de deudas</div><div class="metric-card__value">${currency.format(gross)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Patrimonio después de deudas</div><div class="metric-card__value">${currency.format(gross - debtBalance)}</div><div class="metric-card__detail">Deudas registradas: ${currency.format(debtBalance)}</div></article>
    `;
    const settings = records.find((record) => record.type === "financeSettings");
    if (settings) {
      form.cashBalance.value = Number(settings.cashBalance || 0);
      form.transferBalance.value = Number(settings.transferBalance || 0);
    }
  }

  subscribeRecords(userId, (items) => {
    records = items;
    render();
  }, (error) => {
    summary.innerHTML = `<p class="auth-message error">No fue posible cargar los saldos: ${escapeHtml(error.message)}</p>`;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = {
      cashBalance: Number(form.cashBalance.value),
      transferBalance: Number(form.transferBalance.value),
    };
    const existing = records.find((record) => record.type === "financeSettings");
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      if (existing) await updateRecord(userId, existing.id, data);
      else await createRecord(userId, { type: "financeSettings", ...data, effectiveFrom: new Date().toISOString() });
    } catch (error) {
      alert(`No fue posible guardar los saldos: ${error.message}`);
    } finally {
      button.disabled = false;
    }
  });
}
