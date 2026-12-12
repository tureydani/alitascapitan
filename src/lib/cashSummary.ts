import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

export type CashSummary = {
  sessionId: number;
  openedAt: Date;
  closedAt: Date | null;
  openingAmount: number;
  cashSales: number;
  qrSales: number;
  cardSales: number;
  income: number;
  expense: number;
  expectedCash: number;
  countedAmount: number | null;
  difference: number | null;
};

type CashSummaryRow = {
  session_id: number;
  opened_at: Date;
  closed_at: Date | null;
  opening_amount: Prisma.Decimal;
  cash_sales: Prisma.Decimal;
  qr_sales: Prisma.Decimal;
  card_sales: Prisma.Decimal;
  income: Prisma.Decimal;
  expense: Prisma.Decimal;
  expected_cash: Prisma.Decimal;
  counted_amount: Prisma.Decimal | null;
  difference: Prisma.Decimal | null;
};

/** Reads one cash session's summary (sales by method, income/expense, expected vs. counted) from the `cash_summary` view. */
export async function getCashSummary(sessionId: number): Promise<CashSummary | null> {
  const rows = await prisma.$queryRaw<CashSummaryRow[]>`
    SELECT * FROM cash_summary WHERE session_id = ${sessionId}
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    sessionId: r.session_id,
    openedAt: r.opened_at,
    closedAt: r.closed_at,
    openingAmount: Number(r.opening_amount),
    cashSales: Number(r.cash_sales),
    qrSales: Number(r.qr_sales),
    cardSales: Number(r.card_sales),
    income: Number(r.income),
    expense: Number(r.expense),
    expectedCash: Number(r.expected_cash),
    countedAmount: r.counted_amount !== null ? Number(r.counted_amount) : null,
    difference: r.difference !== null ? Number(r.difference) : null,
  };
}
