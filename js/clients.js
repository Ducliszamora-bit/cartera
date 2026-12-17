import { createRecord, subscribeRecords, updateRecord, removeRecord } from "./records.js";

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function renderClients(container, userId) {
  let records = [];
  container.innerHTML = `
    <div class="module-toolbar">
      <input id="clients-search" class="search-input" type="search" placeholder="Buscar cliente por nombre o teléfono" />
      <button id="add-client" class="button button-primary" type="button">Registrar cliente</button>
    </div>
    <div id="clients-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#clients-table");
  const search = container.querySelector("#clients-search");

  function render() {
    const clients = records.filter((r) => r.type === "client");
    const term = search.value.trim().toLowerCase();
    const filtered = clients.filter((c) => !term || [c.name, c.phone, c.address].some((v) => String(v || "").toLowerCase().includes(term)));
    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${clients.length ? "No hay coincidencias." : "Todavía no hay clientes registrados."}</div>`;
      return;
    }
    table.innerHTML = `<table class="data-table"><thead><tr><th>Nombre</th><th>Teléfono</th><th>Dirección</th><th>Registro</th><th>Operaciones</th><th>Acciones</th></tr></thead><tbody>${filtered.map((client) => {
      const operations = records.filter((r) => r.clientId === client.id || r.customerName === client.name).length;
      return `<tr><td><strong>${escapeHtml(client.name)}</strong></td><td>${escapeHtml(client.phone)}</td><td>${escapeHtml(client.address)}</td><td>${escapeHtml(client.registeredAt)}</td><td>${operations}</td><td><div class="table-actions"><button class="table-button" type="button" data-edit="${client.id}">Editar</button><button class="table-button danger" type="button" data-delete="${client.id}">Eliminar</button></div></td></tr>`;
    }).join("")}</tbody></table>`;
  }

  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); });

  function openModal(client = null) {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>${client ? "Editar cliente" : "Registrar cliente"}</h2><form id="client-form" class="form-grid">
        <div class="field"><label>Nombre completo</label><input name="name" required value="${escapeHtml(client?.name || "")}" /></div>
        <div class="field"><label>Teléfono</label><input name="phone" value="${escapeHtml(client?.phone || "")}" /></div>
        <div class="field wide"><label>Dirección</label><input name="address" value="${escapeHtml(client?.address || "")}" /></div>
        <div class="field"><label>Fecha de registro</label><input name="registeredAt" type="date" value="${client?.registeredAt || new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field wide"><label>Observaciones</label><textarea name="notes">${escapeHtml(client?.notes || "")}</textarea></div>
        <div class="modal-actions wide"><button id="client-cancel" class="button button-secondary" type="button">Cancelar</button><button class="button button-primary" type="submit">Guardar</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = document.querySelector("#client-form");
    document.querySelector("#client-cancel").addEventListener("click", () => backdrop.remove());
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = {
        name: form.name.value.trim(), phone: form.phone.value.trim(), address: form.address.value.trim(),
        registeredAt: form.registeredAt.value, notes: form.notes.value.trim(),
      };
      if (!data.name) return;
      try {
        if (client) await updateRecord(userId, client.id, data);
        else await createRecord(userId, { type: "client", ...data });
        backdrop.remove();
      } catch (error) {
        alert(error.message);
      }
    });
  }

  container.querySelector("#add-client").addEventListener("click", () => openModal());
  table.addEventListener("click", async (event) => {
    const edit = event.target.closest("[data-edit]");
    const remove = event.target.closest("[data-delete]");
    if (edit) {
      const client = records.find((r) => r.id === edit.dataset.edit);
      if (client) openModal(client);
    }
    if (remove) {
      const client = records.find((r) => r.id === remove.dataset.delete);
      if (!client) return;
      const associated = records.some((r) => r.clientId === client.id || r.customerName === client.name);
      if (associated) return alert("El cliente tiene operaciones asociadas. No se puede eliminar.");
      if (confirm(`¿Eliminar a "${client.name}"?`)) await removeRecord(userId, client.id);
    }
  });
}
