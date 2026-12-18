import {
  createRecord,
  removeRecord,
  subscribeRecords,
  updateRecord,
  recordDocument,
  runTransaction,
} from "./records.js";
import { db } from "./firebase.js";
import { allocationFieldsHtml, bindAllocationFields, readAllocations } from "./financials.js";

const currency = new Intl.NumberFormat("es-NI", {
  style: "currency",
  currency: "NIO",
  maximumFractionDigits: 2,
});

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function renderInventory(container, userId) {
  let perfumes = [];

  container.innerHTML = `
    <div id="inventory-summary" class="metric-grid"></div>
    <div class="module-toolbar">
      <input id="inventory-search" class="search-input" type="search" placeholder="Buscar por nombre, marca o proveedor" />
      <button id="add-perfume" class="button button-primary" type="button">Registrar perfume</button>
    </div>
    <div id="inventory-table" class="table-wrap"></div>
  `;

  const search = document.querySelector("#inventory-search");
  const table = document.querySelector("#inventory-table");
  const addButton = document.querySelector("#add-perfume");

  function renderSummary() {
    const investment = perfumes.reduce(
      (sum, perfume) => sum + Number(perfume.quantityAvailable || 0) * Number(perfume.purchasePrice || 0),
      0,
    );
    const expected = perfumes.reduce(
      (sum, perfume) => sum + Number(perfume.quantityAvailable || 0) * Number(perfume.salePrice || 0),
      0,
    );
    const summary = container.querySelector("#inventory-summary");
    summary.innerHTML = `
      <article class="metric-card"><div class="metric-card__label">Capital invertido disponible</div><div class="metric-card__value">${currency.format(investment)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Total esperado al vender</div><div class="metric-card__value">${currency.format(expected)}</div></article>
      <article class="metric-card"><div class="metric-card__label">Ganancia esperada</div><div class="metric-card__value">${currency.format(expected - investment)}</div></article>
    `;
  }

  function currentFiltered() {
    const term = search.value.trim().toLowerCase();
    if (!term) return perfumes;
    return perfumes.filter((perfume) =>
      [perfume.name, perfume.brand, perfume.supplier].some((value) =>
        String(value || "").toLowerCase().includes(term),
      ),
    );
  }

  function renderTable() {
    const filtered = currentFiltered();

    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${perfumes.length ? "No hay coincidencias." : "Todavía no hay perfumes registrados."}</div>`;
      return;
    }

    table.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Perfume</th>
            <th>Marca</th>
            <th>Presentación</th>
            <th>Disponible</th>
            <th>Compra</th>
            <th>Venta</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((perfume) => {
            const quantity = Number(perfume.quantityAvailable || 0);
            let statusClass = "";
            let statusText = perfume.status === "archived" ? "Archivado" : perfume.status === "out" ? "Agotado" : "Disponible";
            if (perfume.status !== "archived" && quantity <= Number(perfume.lowStockAlert || 5)) statusClass = "low";
            if (perfume.status === "archived") statusClass = "archived";
            if (perfume.status === "out") statusClass = "out";

            return `
              <tr>
                <td><strong>${escapeHtml(perfume.name)}</strong></td>
                <td>${escapeHtml(perfume.brand)}</td>
                <td>${escapeHtml(perfume.presentation)}</td>
                <td>${quantity}</td>
                <td>${currency.format(Number(perfume.purchasePrice || 0))}</td>
                <td>${currency.format(Number(perfume.salePrice || 0))}</td>
                <td><span class="status-pill ${statusClass}">${statusText}</span></td>
                <td>
                  <div class="table-actions">
                    <button class="table-button" type="button" data-action="purchase" data-id="${perfume.id}">Nueva compra</button>
                    <button class="table-button" type="button" data-action="edit" data-id="${perfume.id}">Editar</button>
                    ${perfume.status === "archived"
                      ? ""
                      : `<button class="table-button" type="button" data-action="archive" data-id="${perfume.id}">Archivar</button>`}
                    <button class="table-button danger" type="button" data-action="delete" data-id="${perfume.id}">Eliminar</button>
                  </div>
                </td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    `;
  }

  search.addEventListener("input", renderTable);

  subscribeRecords(
    userId,
    (records) => {
      perfumes = records.filter((record) => record.type === "perfume");
      renderSummary();
      renderTable();
    },
    (error) => {
      table.innerHTML = `<div class="inventory-empty auth-message error">No fue posible cargar el inventario: ${escapeHtml(error.message)}</div>`;
    },
  );

  function openModal(perfume = null, mode = "edit") {
    const isPurchase = mode === "purchase";
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <section class="modal">
          <h2>${isPurchase ? "Registrar nueva compra" : perfume ? "Editar perfume" : "Registrar perfume"}</h2>
          <form id="inventory-form" class="form-grid">
            ${isPurchase ? "" : `
              <div class="field">
                <label for="name">Nombre del perfume</label>
                <input id="name" name="name" required value="${escapeHtml(perfume?.name || "")}" />
              </div>
              <div class="field">
                <label for="brand">Marca</label>
                <input id="brand" name="brand" required value="${escapeHtml(perfume?.brand || "")}" />
              </div>
              <div class="field">
                <label for="presentation">Presentación / tamaño</label>
                <input id="presentation" name="presentation" required value="${escapeHtml(perfume?.presentation || "")}" />
              </div>
              <div class="field">
                <label for="supplier">Proveedor</label>
                <input id="supplier" name="supplier" required value="${escapeHtml(perfume?.supplier || "")}" />
              </div>
              <div class="field">
                <label for="purchasePrice">Precio de compra unitario</label>
                <input id="purchasePrice" name="purchasePrice" type="number" min="0" step="0.01" required value="${perfume?.purchasePrice ?? ""}" />
              </div>
              <div class="field">
                <label for="salePrice">Precio de venta establecido</label>
                <input id="salePrice" name="salePrice" type="number" min="0" step="0.01" required value="${perfume?.salePrice ?? ""}" />
              </div>
              <div class="field">
                <label for="purchaseDate">Fecha de compra</label>
                <input id="purchaseDate" name="purchaseDate" type="date" required value="${perfume?.purchaseDate || new Date().toISOString().slice(0, 10)}" />
              </div>
              <div class="field">
                <label for="lowStockAlert">Alerta de pocas unidades</label>
                <input id="lowStockAlert" name="lowStockAlert" type="number" min="0" step="1" required value="${perfume?.lowStockAlert ?? 5}" />
              </div>
              <div class="field">
                <label for="quantityPurchased">Cantidad adquirida</label>
                <input id="quantityPurchased" name="quantityPurchased" type="number" min="${isPurchase ? 1 : 0}" step="1" required value="${perfume?.quantityPurchased ?? 1}" />
              </div>
              <div class="field">
                <label for="status">Estado</label>
                <select id="status" name="status">
                  <option value="available"${perfume?.status === "available" || !perfume ? " selected" : ""}>Disponible</option>
                  <option value="out"${perfume?.status === "out" ? " selected" : ""}>Agotado</option>
                  <option value="discontinued"${perfume?.status === "discontinued" ? " selected" : ""}>Descontinuado</option>
                  <option value="archived"${perfume?.status === "archived" ? " selected" : ""}>Archivado</option>
                </select>
              </div>
              <div class="field wide">
                <label for="description">Descripción u observaciones</label>
                <textarea id="description" name="description">${escapeHtml(perfume?.description || "")}</textarea>
              </div>
            `}
            ${isPurchase ? `
              <div class="field">
                <label for="purchaseQuantity">Unidades compradas</label>
                <input id="purchaseQuantity" name="purchaseQuantity" type="number" min="1" step="1" required />
              </div>
              <div class="field">
                <label for="lotPurchasePrice">Precio de compra unitario</label>
                <input id="lotPurchasePrice" name="lotPurchasePrice" type="number" min="0" step="0.01" required />
              </div>
              <div class="field">
                <label for="purchaseDate">Fecha de compra</label>
                <input id="purchaseDate" name="purchaseDate" type="date" required value="${new Date().toISOString().slice(0, 10)}" />
              </div>
              <div class="field wide">
                <label for="purchaseDescription">Observaciones</label>
                <textarea id="purchaseDescription" name="purchaseDescription"></textarea>
              </div>
            ` : ""}
            ${isPurchase || !perfume ? allocationFieldsHtml() : ""}
            ${isPurchase || !perfume ? `<div class="finance-help wide">La compra reducirá el dinero usable. No registres el mismo pago otra vez como gasto.</div>` : ""}
            <div class="modal-actions wide">
              <button id="cancel-modal" class="button button-secondary" type="button">Cancelar</button>
              <button class="button button-primary" type="submit">${isPurchase ? "Registrar compra" : perfume ? "Guardar cambios" : "Guardar perfume"}</button>
            </div>
          </form>
        </section>
      </div>
    `);

    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#inventory-form");
    if (isPurchase || !perfume) bindAllocationFields(form);
    const cancel = document.querySelector("#cancel-modal");
    cancel.addEventListener("click", () => backdrop.remove());
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) backdrop.remove();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submitButton = form.querySelector('button[type="submit"]');
      submitButton.disabled = true;

      try {
        if (isPurchase) {
          const quantity = Number(form.purchaseQuantity.value);
          const purchasePrice = Number(form.lotPurchasePrice.value);
          const purchaseDate = form.purchaseDate.value;
          const description = form.purchaseDescription.value.trim();
          const allocation = readAllocations(form, quantity * purchasePrice);
          await runTransaction(db, async (transaction) => {
            const reference = recordDocument(userId, perfume.id);
            const snapshot = await transaction.get(reference);
            if (!snapshot.exists()) throw new Error("El perfume ya no existe.");
            const current = snapshot.data();
            const lots = Array.isArray(current.lots) ? current.lots : [];
            const movement = {
              type: "purchase",
              quantity,
              purchasePrice,
              purchaseDate,
              description,
              moneyMovement: true,
              cashAmount: allocation.cashAmount,
              transferAmount: allocation.transferAmount,
              createdAt: new Date().toISOString(),
            };
            transaction.update(reference, {
              quantityAvailable: Number(current.quantityAvailable || 0) + quantity,
              quantityPurchased: Number(current.quantityPurchased || 0) + quantity,
              purchasePrice,
              purchaseDate,
              lots: [...lots, movement],
              status: "available",
              updatedAt: new Date(),
            });
          });
        } else if (perfume) {
          const quantityPurchased = Number(form.quantityPurchased.value);
          const previousPurchased = Number(perfume.quantityPurchased || perfume.quantityAvailable || 0);
          const previousAvailable = Number(perfume.quantityAvailable || 0);
          const quantityChange = quantityPurchased - previousPurchased;

          await updateRecord(userId, perfume.id, {
            name: form.name.value.trim(),
            brand: form.brand.value.trim(),
            presentation: form.presentation.value.trim(),
            supplier: form.supplier.value.trim(),
            purchasePrice: Number(form.purchasePrice.value),
            salePrice: Number(form.salePrice.value),
            purchaseDate: form.purchaseDate.value,
            lowStockAlert: Number(form.lowStockAlert.value),
            quantityPurchased,
            quantityAvailable: Math.max(0, previousAvailable + quantityChange),
            status: form.status.value,
            description: form.description.value.trim(),
          });
        } else {
          const quantity = Number(form.quantityPurchased.value);
          const purchasePrice = Number(form.purchasePrice.value);
          const allocation = readAllocations(form, quantity * purchasePrice);
          await createRecord(userId, {
            type: "perfume",
            name: form.name.value.trim(),
            brand: form.brand.value.trim(),
            presentation: form.presentation.value.trim(),
            supplier: form.supplier.value.trim(),
            purchasePrice,
            salePrice: Number(form.salePrice.value),
            purchaseDate: form.purchaseDate.value,
            lowStockAlert: Number(form.lowStockAlert.value),
            quantityPurchased: quantity,
            quantityAvailable: quantity,
            status: form.status.value,
            description: form.description.value.trim(),
            lots: [{
              type: "purchase",
              quantity,
              purchasePrice: Number(form.purchasePrice.value),
              purchaseDate: form.purchaseDate.value,
              description: form.description.value.trim(),
              moneyMovement: true,
              cashAmount: allocation.cashAmount,
              transferAmount: allocation.transferAmount,
              createdAt: new Date().toISOString(),
            }],
          });
        }
        backdrop.remove();
      } catch (error) {
        alert(error.message || "No fue posible guardar el registro.");
        submitButton.disabled = false;
      }
    });
  }

  addButton.addEventListener("click", () => openModal());

  table.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const perfume = perfumes.find((item) => item.id === button.dataset.id);
    if (!perfume) return;

    if (button.dataset.action === "purchase") openModal(perfume, "purchase");
    if (button.dataset.action === "edit") openModal(perfume, "edit");

    if (button.dataset.action === "archive") {
      if (!window.confirm(`¿Archivar "${perfume.name}"?`)) return;
      await updateRecord(userId, perfume.id, { status: "archived" });
    }

    if (button.dataset.action === "delete") {
      const hasSales = await new Promise((resolve) => {
        const unsubscribe = subscribeRecords(
          userId,
          (records) => {
            unsubscribe();
            resolve(records.some((record) => record.type === "sale" && record.perfumeId === perfume.id));
          },
          () => resolve(true),
        );
      });
      if (hasSales) {
        window.alert("Este perfume tiene ventas asociadas. Archívalo en lugar de eliminarlo.");
        return;
      }
      if (!window.confirm(`¿Eliminar "${perfume.name}"? Esta acción no se puede deshacer.`)) return;
      await removeRecord(userId, perfume.id);
    }
  });
}
