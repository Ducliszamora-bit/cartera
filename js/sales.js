import { createRecord, subscribeRecords, updateRecord, recordDocument, runTransaction } from "./records.js";
import { db } from "./firebase.js";

const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO", maximumFractionDigits: 2 });

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function renderSales(container, userId) {
  let records = [];
  container.innerHTML = `
    <div class="module-toolbar">
      <input id="sales-search" class="search-input" type="search" placeholder="Buscar cliente o perfume" />
      <button id="add-sale" class="button button-primary" type="button">Registrar venta</button>
    </div>
    <div id="sales-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#sales-table");
  const search = container.querySelector("#sales-search");

  function render() {
    const perfumes = records.filter((r) => r.type === "perfume");
    const sales = records.filter((r) => r.type === "sale" && r.status !== "cancelled");
    const term = search.value.trim().toLowerCase();
    const filtered = sales.filter((sale) =>
      !term || [sale.customerName, sale.perfumeName].some((v) => String(v || "").toLowerCase().includes(term)),
    );
    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${sales.length ? "No hay coincidencias." : "Todavía no hay ventas registradas."}</div>`;
      return;
    }
    table.innerHTML = `<table class="data-table"><thead><tr><th>Fecha</th><th>Cliente</th><th>Perfume</th><th>Cantidad</th><th>Total</th><th>Ganancia</th><th>Pago</th><th>Acciones</th></tr></thead><tbody>${filtered.map((sale) => `
      <tr><td>${escapeHtml(sale.date)}</td><td>${escapeHtml(sale.customerName)}</td><td>${escapeHtml(sale.perfumeName)}</td><td>${Number(sale.quantity)}</td><td>${currency.format(Number(sale.total))}</td><td>${currency.format(Number(sale.profit))}</td><td>${escapeHtml(sale.paymentMethod)}</td><td><div class="table-actions"><button class="table-button danger" type="button" data-cancel="${sale.id}">Cancelar</button></div></td></tr>
    `).join("")}</tbody></table>`;
  }
  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); });

  container.querySelector("#add-sale").addEventListener("click", () => {
    const perfumes = records.filter((r) => r.type === "perfume" && r.status !== "archived" && r.status !== "discontinued" && Number(r.quantityAvailable) > 0);
    if (!perfumes.length) return alert("Registra primero un perfume disponible en Inventario.");
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Registrar venta</h2><form id="sale-form" class="form-grid">
        <div class="field"><label>Perfume</label><select id="sale-perfume" required>${perfumes.map((p) => `<option value="${p.id}" data-purchase="${p.purchasePrice}" data-sale="${p.salePrice}">${escapeHtml(p.name)} - ${escapeHtml(p.presentation)} (Disponibles: ${p.quantityAvailable})</option>`).join("")}</select></div>
        <div class="field"><label>Cliente</label><input id="sale-client" required /></div>
        <div class="field"><label>Fecha</label><input id="sale-date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Cantidad</label><input id="sale-quantity" type="number" min="1" step="1" required value="1" /></div>
        <div class="field"><label>Precio de compra unitario</label><input id="sale-purchase" type="number" min="0" step="0.01" required /></div>
        <div class="field"><label>Precio de venta unitario</label><input id="sale-price" type="number" min="0" step="0.01" required /></div>
        <div class="field"><label>Método de pago</label><select id="sale-method"><option>Efectivo</option><option>Transferencia</option><option>Otro</option></select></div>
        <div class="field wide"><label>Observaciones</label><textarea id="sale-notes"></textarea></div>
        <div class="modal-actions wide"><button id="sale-cancel" class="button button-secondary" type="button">Cancelar</button><button class="button button-primary" type="submit">Guardar venta</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#sale-form");
    const perfumeSelect = form.querySelector("#sale-perfume");
    const purchaseInput = form.querySelector("#sale-purchase");
    const priceInput = form.querySelector("#sale-price");
    function updatePrices() {
      const option = perfumeSelect.selectedOptions[0];
      purchaseInput.value = option.dataset.purchase;
      priceInput.value = option.dataset.sale;
    }
    updatePrices();
    perfumeSelect.addEventListener("change", updatePrices);
    document.querySelector("#sale-cancel").addEventListener("click", () => backdrop.remove());

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const perfumeId = perfumeSelect.value;
      const perfume = perfumes.find((p) => p.id === perfumeId);
      const quantity = Number(form.querySelector("#sale-quantity").value);
      const purchasePrice = Number(purchaseInput.value);
      const salePrice = Number(priceInput.value);
      if (quantity > Number(perfume.quantityAvailable)) return alert("La cantidad excede las existencias disponibles.");
      const total = quantity * salePrice;
      const profit = quantity * (salePrice - purchasePrice);
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await runTransaction(db, async (transaction) => {
          const perfumeRef = recordDocument(userId, perfumeId);
          const snapshot = await transaction.get(perfumeRef);
          if (!snapshot.exists()) throw new Error("El perfume ya no existe.");
          const current = snapshot.data();
          if (quantity > Number(current.quantityAvailable || 0)) throw new Error("Existencias insuficientes.");
          const newQuantity = Number(current.quantityAvailable) - quantity;
          transaction.update(perfumeRef, { quantityAvailable: newQuantity, status: newQuantity === 0 ? "out" : current.status });
          const saleRef = recordDocument(userId, `sale_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
          transaction.set(saleRef, {
            type: "sale", perfumeId, perfumeName: current.name, customerName: form.querySelector("#sale-client").value.trim(),
            date: form.querySelector("#sale-date").value, quantity, purchasePrice, salePrice, total, profit,
            paymentMethod: form.querySelector("#sale-method").value, notes: form.querySelector("#sale-notes").value.trim(),
            status: "active", createdAt: new Date(), updatedAt: new Date(),
          });
        });
        backdrop.remove();
      } catch (error) {
        alert(error.message);
        submit.disabled = false;
      }
    });
  });

  table.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-cancel]");
    if (!button) return;
    const sale = records.find((r) => r.id === button.dataset.cancel);
    if (!sale || !confirm("¿Cancelar esta venta y devolver las unidades al inventario?")) return;
    await runTransaction(db, async (transaction) => {
      const saleRef = recordDocument(userId, sale.id);
      const perfumeRef = recordDocument(userId, sale.perfumeId);
      const perfumeSnapshot = await transaction.get(perfumeRef);
      if (perfumeSnapshot.exists()) {
        const perfume = perfumeSnapshot.data();
        transaction.update(perfumeRef, { quantityAvailable: Number(perfume.quantityAvailable || 0) + Number(sale.quantity), status: "available" });
      }
      transaction.update(saleRef, { status: "cancelled", cancelledAt: new Date(), updatedAt: new Date() });
    });
  });
}
