"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";
import { CashMovement, CashSession, CashSummary, UserRole } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { OpenSessionModal } from "@/components/admin/caja/OpenSessionModal";
import { CloseSessionModal } from "@/components/admin/caja/CloseSessionModal";
import { CashMovementModal } from "@/components/admin/caja/CashMovementModal";

type SessionWithSummary = CashSession & { summary: CashSummary | null };

export default function CajaAdminPage() {
  const toast = useToast();
  const [role, setRole] = useState<UserRole | null>(null);
  const [currentSession, setCurrentSession] = useState<SessionWithSummary | null>(null);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [openModalOpen, setOpenModalOpen] = useState(false);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);

  const load = async () => {
    try {
      const { session } = await apiFetch<{ session: CashSession | null }>("/api/cash-sessions/current");
      if (session) {
        const full = await apiFetch<SessionWithSummary>(`/api/cash-sessions/${session.id}`);
        setCurrentSession(full);
        const mv = await apiFetch<CashMovement[]>(`/api/cash-movements?cashSessionId=${session.id}`);
        setMovements(mv);
      } else {
        setCurrentSession(null);
        setMovements([]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cargar la caja");
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    apiFetch<{ user: { role: UserRole } | null }>("/api/auth/me").then((d) =>
      setRole(d.user?.role ?? null)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-[var(--color-primary)]">Caja</h1>
        <Link href="/admin/caja/history" className="text-sm font-semibold text-[var(--color-primary)]">
          Ver historial de jornadas
        </Link>
      </div>

      {!currentSession ? (
        <Card className="p-4 mb-6">
          <p className="mb-3 text-[var(--color-text-muted)]">No hay una jornada de caja abierta.</p>
          {role === "admin" && <Button onClick={() => setOpenModalOpen(true)}>Abrir jornada</Button>}
        </Card>
      ) : (
        <Card className="p-4 mb-6">
          <p className="mb-2 text-[var(--color-text-muted)]">
            Jornada #{currentSession.id} — abierta {new Date(currentSession.openedAt).toLocaleString()}
          </p>
          {currentSession.summary && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm mb-3">
                <tbody>
                  <tr><td className="p-1">Apertura</td><td className="p-1 text-right">Bs. {currentSession.summary.openingAmount}</td></tr>
                  <tr><td className="p-1">Ventas efectivo</td><td className="p-1 text-right">Bs. {currentSession.summary.cashSales}</td></tr>
                  <tr><td className="p-1">Ventas QR</td><td className="p-1 text-right">Bs. {currentSession.summary.qrSales}</td></tr>
                  <tr><td className="p-1">Ventas tarjeta</td><td className="p-1 text-right">Bs. {currentSession.summary.cardSales}</td></tr>
                  <tr><td className="p-1">Ingresos</td><td className="p-1 text-right">Bs. {currentSession.summary.income}</td></tr>
                  <tr><td className="p-1">Egresos</td><td className="p-1 text-right">Bs. {currentSession.summary.expense}</td></tr>
                  <tr className="font-bold"><td className="p-1">Efectivo esperado</td><td className="p-1 text-right">Bs. {currentSession.summary.expectedCash}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          {role === "admin" && <Button onClick={() => setCloseModalOpen(true)}>Cerrar jornada</Button>}
        </Card>
      )}

      {currentSession && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="font-bold text-lg">Movimientos de caja</h2>
            <Button variant="secondary" onClick={() => setMoveModalOpen(true)}>
              Registrar ingreso/egreso
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th className="p-2">Tipo</th>
                  <th className="p-2">Monto</th>
                  <th className="p-2">Motivo</th>
                  <th className="p-2">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id} className="border-t border-[var(--color-border)]">
                    <td className="p-2">{m.type}</td>
                    <td className="p-2">Bs. {m.amount}</td>
                    <td className="p-2">{m.reason}</td>
                    <td className="p-2">{new Date(m.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <OpenSessionModal isOpen={openModalOpen} onClose={() => setOpenModalOpen(false)} onOpened={load} />
      {currentSession && currentSession.summary && (
        <CloseSessionModal
          isOpen={closeModalOpen}
          sessionId={currentSession.id}
          expectedCash={currentSession.summary.expectedCash}
          onClose={() => setCloseModalOpen(false)}
          onClosed={load}
        />
      )}
      <CashMovementModal isOpen={moveModalOpen} onClose={() => setMoveModalOpen(false)} onRegistered={load} />
    </div>
  );
}
