const currency = new Intl.NumberFormat("es-NI", { style: "currency", currency: "NIO", maximumFractionDigits: 2 });

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

import { subscribeRecords } from "./records.js";

export function renderReports(container, userId) {
  let records = [];
  container.innerHTML = `
    <div class="module-toolbar">
      <select id="report-type" class="search-input" style="max-width:260px">
        <option value="sale">Ventas</option><option value="perfume">Inventario</option>
        <option value="loan">Préstamos</option><option value="payment">Pagos recibidos</option>
        <option value="expense">Gastos</option>
      </select>
      <div class="table-actions"><button id="report-export" class="button button-primary" type="button">Exportar Excel CSV</button><button id="report-print" class="button button-secondary" type="button">Imprimir</button></div>
    </div>
    <div id="report-table" class="table-wrap"></div>
  `;
  const table = container.querySelector("#report-table");
  const typeSelect = container.querySelector("#report-type");

  function currentRows() {
    return records.filter((r) => r.type === typeSelect.value);
  }

  function render() {
    const rows = currentRows();
    if (!rows.length) {
      table.innerHTML = `<div class="inventory-empty">No hay datos reales para este reporte.</div>`;
      return;
    }
    const columns = typeSelect.value === "sale"
      ? ["Fecha", "Cliente", "Perfume", "Cantidad", "Total", "Ganancia"]
      : typeSelect.value === "perfume"
        ? ["Nombre", "Marca", "Presentación", "Disponible", "Compra", "Venta"]
        : typeSelect.value === "loan"
          ? ["Persona", "Capital", "Saldo", "Inicio", "Vencimiento", "Tipo"]
          : typeSelect.value === "payment"
            ? ["Fecha", "Persona", "Cantidad", "Mora", "Interés", "Capital", "Método"]
            : ["Fecha", "Concepto", "Categoría", "Cantidad", "Método"];
    const body = rows.map((r) => {
      const values = typeSelect.value === "sale" ? [r.date, r.customerName, r.perfumeName, r.quantity, currency.format(r.total), currency.format(r.profit)]
        : typeSelect.value === "perfume" ? [r.name, r.brand, r.presentation, r.quantityAvailable, currency.format(r.purchasePrice), currency.format(r.salePrice)]
        : typeSelect.value === "loan" ? [r.personName, currency.format(r.principal), currency.format(r.balance), r.startDate, r.endDate, r.interestType]
        : typeSelect.value === "payment" ? [r.date, r.personName, currency.format(r.amount), currency.format(r.lateApplied), currency.format(r.interestApplied), currency.format(r.capitalApplied), r.method]
        : [r.date, r.concept, r.category, currency.format(r.amount), r.method];
      return `<tr>${values.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`;
    }).join("");
    table.innerHTML = `<table class="data-table"><thead><tr>${columns.map((column) => `<th>${column}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
  }

  typeSelect.addEventListener("change", render);
  subscribeRecords(userId, (items) => { records = items; render(); });
  container.querySelector("#report-export").addEventListener("click", () => {
    const rows = currentRows();
    if (!rows.length) return alert("No hay datos para exportar.");
    const fields = Object.keys(rows[0]).filter((key) => key !== "createdAt" && key !== "updatedAt");
    const csv = [fields.join(","), ...rows.map((row) => fields.map((field) => `"${String(row[field] ?? "").replaceAll('"', '""')}"`).join(","))].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aroma-cartera-${typeSelect.value}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  });
  container.querySelector("#report-print").addEventListener("click", () => window.print());
}
