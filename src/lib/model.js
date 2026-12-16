export function roundMoney(amount) {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function getPaidTotal(record) {
  return roundMoney(record.transactions.reduce((total, transaction) => total + transaction.amount, 0));
}

export function getRemaining(record, asOf = new Date()) {
  return roundMoney(record.installments.reduce(
    (total, installment) => total +
      Math.max(0, installment.amount - installment.paidAmount) +
      getInstallmentLateInterest(record, installment, asOf),
    0,
  ));
}

export function getProjectedProfit(record) {
  return roundMoney(record.totalDue - record.capital);
}

export function getInterestLevel(record) {
  return record.interestMethod === "declining" ? "low" : "high";
}

export function getInstallmentLateInterest(record, installment, asOf = new Date()) {
  const accrued = installment.lateInterestAccrued ?? 0;
  const alreadyPaid = installment.lateInterestPaid ?? 0;
  if (
    Number.isNaN(asOf.getTime()) ||
    record.kind !== "loan" ||
    !record.interestMethod ||
    record.interestRate <= 0 ||
    isInstallmentPaid(installment)
  ) {
    return roundMoney(Math.max(0, accrued - alreadyPaid));
  }

  const accrualStart = new Date(installment.lateInterestThrough ?? installment.dueAt);
  const lateDays = Math.max(
    0,
    Math.floor((toLocalDay(asOf).getTime() - toLocalDay(accrualStart).getTime()) / 86400000),
  );
  const unpaidPrincipal =
    (installment.principalAmount ?? installment.amount) -
    Math.max(0, installment.paidAmount - (installment.interestAmount ?? 0));
  const interestBase = record.interestMethod === "declining"
    ? Math.max(0, unpaidPrincipal)
    : record.capital;
  const newInterest = (interestBase * record.interestRate * lateDays) / 3000;
  return roundMoney(Math.max(0, accrued + newInterest - alreadyPaid));
}

export function getInstallmentBalance(record, installment, asOf = new Date()) {
  return roundMoney(
    Math.max(0, installment.amount - installment.paidAmount) +
    getInstallmentLateInterest(record, installment, asOf),
  );
}

export function isInstallmentPaid(installment) {
  return installment.paidAmount >= installment.amount - 0.01;
}

export function getRecordStatus(record, now = new Date()) {
  if (getRemaining(record, now) <= 0.01) return "paid";
  const today = toLocalDay(now).getTime();
  const hasLateInstallment = record.installments.some((installment) =>
    getInstallmentBalance(record, installment, now) > 0.01 &&
    toLocalDay(new Date(installment.dueAt)).getTime() < today,
  );
  return hasLateInstallment ? "overdue" : "active";
}

export function getPaymentTiming(transaction, installments) {
  const installment = installments.find((item) => item.id === transaction.installmentId);
  if (!installment) return "late";
  const paidDay = toLocalDay(new Date(transaction.paidAt)).getTime();
  const dueDay = toLocalDay(new Date(installment.dueAt)).getTime();
  if (paidDay < dueDay) return "early";
  if (paidDay > dueDay) return "late";
  return "on-time";
}

export function addCalendarMonths(date, months) {
  const result = new Date(date);
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, lastDay));
  return result;
}

export function createInstallments(totalDue, count, startAt, termMonths) {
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
    const amount = index === count - 1
      ? roundMoney(totalDue - baseAmount * (count - 1))
      : baseAmount;
    return { id: crypto.randomUUID(), amount, dueAt: dueAt.toISOString(), paidAmount: 0 };
  });
}

export function createLoanSchedule(capital, monthlyRate, termMonths, frequency, interestMethod, startAt) {
  if (
    !Number.isFinite(capital) ||
    capital <= 0 ||
    !Number.isFinite(monthlyRate) ||
    monthlyRate < 0 ||
    !Number.isInteger(termMonths) ||
    termMonths < 1 ||
    Number.isNaN(startAt.getTime())
  ) {
    throw new Error("Ingresa un capital, tasa y plazo válidos.");
  }

  const count = termMonths * (frequency === "monthly" ? 1 : 2);
  if (count > Math.floor(roundMoney(capital) * 100)) {
    throw new Error("El capital no alcanza para cubrir al menos un centavo por cuota.");
  }
  const periodRate = (monthlyRate / 100) / (frequency === "monthly" ? 1 : 2);
  if (!Number.isFinite(capital * (monthlyRate / 100) * termMonths)) {
    throw new Error("La tasa y el plazo exceden los montos que se pueden calcular.");
  }
  const endAt = addCalendarMonths(startAt, termMonths);
  const termLength = endAt.getTime() - startAt.getTime();
  const basePayment = interestMethod === "declining" && periodRate > 0
    ? (capital * periodRate) / (1 - (1 + periodRate) ** -count)
    : capital / count;
  if (!Number.isFinite(basePayment)) {
    throw new Error("La tasa y el plazo no producen una cuota válida.");
  }
  const totalFlatInterest = interestMethod === "flat"
    ? roundMoney(capital * (monthlyRate / 100) * termMonths)
    : 0;
  const basePrincipal = roundMoney(capital / count);
  const baseInterest = roundMoney(totalFlatInterest / count);
  let remainingPrincipal = roundMoney(capital);
  let totalDue = 0;

  const installments = Array.from({ length: count }, (_, index) => {
    const principalAmount = interestMethod === "flat"
      ? index === count - 1
        ? roundMoney(capital - basePrincipal * (count - 1))
        : basePrincipal
      : index === count - 1
        ? remainingPrincipal
        : roundMoney(basePayment - roundMoney(remainingPrincipal * periodRate));
    const interestAmount = interestMethod === "flat"
      ? index === count - 1
        ? roundMoney(totalFlatInterest - baseInterest * (count - 1))
        : baseInterest
      : roundMoney(remainingPrincipal * periodRate);
    const amount = roundMoney(principalAmount + interestAmount);
    const dueAt = new Date(startAt.getTime() + (termLength * (index + 1)) / count);
    remainingPrincipal = roundMoney(Math.max(0, remainingPrincipal - principalAmount));
    totalDue = roundMoney(totalDue + amount);
    return {
      id: crypto.randomUUID(),
      amount,
      dueAt: dueAt.toISOString(),
      paidAmount: 0,
      principalAmount,
      interestAmount,
    };
  });

  if (!Number.isFinite(totalDue) || installments.some((item) => item.amount <= 0)) {
    throw new Error("La tasa y el plazo no producen cuotas válidas.");
  }
  return { totalDue, installments };
}

export function toLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function toDateTimeLocal(date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function money(amount) {
  return new Intl.NumberFormat("es-NI", {
    style: "currency",
    currency: "NIO",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function dateTime(value) {
  return new Intl.DateTimeFormat("es-NI", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function dateOnly(value) {
  return new Intl.DateTimeFormat("es-NI", { dateStyle: "medium" }).format(new Date(value));
}
