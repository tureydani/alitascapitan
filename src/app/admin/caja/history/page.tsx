"use client";

import { Fragment, useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { CashSession, CashSummary } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";

type SessionWithSummary = CashSession & { summary: CashSummary | null };

export default function CajaHistoryPage() {
  const toast = useToast();
  const [sessions, setSessions] = useState<CashSession[]>([]);
  const [expanded, setExpanded] = useState<SessionWithSummary | null>(null);

  useEffect(() => {
    apiFetch<CashSession[]>("/api/cash-sessions")
      .then(setSessions)
      .catch((e) => toast.error(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = async (session: CashSession) => {
    if (expanded?.id === session.id) {
      setExpanded(null);
      return;
    }
    try {
      const full = await apiFetch<SessionWithSummary>(`/api/cash-sessions/${session.id}`);
      setExpanded(full);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cargar el resumen de la jornada");
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Historial de jornadas</h1>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--color-bg)]">
            <tr>
              <th className="p-2 text-left">#</th>
              <th className="p-2 text-left">Apertura</th>
              <th className="p-2 text-left">Cierre</th>
              <th className="p-2 text-left">Estado</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <Fragment key={s.id}>
                <tr
                  className="border-t border-[var(--color-border)] cursor-pointer"
                  onClick={() => toggle(s)}
                >
                  <td className="p-2">{s.id}</td>
                  <td className="p-2">{new Date(s.openedAt).toLocaleString()}</td>
                  <td className="p-2">{s.closedAt ? new Date(s.closedAt).toLocaleString() : "—"}</td>
                  <td className="p-2">{s.closedAt ? "Cerrada" : "Abierta"}</td>
                </tr>
                {expanded?.id === s.id && expanded.summary && (
                  <tr className="border-t border-[var(--color-border)] bg-[var(--color-bg)]">
                    <td colSpan={4} className="p-3">
                      <table className="w-full text-sm">
                        <tbody>
                          <tr><td className="p-1">Apertura</td><td className="p-1 text-right">Bs. {expanded.summary.openingAmount}</td></tr>
                          <tr><td className="p-1">Ventas efectivo</td><td className="p-1 text-right">Bs. {expanded.summary.cashSales}</td></tr>
                          <tr><td className="p-1">Ventas QR</td><td className="p-1 text-right">Bs. {expanded.summary.qrSales}</td></tr>
                          <tr><td className="p-1">Ventas tarjeta</td><td className="p-1 text-right">Bs. {expanded.summary.cardSales}</td></tr>
                          <tr><td className="p-1">Ingresos</td><td className="p-1 text-right">Bs. {expanded.summary.income}</td></tr>
                          <tr><td className="p-1">Egresos</td><td className="p-1 text-right">Bs. {expanded.summary.expense}</td></tr>
                          <tr className="font-bold"><td className="p-1">Efectivo esperado</td><td className="p-1 text-right">Bs. {expanded.summary.expectedCash}</td></tr>
                          {expanded.summary.countedAmount !== null && (
                            <>
                              <tr><td className="p-1">Monto contado</td><td className="p-1 text-right">Bs. {expanded.summary.countedAmount}</td></tr>
                              <tr className="font-bold">
                                <td className="p-1">Diferencia</td>
                                <td className="p-1 text-right">Bs. {expanded.summary.difference}</td>
                              </tr>
                            </>
                          )}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
