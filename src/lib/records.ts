import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  type Firestore,
} from "firebase/firestore";
import type {
  NewPortfolioRecord,
  PaymentTransaction,
  PortfolioRecord,
} from "./model";
import { roundMoney } from "./model";

function recordsCollection(db: Firestore, userId: string) {
  return collection(db, "users", userId, "records");
}

export function watchRecords(
  db: Firestore,
  userId: string,
  onRecords: (records: PortfolioRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  const recordsQuery = query(recordsCollection(db, userId), orderBy("createdAt", "desc"));

  return onSnapshot(
    recordsQuery,
    (snapshot) => {
      onRecords(
        snapshot.docs.map((document) => ({
          ...document.data(),
          id: document.id,
        })) as PortfolioRecord[],
      );
    },
    (error) => onError(error),
  );
}

export async function createRecord(
  db: Firestore,
  userId: string,
  record: NewPortfolioRecord,
): Promise<void> {
  await addDoc(recordsCollection(db, userId), record);
}

export async function registerPayment(
  db: Firestore,
  userId: string,
  recordId: string,
  installmentId: string,
  amount: number,
  paidAt: string,
): Promise<void> {
  const documentRef = doc(db, "users", userId, "records", recordId);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(documentRef);
    if (!snapshot.exists()) throw new Error("No se encontró el registro seleccionado.");

    const record = snapshot.data() as PortfolioRecord;
    const installment = record.installments.find((item) => item.id === installmentId);
    if (!installment) throw new Error("No se encontró la cuota seleccionada.");

    const outstanding = roundMoney(installment.amount - installment.paidAmount);
    if (amount <= 0 || amount > outstanding + 0.01) {
      throw new Error("El abono debe ser mayor que cero y no superar el saldo de la cuota.");
    }

    const payment: PaymentTransaction = {
      id: crypto.randomUUID(),
      installmentId,
      amount: roundMoney(amount),
      paidAt,
    };
    const installments = record.installments.map((item) =>
      item.id === installmentId
        ? { ...item, paidAmount: roundMoney(item.paidAmount + payment.amount) }
        : item,
    );

    transaction.update(documentRef, {
      installments,
      transactions: [...record.transactions, payment],
    });
  });
}
