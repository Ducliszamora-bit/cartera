import { createRecord, subscribeRecords, updateRecord, recordDocument, runTransaction } from "./records.js";
import { db } from "./firebase.js";
import { allocationFieldsHtml, bindAllocationFields, readAllocations } from "./financials.js";

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO", maximumFractionDigits: 2 });

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function timestampMilliseconds(value) {
  if (value?.toMillis) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return new Date(value || 0).getTime();
}

export function calculateLate(loan, paymentDate) {
  if (!loan.chargeInterest) return 0;
  const payTime = new Date(`${paymentDate}T12:00:00`).getTime();
  let total = 0;
  const schedule = loan.schedule || [];
  for (const row of schedule) {
    const unpaid = Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
    if (unpaid <= 0 || !row.dueDate) continue;
    const due = new Date(`${row.dueDate}T12:00:00`).getTime();
    if (payTime <= due) continue;
    const overdueDays = Math.floor((payTime - due) / 86400000);
    const periods = Math.floor(overdueDays / 15);
    if (periods < 1) continue;
    total += Math.max(0, unpaid * 0.1 * periods - Number(row.latePaid || 0));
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
    table.innerHTML = `<table class="data-table"><thead><tr><th>Fecha</th><th>Cliente</th><th>Cantidad</th><th>Mora</th><th>Interés</th><th>Capital</th><th>Método</th><th>Acciones</th></tr></thead><tbody>${filtered.map((p) => `<tr><td>${escapeHtml(p.date)}</td><td>${escapeHtml(p.personName)}</td><td>${currency.format(Number(p.amount))}</td><td>${currency.format(Number(p.lateApplied))}</td><td>${currency.format(Number(p.interestApplied))}</td><td>${currency.format(Number(p.capitalApplied))}</td><td>${escapeHtml(p.method)}</td><td><button class="table-button danger" type="button" data-delete-payment="${p.id}">Eliminar</button></td></tr>`).join("")}</tbody></table>`;
  }
  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); }, (error) => {
    table.innerHTML = `<div class="auth-message error">No fue posible cargar los pagos: ${escapeHtml(error.message)}</div>`;
  });

  table.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-delete-payment]");
    if (!button) return;
    const payment = records.find((item) => item.id === button.dataset.deletePayment);
    if (!payment) return;
    const laterPayment = payment.loanId && records.some((item) =>
      item.type === "payment" && item.loanId === payment.loanId &&
      timestampMilliseconds(item.createdAt) > timestampMilliseconds(payment.createdAt),
    );
    if (laterPayment) {
      return alert("Solo se puede eliminar el abono más reciente de ese préstamo para conservar correctamente el historial.");
    }
    if (!confirm(`¿Eliminar el abono de ${payment.personName} por ${currency.format(Number(payment.amount || 0))}? Se revertirá también en el saldo del préstamo.`)) return;
    button.disabled = true;
    try {
      await runTransaction(db, async (transaction) => {
        const paymentRef = recordDocument(userId, payment.id);
        const paymentSnapshot = await transaction.get(paymentRef);
        if (!paymentSnapshot.exists()) throw new Error("El abono ya no existe.");
        const currentPayment = paymentSnapshot.data();
        if (currentPayment.type !== "payment") throw new Error("El registro seleccionado no es un abono de préstamo.");

        const settingsRecord = records.find((item) => item.type === "financeSettings");
        let settingsRef;
        let settingsSnapshot;
        if (settingsRecord) {
          settingsRef = recordDocument(userId, settingsRecord.id);
          settingsSnapshot = await transaction.get(settingsRef);
        }

        let loanRef;
        let loanSnapshot;
        if (currentPayment.loanId) {
          loanRef = recordDocument(userId, currentPayment.loanId);
          loanSnapshot = await transaction.get(loanRef);
          if (!loanSnapshot.exists()) throw new Error("No se encontró el préstamo asociado; el abono no se eliminó.");
        }

        let baseCashAdjustment = 0;
        let baseTransferAdjustment = 0;
        if (settingsSnapshot?.exists()) {
          const settings = settingsSnapshot.data();
          const effectiveFrom = timestampMilliseconds(settings.effectiveFrom || settings.createdAt);
          if (timestampMilliseconds(currentPayment.createdAt) <= effectiveFrom) {
            const amount = Number(currentPayment.amount || 0);
            baseCashAdjustment = Number.isFinite(Number(currentPayment.cashAmount))
              ? Number(currentPayment.cashAmount || 0)
              : currentPayment.method === "Efectivo" ? amount : 0;
            baseTransferAdjustment = Number.isFinite(Number(currentPayment.transferAmount))
              ? Number(currentPayment.transferAmount || 0)
              : currentPayment.method === "Transferencia" ? amount : 0;
          }
        }

        if (loanSnapshot) {
          const currentLoan = loanSnapshot.data();
          const schedule = (currentLoan.schedule || []).map((row) => ({ ...row }));

          function reverseScheduleAmount(field, amount) {
            let remaining = Number(amount || 0);
            for (let index = schedule.length - 1; index >= 0 && remaining > 0.005; index--) {
              const available = Number(schedule[index][field] || 0);
              const applied = Math.min(available, remaining);
              schedule[index][field] = Number((available - applied).toFixed(2));
              remaining = Number((remaining - applied).toFixed(2));
            }
            if (remaining > 0.01) throw new Error("No se pudo reconstruir el saldo del préstamo; el abono no se eliminó.");
          }

          reverseScheduleAmount("interestPaid", currentPayment.interestApplied);
          reverseScheduleAmount("capitalPaid", currentPayment.capitalApplied);
          reverseScheduleAmount("latePaid", currentPayment.lateApplied);
          schedule.forEach((row, index) => {
            const amountPaid = Number(row.interestPaid || 0) + Number(row.capitalPaid || 0);
            row.amountPaid = Number(Math.min(Number(row.payment || 0), amountPaid).toFixed(2));
            row.status = row.amountPaid + 0.005 >= Number(row.payment || 0) ? "pagada" : "pendiente";
          });

          const unallocatedCapital = Math.max(
            0,
            Number(currentPayment.amount || 0) -
              Number(currentPayment.lateApplied || 0) -
              Number(currentPayment.interestApplied || 0) -
              Number(currentPayment.capitalApplied || 0),
          );
          const balance = Number((
            Number(currentLoan.balance || 0) +
            Number(currentPayment.capitalApplied || 0) +
            unallocatedCapital
          ).toFixed(2));
          const interestBalance = Number((
            Number(currentLoan.interestBalance || 0) + Number(currentPayment.interestApplied || 0)
          ).toFixed(2));
          const lateBalance = calculateLate(
            { ...currentLoan, schedule },
            new Date().toISOString().slice(0, 10),
          );
          transaction.update(loanRef, {
            schedule,
            balance,
            interestBalance,
            lateBalance,
            status: balance > 0 || interestBalance > 0 || lateBalance > 0 ? "active" : "paid",
            updatedAt: new Date(),
          });
        }
        if (settingsSnapshot?.exists() && (baseCashAdjustment || baseTransferAdjustment)) {
          const settings = settingsSnapshot.data();
          transaction.update(settingsRef, {
            cashBalance: Number((Number(settings.cashBalance || 0) - baseCashAdjustment).toFixed(2)),
            transferBalance: Number((Number(settings.transferBalance || 0) - baseTransferAdjustment).toFixed(2)),
            updatedAt: new Date(),
          });
        }
        transaction.delete(paymentRef);
      });
    } catch (error) {
      alert(`No fue posible eliminar el abono: ${error.message}`);
      button.disabled = false;
    }
  });

  container.querySelector("#add-payment").addEventListener("click", () => {
    const loans = records.filter((r) => r.type === "loan" && Number(r.balance) > 0);
    if (!loans.length) return alert("No hay préstamos activos.");
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Registrar pago</h2><form id="payment-form" class="form-grid">
        <div class="field wide"><label>Préstamo</label><select id="payment-loan">${loans.map((loan) => `<option value="${loan.id}">${escapeHtml(loan.personName)} · ${currency.format(Number(loan.principal))} · Saldo ${currency.format(Number(loan.balance))}</option>`).join("")}</select></div>
        <div id="payment-summary" class="wide"></div>
        <div class="field"><label>Fecha del pago</label><input id="payment-date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Cantidad recibida</label><input id="payment-amount" type="number" min="0.01" step="0.01" required /></div>
        ${allocationFieldsHtml()}
        <div class="field wide"><label>Observaciones</label><textarea id="payment-notes"></textarea></div>
        <div class="modal-actions wide"><button id="payment-cancel" class="button button-secondary" type="button">Cancelar</button><button class="button button-primary" type="submit">Aplicar pago</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#payment-form");
    const loanSelect = form.querySelector("#payment-loan");
    const summary = form.querySelector("#payment-summary");
    bindAllocationFields(form);

    function updateSummary() {
      const loan = loans.find((item) => item.id === loanSelect.value);
      if (!loan) return;
      const date = form.querySelector("#payment-date").value || new Date().toISOString().slice(0, 10);
      const calculatedLate = calculateLate(loan, date);
      const next = (loan.schedule || []).find((row) => Number(row.amountPaid || 0) < Number(row.payment || 0));
      summary.innerHTML = `<div class="chart-grid"><article class="metric-card"><div class="metric-card__label">Saldo total pendiente</div><div class="metric-card__value">${currency.format(Number(loan.balance) + Number(loan.interestBalance || 0) + calculatedLate)}</div></article><article class="metric-card"><div class="metric-card__label">Próxima cuota</div><div class="metric-card__value">${next ? escapeHtml(next.dueDate) : "Pagado"}</div><div class="metric-card__detail">Mora calculada: ${currency.format(calculatedLate)}</div></article></div>`;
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
      const currentDue = Number(loan.balance || 0) + Number(loan.interestBalance || 0) + calculateLate(loan, date);
      if (amount > currentDue + 0.01) return alert("El pago no puede superar el saldo total pendiente.");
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
          const loanRef = recordDocument(userId, loan.id);
          const snapshot = await transaction.get(loanRef);
          if (!snapshot.exists()) throw new Error("El préstamo ya no existe.");
          const current = snapshot.data();
          const currentTotalDue = Number(current.balance || 0) + Number(current.interestBalance || 0) + calculateLate(current, date);
          if (amount > currentTotalDue + 0.01) throw new Error("El pago supera el saldo total pendiente.");
          let remaining = amount;
          let lateApplied = 0;
          const schedule = (current.schedule || []).map((row) => ({ ...row }));

          if (current.chargeInterest) {
            for (const row of schedule) {
              if (remaining <= 0 || !row.dueDate) break;
              const due = new Date(`${row.dueDate}T12:00:00`).getTime();
              const payTime = new Date(`${date}T12:00:00`).getTime();
              const periods = Math.floor(Math.max(0, payTime - due) / 86400000 / 15);
              const unpaid = Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
              const lateOwed = Math.max(0, unpaid * 0.1 * periods - Number(row.latePaid || 0));
              const applied = Math.min(remaining, lateOwed);
              row.latePaid = Number(row.latePaid || 0) + applied;
              lateApplied += applied;
              remaining -= applied;
            }
          }

          let interestApplied = 0;
          let capitalApplied = 0;
          for (const row of schedule) {
            if (remaining <= 0) break;
            const unpaid = Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
            if (unpaid <= 0) continue;
            const rowInterest = Math.min(unpaid, Number(row.interest || 0) - Number(row.interestPaid || 0));
            const applyInterest = Math.min(remaining, rowInterest);
            row.interestPaid = Number(row.interestPaid || 0) + applyInterest;
            row.amountPaid = Number(row.amountPaid || 0) + applyInterest;
            interestApplied += applyInterest;
            remaining -= applyInterest;
            if (remaining <= 0) continue;
            const rowCapital = Math.min(remaining, Number(row.capital || 0) - Number(row.capitalPaid || 0));
            row.capitalPaid = Number(row.capitalPaid || 0) + rowCapital;
            row.amountPaid = Number(row.amountPaid || 0) + rowCapital;
            capitalApplied += rowCapital;
            remaining -= rowCapital;
            if (Number(row.amountPaid) + 0.005 >= Number(row.payment)) row.status = "pagada";
          }

          const balance = Math.max(0, Number(current.balance || 0) - capitalApplied - remaining);
          const lateBalance = calculateLate({ ...current, schedule }, date);
          const paymentRef = recordDocument(userId, `payment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
          transaction.set(paymentRef, {
            type: "payment", loanId: loan.id, personName: current.personName, date,
            amount, lateApplied, interestApplied, capitalApplied,
            method: allocation.method, cashAmount: allocation.cashAmount, transferAmount: allocation.transferAmount,
            notes: form.querySelector("#payment-notes").value.trim(), createdAt: new Date(),
          });
          transaction.update(loanRef, {
            schedule, balance: Number(balance.toFixed(2)),
            lateBalance: Number(lateBalance.toFixed(2)),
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
