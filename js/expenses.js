import { createRecord, subscribeRecords, updateRecord, removeRecord } from "./records.js";
import { allocationFieldsHtml, bindAllocationFields, readAllocations } from "./financials.js";

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO", maximumFractionDigits: 2 });

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function renderExpenses(container, userId) {
  let records = [];
  container.innerHTML = `
    <div class="module-toolbar">
      <input id="expenses-search" class="search-input" type="search" placeholder="Buscar concepto o categoría" />
      <button id="add-expense" class="button button-primary" type="button">Registrar gasto</button>
    </div>
    <div id="expenses-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#expenses-table");
  const search = container.querySelector("#expenses-search");

  function render() {
    const expenses = records.filter((r) => r.type === "expense");
    const term = search.value.trim().toLowerCase();
    const filtered = expenses.filter((r) => !term || [r.concept, r.category, r.method].some((v) => String(v || "").toLowerCase().includes(term)));
    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${expenses.length ? "No hay coincidencias." : "Todavía no hay gastos registrados."}</div>`;
      return;
    }
    table.innerHTML = `<table class="data-table"><thead><tr><th>Fecha</th><th>Concepto</th><th>Categoría</th><th>Cantidad</th><th>Método</th><th>Acciones</th></tr></thead><tbody>${filtered.map((e) => `<tr><td>${escapeHtml(e.date)}</td><td>${escapeHtml(e.concept)}</td><td>${escapeHtml(e.category)}</td><td>${currency.format(Number(e.amount))}</td><td>${escapeHtml(e.method)}</td><td><div class="table-actions"><button class="table-button" type="button" data-edit="${e.id}">Editar</button><button class="table-button danger" type="button" data-delete="${e.id}">Eliminar</button></div></td></tr>`).join("")}</tbody></table>`;
  }
  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); });

  function openModal(expense = null) {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>${expense ? "Editar gasto" : "Registrar gasto"}</h2><form id="expense-form" class="form-grid">
        <div class="field"><label>Concepto</label><input name="concept" required value="${escapeHtml(expense?.concept || "")}" /></div>
        <div class="field"><label>Categoría</label><select name="category"><option${expense?.category === "Compra de perfumes" ? " selected" : ""}>Compra de perfumes</option><option${expense?.category === "Transporte" ? " selected" : ""}>Transporte</option><option${expense?.category === "Alimentación" ? " selected" : ""}>Alimentación</option><option${expense?.category === "Publicidad" ? " selected" : ""}>Publicidad</option><option${expense?.category === "Otros gastos" || !expense ? " selected" : ""}>Otros gastos</option></select></div>
        <div class="field"><label>Cantidad</label><input name="amount" type="number" min="0.01" step="0.01" required value="${expense?.amount || ""}" /></div>
        <div class="field"><label>Fecha</label><input name="date" type="date" required value="${expense?.date || new Date().toISOString().slice(0, 10)}" /></div>
        ${allocationFieldsHtml(expense?.method, expense?.cashAmount, expense?.transferAmount)}
        <div class="field wide"><label>Descripción</label><textarea name="notes">${escapeHtml(expense?.notes || "")}</textarea></div>
        <div class="modal-actions wide"><button id="expense-cancel" class="button button-secondary" type="button">Cancelar</button><button class="button button-primary" type="submit">Guardar</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#expense-form");
    bindAllocationFields(form);
    form.querySelector("#expense-cancel").addEventListener("click", () => backdrop.remove());
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const amount = Number(form.amount.value);
      let allocation;
      try {
        allocation = readAllocations(form, amount);
      } catch (error) {
        return alert(error.message);
      }
      const data = {
        concept: form.concept.value.trim(), category: form.category.value, amount, date: form.date.value,
        method: allocation.method, cashAmount: allocation.cashAmount, transferAmount: allocation.transferAmount,
        notes: form.notes.value.trim(),
      };
      try {
        if (expense) await updateRecord(userId, expense.id, data);
        else await createRecord(userId, { type: "expense", ...data });
        backdrop.remove();
      } catch (error) {
        alert(error.message);
      }
    });
  }

  container.querySelector("#add-expense").addEventListener("click", () => openModal());
  table.addEventListener("click", async (event) => {
    const edit = event.target.closest("[data-edit]");
    const remove = event.target.closest("[data-delete]");
    if (edit) {
      const expense = records.find((r) => r.id === edit.dataset.edit);
      if (expense) openModal(expense);
    }
    if (remove) {
      const expense = records.find((r) => r.id === remove.dataset.delete);
      if (expense && confirm(`¿Eliminar el gasto "${expense.concept}"?`)) await removeRecord(userId, expense.id);
    }
  });
}
