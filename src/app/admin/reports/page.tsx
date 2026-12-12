"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";

type SalesReportRow = {
  day: string;
  orders: number;
  total: number;
  paid: number;
  pending: number;
};

export default function ReportsAdminPage() {
  const toast = useToast();
  const [rows, setRows] = useState<SalesReportRow[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = () => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    apiFetch<SalesReportRow[]>(`/api/reports/sales?${params.toString()}`)
      .then(setRows)
      .catch((e) => toast.error(e.message));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Reportes — Ventas diarias</h1>

      <Card className="p-4 mb-6 flex flex-wrap gap-2 items-end">
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className="border border-[var(--color-border)] rounded-lg px-3 py-2"
        />
        <button onClick={load} className="text-sm font-semibold text-[var(--color-primary)]">
          Filtrar
        </button>
      </Card>

      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[var(--color-bg)]">
            <tr>
              <th className="p-2 text-left">Día</th>
              <th className="p-2 text-left">Pedidos</th>
              <th className="p-2 text-left">Total</th>
              <th className="p-2 text-left">Pagado</th>
              <th className="p-2 text-left">Pendiente</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.day} className="border-t border-[var(--color-border)]">
                <td className="p-2">{r.day}</td>
                <td className="p-2">{r.orders}</td>
                <td className="p-2">Bs. {r.total.toFixed(2)}</td>
                <td className="p-2">Bs. {r.paid.toFixed(2)}</td>
                <td className="p-2">Bs. {r.pending.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
