import { Order, Settings } from "@/types/admin";

const paymentMethodLabel: Record<string, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  qr: "QR",
};

const orderTypeLabel: Record<string, string> = {
  para_llevar: "Para llevar",
  en_local: "En local",
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function orderCode(order: Order): string {
  if (order.dailyNumber == null) return `V-${String(order.id).padStart(6, "0")}`;
  // La fecha del código se toma de la apertura de la jornada, no del pedido:
  // dailyNumber se numera por jornada de caja, no por día calendario, así
  // que una jornada abierta pasada la medianoche debe mostrar la misma
  // fecha en todos sus tickets aunque algunos se hayan creado ya al día
  // siguiente.
  const d = new Date(order.cashSession?.openedAt ?? order.createdAt);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear() % 100).padStart(2, "0");
  return `V-${dd}${mm}${yy}-${String(order.dailyNumber).padStart(3, "0")}`;
}

/**
 * Builds a self-contained receipt HTML document and sends it to the
 * browser's print dialog in a new window. This is the only printing method
 * that works regardless of hardware: the app runs in the cloud and can
 * never talk to a printer directly, so the browser on the till — wired to
 * whatever printer Windows has configured as default (USB or network
 * thermal included) — has to be the one to print.
 */
export function printReceipt(order: Order, settings: Settings): void {
  // Uses frozen data only (item.description, item.unitPrice, order.discount):
  // all immutable once the order has an active payment, so a reprint always
  // matches what was sold even if products were renamed since.
  const subtotal = order.orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const discount = order.discount;
  const total = Math.max(subtotal - discount, 0);
  const activePayments = order.payments.filter((p) => !p.voidedAt);
  const paid = activePayments.reduce((sum, p) => sum + p.amount, 0);
  const pending = Math.max(total - paid, 0);

  const paymentTotals = new Map<string, number>();
  for (const p of activePayments) {
    paymentTotals.set(p.method, (paymentTotals.get(p.method) ?? 0) + p.amount);
  }

  const status = pending > 0 ? (paid > 0 ? "PAGO PARCIAL" : "PENDIENTE") : "PAGADO";
  const clientName =
    order.customerId === null ? order.guestName?.trim() || "Cliente ocasional" : order.customer?.name ?? "Cliente";
  const createdAt = new Date(order.createdAt);

  const itemsHtml = order.orderItems
    .map(
      (item) => `
        <div class="row item-row">
          <span class="item-name">${item.quantity}x ${escapeHtml(item.description)}</span>
          <span class="item-price">${(item.unitPrice * item.quantity).toFixed(2)}</span>
        </div>
        ${item.note ? `<div class="note">${escapeHtml(item.note)}</div>` : ""}
      `
    )
    .join("");

  // Recepción no necesita precios, solo qué preparar/entregar.
  const itemsHtmlNoPrice = order.orderItems
    .map(
      (item) => `
        <div class="row"><span>${item.quantity}x ${escapeHtml(item.description)}</span></div>
        ${item.note ? `<div class="note">${escapeHtml(item.note)}</div>` : ""}
      `
    )
    .join("");

  const paymentHtml = settings.showPaymentBreakdown
    ? Array.from(paymentTotals.entries())
        .map(
          ([method, amount]) => `
            <div class="row">
              <span>${paymentMethodLabel[method] ?? method}</span>
              <span>${amount.toFixed(2)} Bs</span>
            </div>
          `
        )
        .join("")
    : "";

  // `copyLabel` marca de qué copia se trata cuando se imprime el ticket
  // doble (una para el cliente, otra para que se quede en el local);
  // `pageBreak` fuerza que la siguiente copia empiece en una página nueva
  // para que la impresora térmica las corte como tickets separados.
  const buildTicket = (copyLabel: string | null, pageBreak: boolean) => `
    <div class="ticket" style="${pageBreak ? "page-break-after: always;" : ""}">
      ${copyLabel ? `<p class="center copy-label">${escapeHtml(copyLabel)}</p>` : ""}
      <h1>${escapeHtml(settings.businessName || "")}</h1>
      ${settings.showBusinessAddress && settings.businessAddress ? `<p class="center muted">${escapeHtml(settings.businessAddress)}</p>` : ""}
      ${settings.showBusinessPhone && settings.businessPhone ? `<p class="center muted">${escapeHtml(settings.businessPhone)}</p>` : ""}
      <p class="center section-title">COMPROBANTE DE VENTA</p>
      <div class="divider"></div>
      <div class="row"><span>N.º Venta</span><span>${orderCode(order)}</span></div>
      <div class="row"><span>Fecha</span><span>${createdAt.toLocaleDateString("es-BO")}</span></div>
      <div class="row"><span>Hora</span><span>${createdAt.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" })}</span></div>
      ${settings.showClientName ? `<div class="row"><span>Cliente</span><span>${escapeHtml(clientName)}</span></div>` : ""}
      ${settings.showOrderType ? `<div class="row"><span>Tipo de pedido</span><span>${orderTypeLabel[order.orderType]}</span></div>` : ""}
      <div class="divider"></div>
      <p class="section-title">PRODUCTOS</p>
      ${itemsHtml}
      <div class="divider"></div>
      <div class="row"><span>Subtotal</span><span>${subtotal.toFixed(2)} Bs</span></div>
      ${discount > 0 ? `<div class="row"><span>Descuento</span><span>${discount.toFixed(2)} Bs</span></div>` : ""}
      <div class="divider"></div>
      <div class="row total"><span>TOTAL</span><span>${total.toFixed(2)} Bs</span></div>
      <div class="divider"></div>
      ${settings.showPaymentBreakdown ? `<p class="section-title">FORMA DE PAGO</p>${paymentHtml}` : ""}
      ${pending > 0 ? `<div class="row"><strong>Saldo pendiente</strong><strong>${pending.toFixed(2)} Bs</strong></div>` : ""}
      <div class="row"><span>Estado</span><span><strong>${status}</strong></span></div>
      <div class="divider"></div>
      ${settings.showFooterMessage ? `<p class="center">${escapeHtml(settings.footerMessage)}</p>` : ""}
      <p class="center muted footer">Comprobante interno de venta.</p>
    </div>
  `;

  // La copia de recepción es para quien prepara/entrega el pedido, no para
  // contabilidad: lleva solo lo necesario para ubicar y armar el pedido
  // (ID, hora, cliente, tipo de pedido y productos), sin precios, forma de
  // pago ni mensajes de cierre, para ahorrar papel.
  const buildReceptionTicket = () => `
    <div class="ticket">
      <p class="center copy-label">COPIA RECEPCIÓN</p>
      <p class="center section-title">NOTA DE RECEPCIÓN</p>
      <div class="divider"></div>
      <div class="row"><span>N.º Venta</span><span>${orderCode(order)}</span></div>
      <div class="row"><span>Hora</span><span>${createdAt.toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit" })}</span></div>
      ${settings.showClientName ? `<div class="row"><span>Cliente</span><span>${escapeHtml(clientName)}</span></div>` : ""}
      ${settings.showOrderType ? `<div class="row"><span>Tipo de pedido</span><span>${orderTypeLabel[order.orderType]}</span></div>` : ""}
      <div class="divider"></div>
      <p class="section-title">PRODUCTOS</p>
      ${itemsHtmlNoPrice}
    </div>
  `;

  const ticketsHtml = settings.printDuplicate
    ? buildTicket("COPIA CLIENTE", true) + buildReceptionTicket()
    : buildTicket(null, false);

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Comprobante ${orderCode(order)}</title>
<style>
  /* Fuerza el tamaño de página al ancho real del rollo térmico. Sin esto,
     el navegador usa el tamaño de papel configurado en el driver de Windows
     (A4/Carta por defecto), y el ticket de 80mm termina encogido en una
     esquina de esa hoja gigante en vez de ocupar todo el ancho del rollo. */
  @page { size: ${settings.paperWidthMm}mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: ${settings.paperWidthMm}mm;
    font-family: "Courier New", monospace;
    font-size: 12px;
    font-weight: bold;
    color: #000;
  }
  /* Negrita en todo el ticket: en impresión térmica, un trazo más grueso
     cubre más puntos por carácter, así que se ve legible incluso con la
     densidad de la impresora baja o el rollo ya algo gastado. El gris
     (#333) tampoco se ve bien en térmica (no hay medios tonos reales), por
     eso el texto secundario queda en negro igual, solo un poco más chico. */
  /* El ticket se ancla a la izquierda en vez de centrarse: en la práctica
     el cabezal de estas térmicas arranca pegado al borde físico izquierdo
     del rollo, no centrado, así que un margen simétrico igual no evita que
     el lado derecho se corte. Se deja un colchón grande (~12mm) libre a la
     derecha, que queda en blanco sin imprimir nada — inofensivo frente a
     perder el último carácter de cada línea. */
  .ticket { width: calc(${settings.paperWidthMm}mm - 14mm); margin: 0 0 0 2mm; padding: 2mm; }
  h1 { font-size: 15px; text-align: center; margin: 0 0 2px; }
  .center { text-align: center; }
  .muted { color: #000; }
  .copy-label { font-weight: bold; letter-spacing: 1px; margin: 0 0 4px; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  /* Los nombres de producto largos se envuelven en varias líneas; sin
     flex-wrap el precio se queda pegado en la primera línea en vez de
     bajar junto con el nombre. min-width: 0 deja que el nombre se achique
     y envuelva en vez de forzar al precio a su propia línea siempre, y
     margin-left: auto lo mantiene pegado a la derecha tanto si comparte
     línea con el nombre como si queda en una línea propia. align-items:
     flex-end es necesario además de flex-wrap: por defecto los elementos
     flex se estiran (stretch) a la altura de la fila, y el precio (una
     sola línea) queda anclado arriba de esa caja estirada, es decir junto
     a la PRIMERA línea del nombre en vez de la última; flex-end hace que
     el precio se ubique al final de la fila, junto al renglón final. */
  .item-row { flex-wrap: wrap; align-items: flex-end; }
  .item-row .item-name { min-width: 0; }
  .item-row .item-price { margin-left: auto; white-space: nowrap; }
  .note { padding-left: 8px; font-size: 11px; color: #000; }
  .divider { border-top: 2px dashed #000; margin: 6px 0; }
  .total { font-size: 17px; font-weight: bold; }
  .section-title { font-weight: bold; margin: 6px 0 2px; }
  .footer { font-size: 10px; }
</style>
</head>
<body>
  ${ticketsHtml}
</body>
</html>`;

  const printWindow = window.open("", "_blank", "width=400,height=600");
  if (!printWindow) {
    throw new Error("El navegador bloqueó la ventana de impresión. Habilita las ventanas emergentes para este sitio.");
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.onload = () => {
    printWindow.focus();
    printWindow.print();
  };
}
