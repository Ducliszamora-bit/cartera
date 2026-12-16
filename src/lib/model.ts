export type RecordKind = "perfume" | "loan";
export type LoanFrequency = "monthly" | "biweekly";

export interface Installment {
  id: string;
  amount: number;
  dueAt: string;
  paidAmount: number;
}

export interface PaymentTransaction {
  id: string;
  installmentId: string;
  amount: number;
  paidAt: string;
}

export interface PortfolioRecord {
  id: string;
  kind: RecordKind;
  customerName: string;
  description: string;
  supplier: string;
  capital: number;
  totalDue: number;
  interestRate: number;
  termMonths: number;
  frequency: LoanFrequency | "custom";
  createdAt: string;
  installments: Installment[];
  transactions: PaymentTransaction[];
}

export type NewPortfolioRecord = Omit<PortfolioRecord, "id">;

export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function getPaidTotal(record: PortfolioRecord): number {
  return roundMoney(
    record.transactions.reduce((total, transaction) => total + transaction.amount, 0),
  );
}

export function getRemaining(record: PortfolioRecord): number {
  return roundMoney(Math.max(0, record.totalDue - getPaidTotal(record)));
}

export function getProjectedProfit(record: PortfolioRecord): number {
  return roundMoney(record.totalDue - record.capital);
}

export function isInstallmentPaid(installment: Installment): boolean {
  return installment.paidAmount >= installment.amount - 0.01;
}

export function getRecordStatus(
  record: PortfolioRecord,
  now = new Date(),
): "paid" | "overdue" | "active" {
  if (getRemaining(record) <= 0.01) return "paid";

  const today = toLocalDay(now).getTime();
  const hasLateInstallment = record.installments.some(
    (installment) =>
      !isInstallmentPaid(installment) &&
      toLocalDay(new Date(installment.dueAt)).getTime() < today,
  );

  return hasLateInstallment ? "overdue" : "active";
}

export function getPaymentTiming(
  transaction: PaymentTransaction,
  installments: Installment[],
): "early" | "on-time" | "late" {
  const installment = installments.find((item) => item.id === transaction.installmentId);
  if (!installment) return "late";

  const paidDay = toLocalDay(new Date(transaction.paidAt)).getTime();
  const dueDay = toLocalDay(new Date(installment.dueAt)).getTime();
  if (paidDay < dueDay) return "early";
  if (paidDay > dueDay) return "late";
  return "on-time";
}

export function addCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, lastDay));
  return result;
}

export function createInstallments(
  totalDue: number,
  count: number,
  startAt: Date,
  termMonths: number,
): Installment[] {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    !Number.isInteger(termMonths) ||
    (termMonths < 1 && !(termMonths === 0 && count === 1))
  ) {
    throw new Error("El plazo y el número de cuotas deben ser enteros mayores que cero.");
  }
  if (count > Math.floor(roundMoney(totalDue) * 100)) {
    throw new Error("El total acordado no alcanza para cubrir al menos un centavo por cuota.");
  }

  const endAt = addCalendarMonths(startAt, termMonths);
  const termLength = endAt.getTime() - startAt.getTime();
  const baseAmount = roundMoney(totalDue / count);

  return Array.from({ length: count }, (_, index) => {
    const dueAt = new Date(startAt.getTime() + (termLength * (index + 1)) / count);
    const amount =
      index === count - 1
        ? roundMoney(totalDue - baseAmount * (count - 1))
        : baseAmount;

    return {
      id: crypto.randomUUID(),
      amount,
      dueAt: dueAt.toISOString(),
      paidAmount: 0,
    };
  });
}

export function toLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function toDateTimeLocal(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function money(amount: number): string {
  return new Intl.NumberFormat("es-NI", {
    style: "currency",
    currency: "NIO",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function dateTime(value: string): string {
  return new Intl.DateTimeFormat("es-NI", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function dateOnly(value: string): string {
  return new Intl.DateTimeFormat("es-NI", { dateStyle: "medium" }).format(new Date(value));
}
