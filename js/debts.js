import { createRecord, subscribeRecords, recordDocument, runTransaction } from "./records.js";
import { db } from "./firebase.js";
import { calculateMoneyBalances, currency, escapeHtml, allocationFieldsHtml, bindAllocationFields, readAllocations } from "./financials.js";
import { calculateLate } from "./payments.js";

function scheduledReceipts(records, date) {
  let total = 0;
  records.forEach((record) => {
    if (record.type === "loan" || (record.type === "sale" && record.status !== "cancelled" && Number(record.installmentCount || 1) > 1)) {
      (record.schedule || []).forEach((row) => {
        if (row.dueDate <= date) total += Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
      });
    }
  });
  return total;
}

export function renderDebts(container, userId) {
  let records = [];
  container.innerHTML = `
    <section class="panel debt-projection">
      <h2>Patrimonio y proyección</h2>
      <div id="debt-summary" class="metric-grid"></div>
      <div class="field debt-date"><label for="projection-date">Proyectar hasta</label><input id="projection-date" type="date" value="${new Date().toISOString().slice(0, 10)}" /></div>
      <div class="field debt-date"><label for="projection-method">Canal estimado para cuotas por cobrar</label><select id="projection-method"><option>Efectivo</option><option>Transferencia</option></select></div>
      <div id="debt-projection-result" class="finance-help"></div>
    </section>
    <div class="module-toolbar">
      <input id="debt-search" class="search-input" type="search" placeholder="Buscar acreedor o tipo de deuda" />
      <button id="add-debt" class="button button-primary" type="button">Registrar deuda</button>
    </div>
    <div id="debt-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#debt-table");
  const summary = container.querySelector("#debt-summary");
  const projection = container.querySelector("#debt-projection-result");
  const search = container.querySelector("#debt-search");
  const dateInput = container.querySelector("#projection-date");
  const projectionMethod = container.querySelector("#projection-method");

  function render() {
    const debts = records.filter((record) => record.type === "debt");
    const balances = calculateMoneyBalances(records);
    const debtTotal = debts.reduce((sum, debt) => sum + Number(debt.balance || 0), 0);
    const salesReceivable = records.filter((record) => record.type === "sale" && record.status !== "cancelled")
      .reduce((sum, sale) => sum + Number(sale.balance || 0), 0);
    const today = new Date().toISOString().slice(0, 10);
    const loans = records.filter((record) => record.type === "loan")
      .reduce((sum, loan) => sum + Number(loan.balance || 0) + Number(loan.interestBalance || 0) + calculateLate(loan, today), 0);
    const gross = balances.cash + balances.transfer + salesReceivable + loans;
    summary.innerHTML = `
      <article class="metric-card"><div class="metric-card__label">Patrimonio actual antes de deudas</div><div class="metric-card__value">${currency.format(gross)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Deudas pendientes</div><div class="metric-card__value">${currency.format(debtTotal)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Patrimonio después de deudas</div><div class="metric-card__value">${currency.format(gross - debtTotal)}</div></article>
    `;
    const targetDate = dateInput.value;
    const dueDebts = debts.filter((debt) => !debt.dueDate || debt.dueDate <= targetDate)
      .reduce((sum, debt) => sum + Number(debt.balance || 0), 0);
    const expectedIn = scheduledReceipts(records, targetDate);
    const projectedCash = balances.cash + (projectionMethod.value === "Efectivo" ? expectedIn : 0);
    const projectedTransfer = balances.transfer + (projectionMethod.value === "Transferencia" ? expectedIn : 0);
    const cashUsed = Math.min(Math.max(0, projectedCash), dueDebts);
    const projected = { cash: projectedCash - cashUsed, transfer: projectedTransfer - (dueDebts - cashUsed) };
    projection.innerHTML = `
      <strong>Saldo líquido estimado al ${escapeHtml(targetDate)} después de deudas que vencen para esa fecha:</strong>
      Efectivo ${currency.format(projected.cash)} · Transferencia ${currency.format(projected.transfer)}.
      Incluye ${currency.format(expectedIn)} en cuotas programadas, suponiendo que se cobran a tiempo por ${escapeHtml(projectionMethod.value.toLowerCase())}; descuenta primero de efectivo. No incluye mora futura.
      Las deudas sin fecha de vencimiento se consideran exigibles desde hoy.
    `;
    const term = search.value.trim().toLowerCase();
    const filtered = debts.filter((debt) => !term || [debt.creditor, debt.debtType].some((value) => String(value || "").toLowerCase().includes(term)));
    table.innerHTML = filtered.length
      ? `<table class="data-table"><thead><tr><th>Acreedor</th><th>Tipo</th><th>Saldo actual</th><th>Vencimiento</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>${filtered.map((debt) => `<tr><td><strong>${escapeHtml(debt.creditor)}</strong></td><td>${escapeHtml(debt.debtType)}</td><td>${currency.format(Number(debt.balance || 0))}</td><td>${escapeHtml(debt.dueDate || "Sin fecha")}</td><td>${Number(debt.balance || 0) <= 0 ? "Pagada" : "Pendiente"}</td><td><div class="table-actions">${Number(debt.balance || 0) > 0 ? `<button class="table-button" type="button" data-pay="${debt.id}">Registrar pago</button>` : ""}</div></td></tr>`).join("")}</tbody></table>`
      : `<div class="inventory-empty">${debts.length ? "No hay coincidencias." : "Todavía no hay deudas registradas."}</div>`;
  }

  subscribeRecords(userId, (items) => { records = items; render(); }, (error) => {
    table.innerHTML = `<div class="auth-message error">No fue posible cargar las deudas: ${escapeHtml(error.message)}</div>`;
  });
  search.addEventListener("input", render);
  dateInput.addEventListener("change", render);
  projectionMethod.addEventListener("change", render);

  container.querySelector("#add-debt").addEventListener("click", () => {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Registrar deuda</h2><form id="debt-form" class="form-grid">
        <div class="field"><label>Acreedor</label><input name="creditor" required /></div>
        <div class="field"><label>Tipo de deuda</label><input name="debtType" placeholder="Tarjeta de crédito, préstamo..." required /></div>
        <div class="field"><label>Monto total</label><input name="amount" type="number" min="0.01" step="0.01" required /></div>
        <div class="field"><label>Fecha de vencimiento</label><input name="dueDate" type="date" /></div>
        <div class="field wide"><label>Notas</label><textarea name="notes"></textarea></div>
        <div class="modal-actions wide"><button class="button button-secondary" type="button" data-close>Cancelar</button><button class="button button-primary" type="submit">Guardar deuda</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = backdrop.querySelector("#debt-form");
    backdrop.querySelector("[data-close]").addEventListener("click", () => backdrop.remove());
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const amount = Number(form.amount.value);
      try {
        await createRecord(userId, {
          type: "debt", creditor: form.creditor.value.trim(), debtType: form.debtType.value.trim(),
          originalAmount: amount, balance: amount, dueDate: form.dueDate.value, notes: form.notes.value.trim(),
          status: "active",
        });
        backdrop.remove();
      } catch (error) {
        alert(`No fue posible guardar la deuda: ${error.message}`);
      }
    });
  });

  table.addEventListener("click", (event) => {
    const button = event.target.closest("[data-pay]");
    if (!button) return;
    const debt = records.find((record) => record.id === button.dataset.pay);
    if (!debt) return;
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Registrar pago de deuda</h2><p>Saldo: ${currency.format(Number(debt.balance))}</p><form id="debt-payment-form" class="form-grid">
        <div class="field"><label>Fecha</label><input name="date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Monto pagado</label><input name="amount" type="number" min="0.01" max="${Number(debt.balance)}" step="0.01" required /></div>
        ${allocationFieldsHtml()}
        <div class="modal-actions wide"><button class="button button-secondary" type="button" data-close>Cancelar</button><button class="button button-primary" type="submit">Aplicar pago</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = backdrop.querySelector("#debt-payment-form");
    bindAllocationFields(form);
    backdrop.querySelector("[data-close]").addEventListener("click", () => backdrop.remove());
    form.addEventListener("submit", async (submitEvent) => {
      submitEvent.preventDefault();
      const amount = Number(form.amount.value);
      if (amount <= 0 || amount > Number(debt.balance)) return alert("El pago debe ser mayor que cero y no superar el saldo.");
      let allocation;
      try {
        allocation = readAllocations(form, amount);
      } catch (error) {
        return alert(error.message);
      }
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await runTransaction(db, async (transaction) => {
          const debtRef = recordDocument(userId, debt.id);
          const snapshot = await transaction.get(debtRef);
          if (!snapshot.exists()) throw new Error("La deuda ya no existe.");
          const current = snapshot.data();
          if (amount > Number(current.balance || 0)) throw new Error("El pago supera el saldo actual.");
          const paymentRef = recordDocument(userId, `debtPayment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
          transaction.set(paymentRef, {
            type: "debtPayment", debtId: debt.id, creditor: current.creditor, date: form.date.value,
            amount, method: allocation.method, cashAmount: allocation.cashAmount, transferAmount: allocation.transferAmount,
            createdAt: new Date(), updatedAt: new Date(),
          });
          transaction.update(debtRef, {
            balance: Number((Number(current.balance) - amount).toFixed(2)),
            status: Number(current.balance) - amount <= 0.005 ? "paid" : "active",
            updatedAt: new Date(),
          });
        });
        backdrop.remove();
      } catch (error) {
        alert(`No fue posible registrar el pago: ${error.message}`);
        submit.disabled = false;
      }
    });
  });
}
