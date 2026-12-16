import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
} from "firebase/firestore";
import {
  getInstallmentBalance,
  getInstallmentLateInterest,
  roundMoney,
} from "./model.js";

function recordsCollection(db, userId) {
  return collection(db, "users", userId, "records");
}

export function watchRecords(db, userId, onRecords, onError) {
  const recordsQuery = query(recordsCollection(db, userId), orderBy("createdAt", "desc"));
  return onSnapshot(
    recordsQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      onRecords(
        snapshot.docs.map((document) => ({ ...document.data(), id: document.id })),
        snapshot.metadata.fromCache,
      );
    },
    onError,
  );
}

export async function createRecord(db, userId, record) {
  await addDoc(recordsCollection(db, userId), record);
}

export async function registerPayment(db, userId, recordId, installmentId, amount, paidAt) {
  const documentRef = doc(db, "users", userId, "records", recordId);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(documentRef);
    if (!snapshot.exists()) throw new Error("No se encontró el registro seleccionado.");

    const record = snapshot.data();
    const installment = record.installments.find((item) => item.id === installmentId);
    if (!installment) throw new Error("No se encontró la cuota seleccionada.");

    const paymentDate = new Date(paidAt);
    if (Number.isNaN(paymentDate.getTime())) throw new Error("La fecha del abono no es válida.");
    const latestPaymentAt = record.transactions
      .filter((item) => item.installmentId === installmentId)
      .reduce(
        (latest, item) => Math.max(latest, new Date(item.paidAt).getTime()),
        Number.NEGATIVE_INFINITY,
      );
    if (paymentDate.getTime() < latestPaymentAt) {
      throw new Error("Registra los abonos de esta cuota en orden de fecha para calcular la mora.");
    }

    const outstanding = getInstallmentBalance(record, installment, paymentDate);
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding + 0.01) {
      throw new Error("El abono debe ser mayor que cero y no superar el saldo de la cuota más la mora.");
    }

    const lateInterestDue = getInstallmentLateInterest(record, installment, paymentDate);
    const lateInterestPaid = roundMoney(Math.min(amount, lateInterestDue));
    const scheduledAmount = roundMoney(amount - lateInterestPaid);
    const previousLateInterestPaid = installment.lateInterestPaid ?? 0;
    const lateInterestAccrued = roundMoney(lateInterestDue + previousLateInterestPaid);
    const dueAt = new Date(installment.dueAt);
    const previousInterestThrough = new Date(installment.lateInterestThrough ?? installment.dueAt);
    const lateInterestThrough =
      paymentDate.getTime() > Math.max(dueAt.getTime(), previousInterestThrough.getTime())
        ? paidAt
        : installment.lateInterestThrough ?? installment.dueAt;
    const payment = {
      id: crypto.randomUUID(),
      installmentId,
      amount: roundMoney(amount),
      paidAt,
      lateInterestPaid,
    };
    const installments = record.installments.map((item) =>
      item.id === installmentId
        ? {
            ...item,
            paidAmount: roundMoney(item.paidAmount + scheduledAmount),
            lateInterestAccrued,
            lateInterestPaid: roundMoney(previousLateInterestPaid + lateInterestPaid),
            lateInterestThrough,
          }
        : item,
    );
    transaction.update(documentRef, {
      installments,
      transactions: [...record.transactions, payment],
    });
  });
}
