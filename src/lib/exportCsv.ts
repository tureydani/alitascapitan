import { SaleRow, SaleStatus } from "@/types/admin";

const statusLabel: Record<SaleStatus, string> = {
  pagado: "Pagado",
  pendiente: "Pendiente",
  parcial: "Parcial",
  anulado: "Anulado",
};

function csvEscape(value: string): string {
  // Un valor que empieza con =, +, -, @ o un tab/CR se interpreta como
  // fórmula al abrirlo en Excel/Sheets (p.ej. un guestName "=cmd()");
  // el apóstrofe inicial lo neutraliza sin cambiar lo que se ve.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[";\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Descarga un CSV de ventas en el navegador, respetando las filas ya filtradas. */
export function exportSalesCsv(rows: SaleRow[]): void {
  // `;` como separador y BOM UTF-8: Excel en configuración regional
  // española asume ambos por defecto, o el acentuado se ve mal y las
  // columnas no se separan al abrir el archivo directamente.
  const header = ["Venta", "Fecha", "Cliente", "Método", "Monto", "Estado"];
  const lines = [header.join(";")];

  for (const row of rows) {
    lines.push(
      [
        String(row.orderId),
        new Date(row.refDate).toLocaleString(),
        row.customerName,
        row.methods.join(" + "),
        row.total.toFixed(2),
        statusLabel[row.status],
      ]
        .map(csvEscape)
        .join(";")
    );
  }

  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ventas_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
