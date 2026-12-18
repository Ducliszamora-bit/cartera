import { createRecord, subscribeRecords, updateRecord } from "./records.js";
import { allocationFieldsHtml, bindAllocationFields, readAllocations } from "./financials.js";
import { calculateLate } from "./payments.js";

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO", maximumFractionDigits: 2 });

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function addDays(date, days) {
  const result = new Date(`${date}T12:00:00`);
  result.setDate(result.getDate() + days);
  return result.toISOString().slice(0, 10);
}

function dateDiffDays(start, end) {
  return Math.max(1, Math.round((new Date(`${end}T12:00:00`) - new Date(`${start}T12:00:00`)) / 86400000));
}

function buildSchedule({ principal, rate, interestType, chargeInterest, startDate, endDate, paymentFrequency, customDays, interestFrequency }) {
  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);
  if (!startDate || !endDate || end <= start) return [];
  const days = Math.round((end - start) / 86400000);
  const frequencyDays = paymentFrequency === "weekly" ? 7 : paymentFrequency === "15" ? 15 : paymentFrequency === "30" ? 30 : paymentFrequency === "custom" ? Number(customDays) : days;
  if (frequencyDays <= 0) return [];
  const count = paymentFrequency === "single" ? 1 : Math.max(1, Math.ceil(days / frequencyDays));
  const interestPeriodDays = Number(interestFrequency || 30);
  const interestPeriods = days / interestPeriodDays;
  const schedule = [];

  let balance = principal;
  const simplePrincipal = principal / count;
  const simpleInterestTotal = chargeInterest ? principal * (Number(rate) / 100) * interestPeriods : 0;
  const simpleInterest = simpleInterestTotal / count;

  for (let index = 0; index < count; index++) {
    const dueDate = index === count - 1 ? endDate : addDays(startDate, frequencyDays * (index + 1));
    let capital;
    let interest;
    if (interestType === "insoluto" && chargeInterest) {
      capital = principal / count;
      if (index === count - 1) capital = balance;
      const periodDays = dateDiffDays(startDate, dueDate) - (index === 0 ? 0 : dateDiffDays(startDate, addDays(startDate, frequencyDays * index)));
      const periodUnits = periodDays / interestPeriodDays;
      interest = balance * (Number(rate) / 100) * periodUnits;
    } else {
      capital = principal / count;
      interest = simpleInterest;
    }
    if (index === count - 1) capital = principal - schedule.reduce((sum, row) => sum + row.capital, 0);
    balance -= capital;
    if (balance < 0.005) balance = 0;
    const payment = capital + interest;
    schedule.push({
      number: index + 1,
      dueDate,
      capital: Number(capital.toFixed(2)),
      interest: Number(interest.toFixed(2)),
      payment: Number(payment.toFixed(2)),
      balance: Number(balance.toFixed(2)),
      amountPaid: 0,
      status: "pendiente",
    });
  }
  return schedule;
}

