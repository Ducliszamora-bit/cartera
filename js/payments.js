import { createRecord, subscribeRecords, updateRecord, recordDocument, runTransaction } from "./records.js";
import { db } from "./firebase.js";

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO", maximumFractionDigits: 2 });

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function calculateLate(loan, paymentDate) {
  if (!loan.chargeLate) return 0;
  if (loan.lateType === "fixed" && Number(loan.fixedLateAmount || 0) <= 0) return 0;
  if (loan.lateType !== "fixed" && Number(loan.lateRate || 0) <= 0) return 0;
  const payTime = new Date(`${paymentDate}T12:00:00`).getTime();
  let total = 0;
  const schedule = loan.schedule || [];
  for (const row of schedule) {
    const unpaid = Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
    if (unpaid <= 0 || !row.dueDate) continue;
    const due = new Date(`${row.dueDate}T12:00:00`).getTime();
    if (payTime <= due) continue;
    const overdueDays = Math.floor((payTime - due) / 86400000);
    if (overdueDays < 1) continue;
    const periodDays = loan.lateFrequency === "week" ? 7 : loan.lateFrequency === "month" ? 30 : 1;
    const periods = Math.floor(overdueDays / periodDays);
    if (periods < 1) continue;
    total += loan.lateType === "fixed"
      ? Number(loan.fixedLateAmount || 0) * periods
      : unpaid * (Number(loan.lateRate) / 100) * periods;
  }
  return Number(total.toFixed(2));
}

