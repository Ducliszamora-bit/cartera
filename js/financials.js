export const currency = new Intl.NumberFormat("es-NI", {
  style: "currency",
  currency: "NIO",
  maximumFractionDigits: 2,
});

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function allocationFieldsHtml(method = "Efectivo", cashAmount = 0, transferAmount = 0) {
  const isHybrid = method === "Híbrido" || method === "Híbrido (efectivo y transferencia)";
  return `
    <div class="field"><label>Forma de pago</label><select name="fundingMethod">
      <option${method === "Efectivo" ? " selected" : ""}>Efectivo</option>
      <option${method === "Transferencia" ? " selected" : ""}>Transferencia</option>
      <option${isHybrid ? " selected" : ""}>Híbrido (efectivo y transferencia)</option>
    </select></div>
    <div class="field funding-split" hidden><label>Parte en efectivo</label><input name="cashPart" type="number" min="0" step="0.01" value="${Number(cashAmount) || 0}" /></div>
    <div class="field funding-split" hidden><label>Parte por transferencia</label><input name="transferPart" type="number" min="0" step="0.01" value="${Number(transferAmount) || 0}" /></div>
  `;
}

export function bindAllocationFields(form) {
  const method = form.querySelector('[name="fundingMethod"]');
  const splitFields = form.querySelectorAll(".funding-split");
  if (!method || !splitFields.length) return;
  const update = () => {
    splitFields.forEach((field) => { field.hidden = method.value !== "Híbrido (efectivo y transferencia)"; });
  };
  method.addEventListener("change", update);
  update();
}

export function readAllocations(form, amount) {
  const method = form.querySelector('[name="fundingMethod"]')?.value || "Otro";
  let cashAmount = 0;
  let transferAmount = 0;
  if (method === "Efectivo") cashAmount = amount;
  if (method === "Transferencia") transferAmount = amount;
  if (method === "Híbrido (efectivo y transferencia)") {
    cashAmount = Number(form.querySelector('[name="cashPart"]').value);
    transferAmount = Number(form.querySelector('[name="transferPart"]').value);
    if (cashAmount < 0 || transferAmount < 0 || Math.abs(cashAmount + transferAmount - amount) > 0.01) {
      throw new Error("La suma de efectivo y transferencia debe coincidir con el total.");
    }
  }
  return { method, cashAmount: Number(cashAmount.toFixed(2)), transferAmount: Number(transferAmount.toFixed(2)) };
}

function legacyAllocation(record, amount) {
  if (record.method === "Efectivo" || record.paymentMethod === "Efectivo") return { cash: amount, transfer: 0 };
  if (record.method === "Transferencia" || record.paymentMethod === "Transferencia") return { cash: 0, transfer: amount };
  return { cash: 0, transfer: 0 };
}

function timestampMilliseconds(value) {
  if (value?.toMillis) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return new Date(value || 0).getTime();
}

export function calculateMoneyBalances(records) {
  const settings = records.find((record) => record.type === "financeSettings") || {};
  const effectiveFrom = timestampMilliseconds(settings.effectiveFrom || settings.createdAt);
  let cash = Number(settings.cashBalance || 0);
  let transfer = Number(settings.transferBalance || 0);
  const add = (record, amount, direction = 1) => {
    const allocation = Number.isFinite(Number(record.cashAmount)) || Number.isFinite(Number(record.transferAmount))
      ? { cash: Number(record.cashAmount || 0), transfer: Number(record.transferAmount || 0) }
      : legacyAllocation(record, amount);
    cash += direction * allocation.cash;
    transfer += direction * allocation.transfer;
  };

  records.forEach((record) => {
    if (record.type === "financeSettings") return;
    if (record.type === "perfume") {
      (record.lots || []).filter((lot) => lot.moneyMovement && timestampMilliseconds(lot.createdAt) > effectiveFrom).forEach((lot) => {
        cash -= Number(lot.cashAmount || 0);
        transfer -= Number(lot.transferAmount || 0);
      });
      return;
    }
    if (timestampMilliseconds(record.createdAt) <= effectiveFrom) return;
    if (record.type === "sale" && record.status !== "cancelled" && Number(record.installmentCount || 1) === 1) {
      add(record, Number(record.total || 0));
    } else if (record.type === "salePayment") {
      add(record, Number(record.amount || 0));
    } else if (record.type === "saleRefund") {
      add(record, Number(record.amount || 0), -1);
    } else if (record.type === "payment") {
      add(record, Number(record.amount || 0));
    } else if (record.type === "loan" && (record.cashDisbursed || record.transferDisbursed)) {
      cash -= Number(record.cashDisbursed || 0);
      transfer -= Number(record.transferDisbursed || 0);
    } else if (record.type === "expense") {
      add(record, Number(record.amount || 0), -1);
    } else if (record.type === "debtPayment") {
      cash -= Number(record.cashAmount || 0);
      transfer -= Number(record.transferAmount || 0);
    }
  });
  return { cash: Number(cash.toFixed(2)), transfer: Number(transfer.toFixed(2)) };
}