export function renderLoans(container, userId) {
  let records = [];
  container.innerHTML = `
    <div class="module-toolbar">
      <input id="loans-search" class="search-input" type="search" placeholder="Buscar persona o teléfono" />
      <button id="add-loan" class="button button-primary" type="button">Registrar préstamo</button>
    </div>
    <div id="loans-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#loans-table");
  const search = container.querySelector("#loans-search");

  function render() {
    const loans = records.filter((r) => r.type === "loan");
    const term = search.value.trim().toLowerCase();
    const filtered = loans.filter((r) => !term || [r.personName, r.phone].some((v) => String(v || "").toLowerCase().includes(term)));
    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${loans.length ? "No hay coincidencias." : "Todavía no hay préstamos registrados."}</div>`;
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    table.innerHTML = `<table class="data-table"><thead><tr><th>Persona</th><th>Teléfono</th><th>Entrega</th><th>Capital</th><th>Saldo total</th><th>Vencimiento</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>${filtered.map((loan) => `<tr><td><strong>${escapeHtml(loan.personName)}</strong></td><td>${escapeHtml(loan.phone)}</td><td>${escapeHtml(loan.deliveryDate)}</td><td>${currency.format(Number(loan.principal))}</td><td>${currency.format(Number(loan.balance) + Number(loan.interestBalance || 0) + calculateLate(loan, today))}</td><td>${escapeHtml(loan.endDate)}</td><td>${Number(loan.balance) <= 0 ? "Pagado" : new Date(`${loan.endDate}T23:59:59`) < new Date() ? "Vencido" : "Activo"}</td><td><button class="table-button" type="button" data-detail="${loan.id}">Ver abonos</button></td></tr>`).join("")}</tbody></table>`;
  }

  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); });
  table.addEventListener("click", (event) => {
    const button = event.target.closest("[data-detail]");
    if (!button) return;
    const loan = records.find((item) => item.id === button.dataset.detail);
    if (!loan) return;
    const schedule = loan.schedule || [];
    const next = schedule.find((row) => Number(row.amountPaid || 0) < Number(row.payment || 0));
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Detalle del préstamo: ${escapeHtml(loan.personName)}</h2>
        <p>Próximo abono: ${next ? `cuota ${next.number} · ${escapeHtml(next.dueDate)} · ${currency.format(Number(next.payment) - Number(next.amountPaid || 0))}` : "Préstamo pagado"}.</p>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Abono</th><th>Fecha</th><th>Cuota</th><th>Pagado</th><th>Pendiente</th><th>Estado</th></tr></thead><tbody>${schedule.map((row) => `<tr><td>${row.number}</td><td>${escapeHtml(row.dueDate)}</td><td>${currency.format(Number(row.payment))}</td><td>${currency.format(Number(row.amountPaid || 0))}</td><td>${currency.format(Math.max(0, Number(row.payment) - Number(row.amountPaid || 0)))}</td><td>${escapeHtml(row.status || "pendiente")}</td></tr>`).join("")}</tbody></table></div>
        <div class="modal-actions"><button class="button button-secondary" type="button" data-close>Listo</button></div>
      </section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    backdrop.querySelector("[data-close]").addEventListener("click", () => backdrop.remove());
  });

  container.querySelector("#add-loan").addEventListener("click", () => {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Nuevo préstamo</h2><form id="loan-form" class="form-grid">
        <div class="field"><label>Nombre completo</label><input name="personName" required /></div>
        <div class="field"><label>Teléfono</label><input name="phone" /></div>
        <div class="field"><label>Fecha de entrega</label><input name="deliveryDate" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Capital prestado</label><input name="principal" type="number" min="0.01" step="0.01" required /></div>
        ${allocationFieldsHtml()}
        <div class="field"><label>Porcentaje de interés</label><input name="rate" type="number" min="0" step="0.01" value="0" /></div>
        <div class="field"><label>Tipo de interés</label><select name="interestType"><option value="normal">Interés normal (simple)</option><option value="insoluto">Interés insoluto (saldo)</option></select></div>
        <div class="field"><label>¿Cobrar intereses?</label><select name="chargeInterest"><option value="yes">Sí</option><option value="no">No</option></select></div>
        <div class="field"><label>Frecuencia del porcentaje</label><select name="interestFrequency"><option value="30">Por mes (30 días)</option><option value="15">Por quincena (15 días)</option><option value="7">Por semana (7 días)</option></select></div>
        <div class="field"><label>Frecuencia de pago</label><select name="paymentFrequency"><option value="30">Cada mes</option><option value="15">Cada 15 días</option><option value="weekly">Cada semana</option><option value="single">Pago único al vencimiento</option><option value="custom">Personalizado</option></select></div>
        <div class="field"><label>Días personalizados</label><input name="customDays" type="number" min="1" step="1" value="30" /></div>
        <div class="field"><label>Fecha de inicio</label><input name="startDate" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Fecha de vencimiento</label><input name="endDate" type="date" required /></div>
        <div class="field wide"><label>Mora</label><p class="finance-help">Automática: 10% por cada quincena completa de atraso, solo si el préstamo cobra intereses. Sin interés no hay mora.</p></div>
        <div class="field wide"><label>Observaciones</label><textarea name="notes"></textarea></div>
        <div class="wide"><div id="loan-preview" class="table-wrap"></div></div>
        <div class="modal-actions wide"><button id="loan-cancel" class="button button-secondary" type="button">Cancelar</button><button class="button button-primary" type="submit">Guardar préstamo</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#loan-form");
    const preview = document.querySelector("#loan-preview");
    bindAllocationFields(form);

    function updatePreview() {
      const principal = Number(form.principal.value);
      const endDate = form.endDate.value;
      if (!principal || !endDate) { preview.innerHTML = ""; return; }
      const schedule = buildSchedule({
        principal, rate: form.rate.value, interestType: form.interestType.value,
        chargeInterest: form.chargeInterest.value === "yes", startDate: form.startDate.value,
        endDate, paymentFrequency: form.paymentFrequency.value, customDays: form.customDays.value,
        interestFrequency: form.interestFrequency.value,
      });
      if (!schedule.length) { preview.innerHTML = `<div class="inventory-empty">La fecha de vencimiento debe ser posterior al inicio.</div>`; return; }
      const interestTotal = schedule.reduce((sum, r) => sum + r.interest, 0);
      preview.innerHTML = `<table class="data-table"><thead><tr><th>#</th><th>Fecha</th><th>Capital</th><th>Interés</th><th>Cuota</th><th>Saldo</th></tr></thead><tbody>${schedule.map((r) => `<tr><td>${r.number}</td><td>${r.dueDate}</td><td>${currency.format(r.capital)}</td><td>${currency.format(r.interest)}</td><td><strong>${currency.format(r.payment)}</strong></td><td>${currency.format(r.balance)}</td></tr>`).join("")}</tbody></table><div class="inventory-empty">Interés total: ${currency.format(interestTotal)} · Total a pagar: ${currency.format(principal + interestTotal)} · Cuotas: ${schedule.length}</div>`;
    }
    form.querySelectorAll("input, select").forEach((field) => field.addEventListener("change", updatePreview));
    form.querySelectorAll("input").forEach((field) => field.addEventListener("input", updatePreview));
    document.querySelector("#loan-cancel").addEventListener("click", () => backdrop.remove());

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const principal = Number(form.principal.value);
      let allocation;
      try {
        allocation = readAllocations(form, principal);
      } catch (error) {
        return alert(error.message);
      }
      const schedule = buildSchedule({
        principal, rate: form.rate.value, interestType: form.interestType.value,
        chargeInterest: form.chargeInterest.value === "yes", startDate: form.startDate.value,
        endDate: form.endDate.value, paymentFrequency: form.paymentFrequency.value, customDays: form.customDays.value,
        interestFrequency: form.interestFrequency.value,
      });
      if (!schedule.length) return alert("Configura fechas válidas.");
      const interestTotal = schedule.reduce((sum, row) => sum + row.interest, 0);
      try {
        await createRecord(userId, {
          type: "loan", personName: form.personName.value.trim(), phone: form.phone.value.trim(),
          deliveryDate: form.deliveryDate.value, principal, rate: Number(form.rate.value),
          disbursementMethod: allocation.method, cashDisbursed: allocation.cashAmount,
          transferDisbursed: allocation.transferAmount,
          interestType: form.interestType.value, chargeInterest: form.chargeInterest.value === "yes",
          interestFrequency: form.interestFrequency.value, paymentFrequency: form.paymentFrequency.value,
          customDays: Number(form.customDays.value), startDate: form.startDate.value, endDate: form.endDate.value,
          chargeLate: form.chargeInterest.value === "yes", lateRate: 10,
          lateType: "percent", lateFrequency: "15", notes: form.notes.value.trim(),
          schedule, balance: Number(principal.toFixed(2)), interestBalance: Number(interestTotal.toFixed(2)),
          lateBalance: 0, status: "active",
        });
        backdrop.remove();
      } catch (error) {
        alert(error.message);
      }
    });
  });
}