export function renderPayments(container, userId) {
  let records = [];
  container.innerHTML = `
    <div class="module-toolbar">
      <input id="payments-search" class="search-input" type="search" placeholder="Buscar cliente o préstamo" />
      <button id="add-payment" class="button button-primary" type="button">Registrar pago</button>
    </div>
    <div id="payments-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#payments-table");
  const search = container.querySelector("#payments-search");

  function render() {
    const payments = records.filter((r) => r.type === "payment");
    const term = search.value.trim().toLowerCase();
    const filtered = payments.filter((r) => !term || [r.personName, r.method].some((v) => String(v || "").toLowerCase().includes(term)));
    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${payments.length ? "No hay coincidencias." : "Todavía no hay pagos registrados."}</div>`;
      return;
    }
    table.innerHTML = `<table class="data-table"><thead><tr><th>Fecha</th><th>Cliente</th><th>Cantidad</th><th>Mora</th><th>Interés</th><th>Capital</th><th>Método</th></tr></thead><tbody>${filtered.map((p) => `<tr><td>${escapeHtml(p.date)}</td><td>${escapeHtml(p.personName)}</td><td>${currency.format(Number(p.amount))}</td><td>${currency.format(Number(p.lateApplied))}</td><td>${currency.format(Number(p.interestApplied))}</td><td>${currency.format(Number(p.capitalApplied))}</td><td>${escapeHtml(p.method)}</td></tr>`).join("")}</tbody></table>`;
  }
  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); });

  container.querySelector("#add-payment").addEventListener("click", () => {
    const loans = records.filter((r) => r.type === "loan" && Number(r.balance) > 0);
    if (!loans.length) return alert("No hay préstamos activos.");
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Registrar pago</h2><form id="payment-form" class="form-grid">
        <div class="field wide"><label>Préstamo</label><select id="payment-loan">${loans.map((loan) => `<option value="${loan.id}">${escapeHtml(loan.personName)} · ${currency.format(Number(loan.principal))} · Saldo ${currency.format(Number(loan.balance))}</option>`).join("")}</select></div>
        <div id="payment-summary" class="wide"></div>
        <div class="field"><label>Fecha del pago</label><input id="payment-date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Cantidad recibida</label><input id="payment-amount" type="number" min="0.01" step="0.01" required /></div>
        <div class="field"><label>Método de pago</label><select id="payment-method"><option>Efectivo</option><option>Transferencia</option><option>Otro</option></select></div>
        <div class="field wide"><label>Observaciones</label><textarea id="payment-notes"></textarea></div>
        <div class="modal-actions wide"><button id="payment-cancel" class="button button-secondary" type="button">Cancelar</button><button class="button button-primary" type="submit">Aplicar pago</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#payment-form");
    const loanSelect = form.querySelector("#payment-loan");
    const summary = form.querySelector("#payment-summary");

    function updateSummary() {
      const loan = loans.find((item) => item.id === loanSelect.value);
      if (!loan) return;
      const date = form.querySelector("#payment-date").value || new Date().toISOString().slice(0, 10);
      const calculatedLate = calculateLate(loan, date);
      const next = (loan.schedule || []).find((row) => Number(row.amountPaid || 0) < Number(row.payment || 0));
      summary.innerHTML = `<div class="chart-grid"><article class="metric-card"><div class="metric-card__label">Saldo pendiente</div><div class="metric-card__value">${currency.format(Number(loan.balance))}</div></article><article class="metric-card"><div class="metric-card__label">Próxima cuota</div><div class="metric-card__value">${next ? escapeHtml(next.dueDate) : "Pagado"}</div><div class="metric-card__detail">Mora calculada: ${currency.format(calculatedLate)}</div></article></div>`;
    }
    loanSelect.addEventListener("change", updateSummary);
    form.querySelector("#payment-date").addEventListener("change", updateSummary);
    updateSummary();
    form.querySelector("#payment-cancel").addEventListener("click", () => backdrop.remove());

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const loan = loans.find((item) => item.id === loanSelect.value);
      const amount = Number(form.querySelector("#payment-amount").value);
      const date = form.querySelector("#payment-date").value;
      if (!loan || amount <= 0) return;
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await runTransaction(db, async (transaction) => {
          const loanRef = recordDocument(userId, loan.id);
          const snapshot = await transaction.get(loanRef);
          if (!snapshot.exists()) throw new Error("El préstamo ya no existe.");
          const current = snapshot.data();
          let remaining = amount;
          let lateApplied = calculateLate(current, date);
          lateApplied = Math.min(remaining, lateApplied);
          remaining -= lateApplied;
          let interestApplied = 0;
          let capitalApplied = 0;
          const schedule = (current.schedule || []).map((row) => ({ ...row }));

          for (const row of schedule) {
            if (remaining <= 0) break;
            const unpaid = Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
            if (unpaid <= 0) continue;
            const rowInterest = Math.min(unpaid, Number(row.interest || 0) - Number(row.interestPaid || 0));
            const applyInterest = Math.min(remaining, rowInterest);
            row.interestPaid = Number(row.interestPaid || 0) + applyInterest;
            interestApplied += applyInterest;
            remaining -= applyInterest;
            if (remaining <= 0) continue;
            const rowCapital = Math.min(remaining, Number(row.capital || 0) - Number(row.capitalPaid || 0));
            row.capitalPaid = Number(row.capitalPaid || 0) + rowCapital;
            capitalApplied += rowCapital;
            remaining -= rowCapital;
            row.amountPaid = Number(row.amountPaid || 0) + applyInterest + rowCapital;
            if (Number(row.amountPaid) + 0.005 >= Number(row.payment)) row.status = "pagada";
          }

          let balance = Math.max(0, Number(current.balance || 0) - capitalApplied);
          if (capitalApplied === 0 && interestApplied === 0 && lateApplied === 0) balance = Math.max(0, balance - remaining);
          if (remaining > 0) balance = Math.max(0, balance - remaining);
          const paymentRef = recordDocument(userId, `payment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
          transaction.set(paymentRef, {
            type: "payment", loanId: loan.id, personName: current.personName, date,
            amount, lateApplied, interestApplied, capitalApplied,
            method: form.querySelector("#payment-method").value,
            notes: form.querySelector("#payment-notes").value.trim(), createdAt: new Date(),
          });
          transaction.update(loanRef, {
            schedule, balance: Number(balance.toFixed(2)),
            lateBalance: Number(Math.max(0, Number(current.lateBalance || 0) + calculateLate(current, date) - lateApplied).toFixed(2)),
            interestBalance: Math.max(0, Number(current.interestBalance || 0) - interestApplied),
            status: balance <= 0 ? "paid" : "active", updatedAt: new Date(),
          });
        });
        backdrop.remove();
      } catch (error) {
        alert(error.message);
        submit.disabled = false;
      }
    });
  });
}
