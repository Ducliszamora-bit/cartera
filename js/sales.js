import { createRecord, subscribeRecords, recordDocument, runTransaction } from "./records.js";
import { db } from "./firebase.js";
import { currency, escapeHtml, allocationFieldsHtml, bindAllocationFields, readAllocations } from "./financials.js";

function addDays(date, days) {
  const result = new Date(`${date}T12:00:00`);
  result.setDate(result.getDate() + days);
  return result.toISOString().slice(0, 10);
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
    const sales = records.filter((record) => record.type === "sale" && record.status !== "cancelled")
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || Number(b.sourceRow || 0) - Number(a.sourceRow || 0));
    const term = search.value.trim().toLowerCase();
    const filtered = sales.filter((sale) =>
      !term || [sale.customerName, sale.perfumeName].some((value) => String(value || "").toLowerCase().includes(term)),
    );
    if (!filtered.length) {
      table.innerHTML = `<div class="inventory-empty">${sales.length ? "No hay coincidencias." : "Todavía no hay ventas registradas."}</div>`;
      return;
    }
    table.innerHTML = `<table class="data-table"><thead><tr><th>Fecha</th><th>Cliente</th><th>Perfume</th><th>Cantidad</th><th>Total</th><th>Ganancia neta</th><th>Forma de pago</th><th>Saldo</th><th>Acciones</th></tr></thead><tbody>${filtered.map((sale) => {
      const count = Number(sale.installmentCount || 1);
      const balance = Number(sale.balance || 0);
      const paymentLabel = sale.historicalTerms !== undefined
        ? escapeHtml(sale.historicalTerms || "Forma no especificada")
        : count > 1 ? `${count} pagos sin interés` : escapeHtml(sale.paymentMethod || "Efectivo");
      return `<tr><td>${escapeHtml(sale.date)}</td><td>${escapeHtml(sale.customerName)}</td><td>${escapeHtml(sale.perfumeName)}</td><td>${Number(sale.quantity)}</td><td>${currency.format(Number(sale.total))}</td><td>${currency.format(Number(sale.netProfit ?? sale.profit))}</td><td>${paymentLabel}</td><td>${currency.format(balance)}</td><td><div class="table-actions">${sale.importHistory || count > 1 ? `<button class="table-button" type="button" data-detail="${sale.id}">Detalle</button>` : ""}${balance > 0 ? `<button class="table-button" type="button" data-payment="${sale.id}">Registrar abono</button>` : ""}<button class="table-button danger" type="button" data-cancel="${sale.id}">Cancelar</button></div></td></tr>`;
    }).join("")}</tbody></table>`;
  }
  search.addEventListener("input", render);
  subscribeRecords(userId, (items) => { records = items; render(); }, (error) => {
    table.innerHTML = `<div class="auth-message error">No fue posible cargar las ventas: ${escapeHtml(error.message)}</div>`;
  });

  container.querySelector("#add-sale").addEventListener("click", () => {
    document.body.insertAdjacentHTML("beforeend", `
      <div class="modal-backdrop"><section class="modal"><h2>Registrar venta</h2><form id="sale-form" class="form-grid">
        <div class="finance-help wide">Registra pedidos sin controlar existencias. Indica el costo y el precio acordado para cada venta.</div>
        <div class="field"><label>Perfume / producto</label><input name="perfumeName" required /></div>
        <div class="field"><label>Cliente</label><input name="customerName" required /></div>
        <div class="field"><label>Fecha</label><input name="date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
        <div class="field"><label>Cantidad</label><input name="quantity" type="number" min="1" step="1" required value="1" /></div>
        <div class="field"><label>Precio de compra unitario</label><input name="purchasePrice" type="number" min="0" step="0.01" required /></div>
        <div class="field"><label>Precio de venta unitario</label><input name="salePrice" type="number" min="0" step="0.01" required /></div>
        <div class="field"><label>Forma de venta</label><select name="installmentCount"><option value="1">Contado</option><option value="2">2 pagos sin interés</option><option value="3">3 pagos sin interés</option></select></div>
        <div class="field" data-cash-method><label>Recibido por</label><select name="paymentMethod"><option>Efectivo</option><option>Transferencia</option></select></div>
        <div class="field wide"><label>Observaciones</label><textarea name="notes"></textarea></div>
        <div class="wide"><div id="sale-installment-info" class="finance-help"></div></div>
        <div class="modal-actions wide"><button class="button button-secondary" type="button" data-close>Cancelar</button><button class="button button-primary" type="submit">Guardar venta</button></div>
      </form></section></div>
    `);
    const backdrop = document.querySelector(".modal-backdrop");
    const form = backdrop.querySelector("#sale-form");
    const installmentSelect = form.querySelector('[name="installmentCount"]');
    const info = form.querySelector("#sale-installment-info");

    function updateInstallmentInfo() {
      const count = Number(installmentSelect.value);
      form.querySelector("[data-cash-method]").hidden = count !== 1;
      info.textContent = count === 1
        ? "La venta se registra como cobrada al contado."
        : `Sin intereses. ${count} cuotas iguales, con vencimiento cada 15 días; la primera vence ${addDays(form.date.value, 15)}.`;
    }
    installmentSelect.addEventListener("change", updateInstallmentInfo);
    form.date.addEventListener("change", updateInstallmentInfo);
    updateInstallmentInfo();
    backdrop.querySelector("[data-close]").addEventListener("click", () => backdrop.remove());

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const perfumeName = form.perfumeName.value.trim();
      const quantity = Number(form.quantity.value);
      const purchasePrice = Number(form.purchasePrice.value);
      const salePrice = Number(form.salePrice.value);
      const installmentCount = Number(installmentSelect.value);
      if (!perfumeName || quantity < 1 || !Number.isInteger(quantity)) return alert("Indica el producto y una cantidad válida.");
      const total = Number((quantity * salePrice).toFixed(2));
      const profit = Number((quantity * (salePrice - purchasePrice)).toFixed(2));
      const schedule = installmentCount > 1
        ? Array.from({ length: installmentCount }, (_, index) => ({
          number: index + 1,
          dueDate: addDays(form.date.value, 15 * (index + 1)),
          payment: index === installmentCount - 1
            ? Number((total - Number((total / installmentCount).toFixed(2)) * (installmentCount - 1)).toFixed(2))
            : Number((total / installmentCount).toFixed(2)),
          amountPaid: 0,
          status: "pendiente",
        }))
        : [];
      const balance = installmentCount > 1 ? total : 0;
      const paymentMethod = installmentCount === 1 ? form.paymentMethod.value : "Crédito sin intereses";
      const allocations = installmentCount === 1
        ? paymentMethod === "Efectivo" ? { cashAmount: total, transferAmount: 0 } : { cashAmount: 0, transferAmount: total }
        : { cashAmount: 0, transferAmount: 0 };
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      try {
        await createRecord(userId, {
          type: "sale", orderBased: true, perfumeName, customerName: form.customerName.value.trim(),
          date: form.date.value, quantity, purchasePrice, salePrice, total, profit,
          paymentMethod, installmentCount, schedule, balance,
          cashAmount: allocations.cashAmount, transferAmount: allocations.transferAmount,
          notes: form.notes.value.trim(), status: "active",
        });
        backdrop.remove();
      } catch (error) {
        alert(error.message);
        submit.disabled = false;
      }
    });
  });

  table.addEventListener("click", (event) => {
    const detailButton = event.target.closest("[data-detail]");
    const paymentButton = event.target.closest("[data-payment]");
    const cancelButton = event.target.closest("[data-cancel]");
    if (detailButton) {
      const sale = records.find((item) => item.id === detailButton.dataset.detail);
      if (!sale) return;
      const schedule = sale.schedule || [];
      const importHistory = sale.importHistory;
      const historyNotes = String(importHistory?.notes || "")
        .replace(String(importHistory?.dateCorrection || ""), "")
        .trim();
      document.body.insertAdjacentHTML("beforeend", `
        <div class="modal-backdrop"><section class="modal"><h2>Pagos de ${escapeHtml(sale.customerName)}</h2>
          <p>Perfume: ${escapeHtml(sale.perfumeName)} · Total: ${currency.format(Number(sale.total))} · Saldo: ${currency.format(Number(sale.balance || 0))}</p>
          ${importHistory ? `
            <section class="finance-help">
              <strong>Historial importado de la hoja de ventas</strong><br>
              Total abonado en la hoja: ${currency.format(Number(importHistory.totalPaid || 0))} ·
              Saldo indicado: ${currency.format(Number(importHistory.sourceBalance || 0))} ·
              Transporte: ${currency.format(Number(importHistory.transport || 0))} ·
              Ganancia neta: ${currency.format(Number(importHistory.netProfit || 0))}
              ${importHistory.dateCorrection ? `<br>${escapeHtml(importHistory.dateCorrection)}` : ""}
              ${historyNotes ? `<br>Notas: ${escapeHtml(historyNotes)}` : ""}
              <p>Los cobros históricos son solo referencia; no modifican el saldo actual de efectivo ni de débito.</p>
            </section>
            <div class="table-wrap"><table class="data-table"><thead><tr><th>Abono de la hoja</th><th>Fecha</th><th>Monto</th></tr></thead><tbody>${(importHistory.payments || []).map((payment) => `<tr><td>${payment.number}</td><td>${escapeHtml(payment.date || "Sin fecha")}</td><td>${currency.format(Number(payment.amount || 0))}</td></tr>`).join("") || `<tr><td colspan="3">No hay abonos detallados en la hoja.</td></tr>`}</tbody></table></div>
          ` : ""}
          ${schedule.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Pago</th><th>Vence</th><th>Monto</th><th>Abonado</th><th>Pendiente</th><th>Estado</th></tr></thead><tbody>${schedule.map((row) => `<tr><td>${row.number}</td><td>${escapeHtml(row.dueDate || "Sin fecha")}</td><td>${currency.format(Number(row.payment))}</td><td>${currency.format(Number(row.amountPaid || 0))}</td><td>${currency.format(Math.max(0, Number(row.payment) - Number(row.amountPaid || 0)))}</td><td>${escapeHtml(row.status || "pendiente")}</td></tr>`).join("")}</tbody></table></div>` : ""}
          <div class="modal-actions"><button class="button button-secondary" type="button" data-close>Listo</button></div>
        </section></div>
      `);
      const backdrop = document.querySelector(".modal-backdrop");
      backdrop.querySelector("[data-close]").addEventListener("click", () => backdrop.remove());
      return;
    }
    if (paymentButton) {
      const sale = records.find((item) => item.id === paymentButton.dataset.payment);
      if (!sale) return;
      document.body.insertAdjacentHTML("beforeend", `
        <div class="modal-backdrop"><section class="modal"><h2>Registrar abono de venta</h2><p>Cliente: ${escapeHtml(sale.customerName)} · Saldo: ${currency.format(Number(sale.balance))}</p>
          <form id="sale-payment-form" class="form-grid">
            <div class="field"><label>Fecha de pago</label><input name="date" type="date" required value="${new Date().toISOString().slice(0, 10)}" /></div>
            <div class="field"><label>Cantidad recibida</label><input name="amount" type="number" min="0.01" max="${Number(sale.balance)}" step="0.01" required /></div>
            ${allocationFieldsHtml()}
            <div class="field wide"><label>Observaciones</label><textarea name="notes"></textarea></div>
            <div class="modal-actions wide"><button class="button button-secondary" type="button" data-close>Cancelar</button><button class="button button-primary" type="submit">Aplicar abono</button></div>
          </form>
        </section></div>
      `);
      const backdrop = document.querySelector(".modal-backdrop");
      const form = backdrop.querySelector("#sale-payment-form");
      bindAllocationFields(form);
      backdrop.querySelector("[data-close]").addEventListener("click", () => backdrop.remove());
      form.addEventListener("submit", async (submitEvent) => {
        submitEvent.preventDefault();
        const amount = Number(form.amount.value);
        if (amount <= 0 || amount > Number(sale.balance)) return alert("El abono debe ser positivo y no superar el saldo.");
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
            const saleRef = recordDocument(userId, sale.id);
            const snapshot = await transaction.get(saleRef);
            if (!snapshot.exists()) throw new Error("La venta ya no existe.");
            const current = snapshot.data();
            if (amount > Number(current.balance || 0)) throw new Error("El abono supera el saldo actual.");
            let remaining = amount;
            const schedule = (current.schedule || []).map((row) => ({ ...row }));
            const scheduledBalance = schedule.reduce((sum, row) => sum + Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0)), 0);
            if (scheduledBalance < Number(current.balance || 0)) {
              schedule.push({
                number: schedule.length + 1,
                dueDate: "",
                payment: Number((Number(current.balance || 0) - scheduledBalance).toFixed(2)),
                amountPaid: 0,
                status: "pendiente",
              });
            }
            for (const row of schedule) {
              const due = Math.max(0, Number(row.payment || 0) - Number(row.amountPaid || 0));
              const applied = Math.min(remaining, due);
              row.amountPaid = Number((Number(row.amountPaid || 0) + applied).toFixed(2));
              if (row.amountPaid + 0.005 >= Number(row.payment || 0)) row.status = "pagada";
              remaining = Number((remaining - applied).toFixed(2));
              if (remaining <= 0) break;
            }
            if (remaining > 0.01) throw new Error("No se pudo aplicar el monto completo a las cuotas.");
            const newBalance = Number(Math.max(0, Number(current.balance || 0) - amount).toFixed(2));
            const paymentRef = recordDocument(userId, `salePayment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
            transaction.set(paymentRef, {
              type: "salePayment", saleId: sale.id, customerName: current.customerName, perfumeName: current.perfumeName,
              date: form.date.value, amount, method: allocation.method, cashAmount: allocation.cashAmount,
              transferAmount: allocation.transferAmount, notes: form.notes.value.trim(),
              createdAt: new Date(), updatedAt: new Date(),
            });
            transaction.update(saleRef, { schedule, balance: newBalance, status: newBalance <= 0 ? "paid" : "partial", updatedAt: new Date() });
          });
          backdrop.remove();
        } catch (error) {
          alert(`No fue posible registrar el abono: ${error.message}`);
          submit.disabled = false;
        }
      });
      return;
    }
    if (cancelButton) {
      const sale = records.find((item) => item.id === cancelButton.dataset.cancel);
      if (!sale || !confirm("¿Cancelar esta venta y revertir los abonos recibidos?")) return;
      const received = records.filter((record) => record.type === "salePayment" && record.saleId === sale.id);
      const refund = received.reduce((totals, payment) => {
        if (Number.isFinite(Number(payment.cashAmount)) && Number.isFinite(Number(payment.transferAmount))) {
          totals.cash += Number(payment.cashAmount || 0);
          totals.transfer += Number(payment.transferAmount || 0);
        } else if (payment.method === "Efectivo") totals.cash += Number(payment.amount || 0);
        else if (payment.method === "Transferencia") totals.transfer += Number(payment.amount || 0);
        return totals;
      }, { cash: 0, transfer: 0 });
      runTransaction(db, async (transaction) => {
        const saleRef = recordDocument(userId, sale.id);
        transaction.update(saleRef, { status: "cancelled", cancelledAt: new Date(), updatedAt: new Date() });
        if (refund.cash || refund.transfer) {
          const refundRef = recordDocument(userId, `saleRefund_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
          transaction.set(refundRef, {
            type: "saleRefund", saleId: sale.id, amount: refund.cash + refund.transfer,
            cashAmount: refund.cash, transferAmount: refund.transfer, createdAt: new Date(), updatedAt: new Date(),
          });
        }
      }).catch((error) => alert(`No fue posible cancelar la venta: ${error.message}`));
    }
  });
}
