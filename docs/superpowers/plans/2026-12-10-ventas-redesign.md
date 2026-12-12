# Rediseño de Ventas + anulación post-entrega — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reemplazar la tabla cruda de pagos en `/admin/sales` por un módulo
de consulta y control de ventas (resumen, filtros, detalle, reimpresión,
exportación CSV) y habilitar la anulación completa de una venta ya
entregada (revierte stock, nunca toca los pagos originales, registra un
egreso de caja).

**Architecture:** Sin tablas ni columnas nuevas. Una migración amplía un
trigger existente para permitir `entregado → cancelado`; dos endpoints
nuevos (`/api/sales`, `/api/reports/sales-summary`) consultan la vista SQL
`order_totals` ya existente con un helper de filtros compartido; la UI
nueva vive bajo `src/components/admin/sales/` y reutiliza `Card`, `Button`,
`Modal`, `SlideOver`, `Pagination`, `Toast`, `CancelOrderModal` ya
existentes. `/api/orders`, `/admin/orders` y `OrderDetailPanel` (Pedidos)
no se modifican.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Prisma 6
(`$queryRaw`/`$transaction`), Zod, Tailwind 4, `lucide-react`. Sin
dependencias nuevas.

**Spec:** [docs/superpowers/specs/2026-12-10-ventas-redesign-design.md](../specs/2026-12-10-ventas-redesign-design.md)

## Global Constraints

- Cero dependencias nuevas; CSV se genera en el cliente, sin librería de
  Excel/PDF.
- No se agrega ningún valor nuevo a `OrderStatus`; la venta anulada
  post-entrega reutiliza `status = 'cancelado'`.
- La anulación post-entrega **nunca** anula (`voided_at`) los pagos
  originales del pedido — siempre registra un `cash_movements` tipo
  `egreso` en la jornada abierta actual por el monto total cobrado.
- La anulación post-entrega es exclusiva de `role === "admin"`.
- Si no hay una jornada de caja abierta, la anulación post-entrega se
  rechaza con `400` antes de modificar nada (ni el pedido ni el stock).
- La reversión de stock de una anulación post-entrega se obtiene
  exclusivamente del trigger `order_cancel`/`sync_stock` ya existente — no
  se escribe lógica de inventario nueva en la capa de aplicación.
- El filtro de fecha de Ventas usa la fecha del primer pago del pedido
  (`MIN(payments.paid_at)`); si el pedido no tiene ningún pago (cancelado
  antes de cobrar), usa `orders.cancelled_at`.
- El listado de Ventas solo incluye pedidos con al menos un pago (vigente
  o anulado) o en estado `cancelado`.
- Antes de leer montos para calcular un egreso o anular un pago, se toma
  `SELECT id FROM orders WHERE id = $1 FOR UPDATE` dentro de la misma
  transacción, en ambas rutas (`PUT /api/payments/[id]` y la rama
  post-entrega de `PUT /api/orders/[id]`).
- No se modifica `GET /api/orders`, `src/app/admin/orders/page.tsx` ni
  `OrderDetailPanel.tsx` (Pedidos).

## Review Focus

- **Anular una venta entregada sin jornada de caja abierta** debe
  rechazarse con `400` sin cambiar el estado del pedido ni el stock
  (rollback atómico completo, no solo el egreso).
- **Doble clic en "Anular venta"** (dos `PUT` casi simultáneos) debe
  fallar en el segundo intento con un mensaje claro, nunca duplicar el
  egreso ni la reversión de stock.
- **Exportar CSV sin resultados** (filtros que no matchean nada) debe
  generar un archivo con solo encabezados, no lanzar error.
- **Pedido con pago dividido** (2+ métodos) anulado post-entrega: el
  egreso debe ser por la suma de todos los pagos vigentes del pedido, no
  solo el primero.
- **Pedido cancelado antes de registrar cualquier pago** bajo el filtro de
  fecha "Hoy": debe aparecer con fecha de referencia = `cancelled_at`, no
  desaparecer de la lista.

---

## Mapa de archivos

**Nuevos:**
- `prisma/migrations/20261210000000_allow_post_delivery_void/migration.sql`
- `src/lib/salesQuery.ts`
- `src/app/api/sales/route.ts`
- `src/app/api/reports/sales-summary/route.ts`
- `src/components/admin/sales/SalesSummaryCards.tsx`
- `src/components/admin/sales/SalesFilters.tsx`
- `src/components/admin/sales/SaleDetailPanel.tsx`
- `src/components/admin/sales/ReceiptView.tsx`
- `src/lib/exportCsv.ts`

**Modificados:**
- `src/lib/validation.ts` (esquemas de filtros de ventas)
- `src/types/admin.ts` (tipos `SaleRow`, `SalesSummary`, `SaleStatus`)
- `src/app/api/payments/[id]/route.ts` (lock de fila)
- `src/app/api/orders/[id]/route.ts` (rama de anulación post-entrega)
- `src/components/admin/CancelOrderModal.tsx` (props opcionales para el
  aviso de anulación post-entrega)
- `src/app/admin/sales/page.tsx` (reemplazo completo)

---

### Task 1: Migración — permitir `entregado → cancelado`

**Files:**
- Create: `prisma/migrations/20261210000000_allow_post_delivery_void/migration.sql`

**Interfaces:**
- Produces: `order_before()` reemplazada (misma firma de trigger). Ningún
  tipo ni columna nueva.

- [ ] **Step 1:** Crear la carpeta de migración y escribir
  `migration.sql` con:

```sql
CREATE OR REPLACE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'en_preparacion' THEN
            RAISE EXCEPTION 'Un pedido nuevo empieza en preparación';
        END IF;
        RETURN NEW;
    END IF;

    IF OLD.status = 'cancelado' THEN
        RAISE EXCEPTION 'El pedido % ya está cancelado', OLD.id;
    END IF;

    IF OLD.status = 'entregado' THEN
        IF NEW.status <> 'cancelado' THEN
            RAISE EXCEPTION 'El pedido % ya está entregado', OLD.id;
        END IF;
        PERFORM require_admin(NEW.cancelled_by);
        NEW.cancelled_at := now();
        RETURN NEW;
    END IF;

    IF NEW.status = 'cancelado' THEN
        IF EXISTS (SELECT 1 FROM payments WHERE order_id = OLD.id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'Anule los pagos antes de cancelar el pedido';
        END IF;
        NEW.cancelled_at := now();
    END IF;
    RETURN NEW;
END $$;
```

- [ ] **Step 2 (verificación manual):** Aplicar la migración
  (`npx prisma migrate dev`) contra la base local y, con `psql`/el cliente
  que uses, probar a mano:
  1. Un pedido `en_preparacion` → `cancelado` sigue funcionando igual
     (control: sigue exigiendo motivo y bloqueando si tiene pagos vigentes).
  2. Un pedido `entregado` → `cancelado` por un `user_id` con
     `role = 'empleado'` falla con el error de `require_admin`.
  3. El mismo cambio con un `user_id` admin tiene éxito, `cancelled_at`
     queda seteado, y aparece un `inventory_movements` tipo `reversion`
     por cada producto del pedido (confirma que `order_cancel`/`sync_stock`
     sigue disparando solo).
  4. Un pedido `cancelado` → cualquier otro estado sigue fallando.
- [ ] **Step 3: Commit**

```bash
git add prisma/migrations/20261210000000_allow_post_delivery_void/migration.sql
git commit -m "feat(db): permitir anular un pedido ya entregado (admin)"
```

---

### Task 2: Lock de condición de carrera en anulación de pago

**Files:**
- Modify: `src/app/api/payments/[id]/route.ts`

**Interfaces:**
- Consumes: `prisma.$transaction`.
- Produces: el `PUT` existente (mismo contrato de entrada/salida), ahora
  toma `SELECT id FROM orders WHERE id = $1 FOR UPDATE` sobre
  `existing.orderId` como primer paso de una transacción que envuelve la
  lectura de `existing` y el `payment.update`.

- [ ] **Step 1:** Envolver el cuerpo actual del `PUT` (desde el
  `voidPaymentSchema.parse` hasta el `payment.update`) en
  `prisma.$transaction(async (tx) => { ... })`, y como primera instrucción
  dentro de la transacción ejecutar
  `await tx.$executeRaw`SELECT id FROM orders WHERE id = (SELECT order_id FROM payments WHERE id = ${Number(id)}) FOR UPDATE``.
  El resto de la lógica (buscar `existing`, verificar `entregado`, hacer el
  `update`) usa `tx` en vez de `prisma`.
- [ ] **Step 2 (verificación manual):** Repetir el flujo manual de anular
  un pago ya existente (UI de Pedidos) y confirmar que sigue funcionando
  igual que antes (mismo mensaje de éxito/; mismo bloqueo si el pedido está
  `entregado`; mismo bloqueo si la jornada ya cerró).
- [ ] **Step 3: Commit**

```bash
git add src/app/api/payments/[id]/route.ts
git commit -m "fix: bloquear la fila del pedido al anular un pago (evita carrera con anulación de venta)"
```

---

### Task 3: `PUT /api/orders/[id]` — anulación post-entrega

**Files:**
- Modify: `src/app/api/orders/[id]/route.ts`

**Interfaces:**
- Consumes: `updateOrderSchema` (sin cambios, ya exige `cancelReason`),
  `requireSession`, `prisma.cashSession.findFirst({ where: { closedAt: null } })`
  (mismo patrón que `POST /api/payments`).
- Produces: el mismo `PUT` sigue devolviendo el `Order` serializado; ahora,
  cuando `existing.status === "entregado"` y `data.status === "cancelado"`,
  además de actualizar el pedido crea un `CashMovement` tipo `egreso`.

- [ ] **Step 1:** Al inicio del handler `PUT`, antes de armar `data`, cargar
  el pedido existente con `prisma.order.findUnique({ where: { id:
  Number(id) }, select: { status: true } })` para decidir la rama.
- [ ] **Step 2:** Si `existing.status === "entregado"` y
  `data.status === "cancelado"`:
  1. `requireSession(["admin"])` (reemplaza el `requireSession(["admin",
     "empleado"])` de arriba **solo para esta rama** — el resto del `PUT`
     sigue aceptando `empleado`).
  2. Buscar la jornada abierta (`prisma.cashSession.findFirst({ where: {
     closedAt: null } })`); si no existe, `NextResponse.json({ error: "No
     hay una jornada de caja abierta" }, { status: 400 })` y salir sin
     tocar nada.
  3. `prisma.$transaction(async (tx) => { ... })`:
     - `tx.$executeRaw`SELECT id FROM orders WHERE id = ${Number(id)} FOR UPDATE``.
     - Calcular `paid` con `tx.payment.aggregate({ where: { orderId:
       Number(id), voidedAt: null }, _sum: { amount: true } })`.
     - `tx.order.update({ where: { id: Number(id) }, data: { status:
       "cancelado", cancelReason: data.cancelReason, cancelledBy:
       session.userId }, include: ORDER_INCLUDE })`.
     - Si `paid > 0`: `tx.cashMovement.create({ data: { type: "egreso",
       amount: paid, reason: \`Anulación venta #${id}: ${data.cancelReason}\`,
       userId: session.userId } })` (el trigger `cash_move_before` pone el
       `cashSessionId` solo).
     - Devolver el `order` actualizado.
  4. `return NextResponse.json(serialize(order))`.
- [ ] **Step 3:** Para el resto de los casos (`en_preparacion` →
  `entregado`/`cancelado`), deja el código existente sin cambios.
- [ ] **Step 4 (verificación manual):**
  1. Entregar un pedido con dos pagos (efectivo + QR), anularlo como
     admin: confirmar `status = cancelado`, que aparece un `egreso` en Caja
     por la suma de ambos pagos, y que el stock se revirtió (ya cubierto
     por Task 1).
  2. Repetir sin jornada abierta: debe fallar con 400 y el pedido debe
     seguir `entregado` (sin egreso, sin reversión de stock).
  3. Repetir como `empleado`: debe fallar con 403.
  4. Disparar dos `PUT` de anulación al mismo pedido casi al mismo tiempo
     (dos pestañas o `curl` en paralelo): el segundo debe fallar con el
     error del trigger ("ya está cancelado"), nunca duplicar el egreso.
- [ ] **Step 5: Commit**

```bash
git add src/app/api/orders/[id]/route.ts
git commit -m "feat: anulación completa de una venta entregada (admin, egreso de caja)"
```

---

### Task 4: Tipos y esquemas de filtros de Ventas

**Files:**
- Modify: `src/lib/validation.ts`
- Modify: `src/types/admin.ts`

**Interfaces:**
- Produces:
  - `saleStatusEnum = z.enum(["pagado", "pendiente", "parcial", "anulado"])`
  - `salesQuerySchema = z.object({ page: z.coerce.number().int().positive().optional().default(1), pageSize: z.coerce.number().int().positive().max(100).optional().default(20), search: z.string().trim().optional(), from: z.string().optional(), to: z.string().optional(), method: paymentMethodEnum.optional(), saleStatus: saleStatusEnum.optional() })`
  - `SaleStatus = "pagado" | "pendiente" | "parcial" | "anulado"`
  - `SaleRow = { orderId: number; refDate: string; customerName: string; methods: PaymentMethod[]; total: number; paid: number; pending: number; status: SaleStatus }`
  - `SalesSummary = { recaudado: number; ventas: number; pendiente: number; anuladas: number }`

- [ ] **Step 1:** Agregar `saleStatusEnum` y `salesQuerySchema` a
  `src/lib/validation.ts` (junto a `paymentMethodEnum`, mismo estilo que
  los esquemas existentes).
- [ ] **Step 2:** Agregar `SaleStatus`, `SaleRow`, `SalesSummary` a
  `src/types/admin.ts` (junto a los tipos `Payment`/`Order` existentes).
- [ ] **Step 3 (verificación manual):** `npx tsc --noEmit` no debe reportar
  errores nuevos.
- [ ] **Step 4: Commit**

```bash
git add src/lib/validation.ts src/types/admin.ts
git commit -m "feat: tipos y esquema de filtros para el módulo de Ventas"
```

---

### Task 5: Helper de filtros SQL compartido

**Files:**
- Create: `src/lib/salesQuery.ts`

**Interfaces:**
- Consumes: `Prisma.sql`/`Prisma.join` de `@/generated/prisma/client`,
  `SaleStatus`/`PaymentMethod` de Task 4.
- Produces:
  `type SalesFilters = { search?: string; from?: string; to?: string; method?: PaymentMethod; saleStatus?: SaleStatus }`
  y `buildSalesWhere(filters: SalesFilters): Prisma.Sql` — devuelve un
  fragmento SQL listo para insertarse después de `WHERE` (incluye la
  condición de alcance "tiene pago o está cancelado" siempre, más las
  condiciones opcionales de cada filtro presente, unidas con `AND`).
  Referencia las columnas/alias: `o` = `orders`, `ot` = `order_totals`
  (unida por `ot.order_id = o.id`), `ref_date` = expresión
  `COALESCE(fp.first_paid_at, o.cancelled_at)` donde `fp` es el
  `LEFT JOIN LATERAL (SELECT MIN(paid_at) AS first_paid_at FROM payments
  WHERE order_id = o.id) fp ON true` que las Tasks 6 y 7 deben incluir en
  su `FROM`.

- [ ] **Step 1:** Implementar `buildSalesWhere`:
  - Base siempre presente:
    `Prisma.sql`(EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id) OR o.status = 'cancelado')``.
  - Si `search`: si es numérico, `o.id = ${Number(search)}`; si no,
    `(c.name ILIKE ${'%' + search + '%'} OR o.guest_name ILIKE ${'%' + search + '%'})`
    (`c` = `LEFT JOIN customers` que Tasks 6/7 ya traen).
  - Si `from`: `` COALESCE(fp.first_paid_at, o.cancelled_at) >= ${new Date(from)} ``.
  - Si `to`: `` COALESCE(fp.first_paid_at, o.cancelled_at) <= ${new Date(to)} ``.
  - Si `method`: `EXISTS (SELECT 1 FROM payments pm WHERE pm.order_id = o.id AND pm.method = ${method}::"PaymentMethod" AND pm.voided_at IS NULL)`.
  - Si `saleStatus`:
    - `"anulado"` → `o.status = 'cancelado'`
    - `"pagado"` → `o.status <> 'cancelado' AND ot.pending = 0`
    - `"pendiente"` → `o.status <> 'cancelado' AND ot.paid = 0`
    - `"parcial"` → `o.status <> 'cancelado' AND ot.paid > 0 AND ot.pending > 0`
  - Unir todas las condiciones presentes con `Prisma.join(conditions, " AND ")`.
- [ ] **Step 2 (verificación manual):** Escribir un script temporal
  (`node -e` o archivo descartable) que llame a `buildSalesWhere` con
  varias combinaciones de filtros e imprima el `.sql`/`.values`
  resultante; confirmar que no hay paréntesis ni comas desbalanceadas.
  Borrar el script antes de continuar.
- [ ] **Step 3: Commit**

```bash
git add src/lib/salesQuery.ts
git commit -m "feat: helper de filtros SQL compartido para Ventas"
```

---

### Task 6: `GET /api/sales`

**Files:**
- Create: `src/app/api/sales/route.ts`

**Interfaces:**
- Consumes: `salesQuerySchema`, `buildSalesWhere` (Task 5), `requireSession`,
  `serialize`, `errorToResponse`.
- Produces: `GET /api/sales?...` → `{ items: SaleRow[]; total: number;
  page: number; pageSize: number }`.

- [ ] **Step 1:** Implementar el handler: `requireSession(["admin",
  "empleado"])`, parsear `searchParams` con `salesQuerySchema`, construir
  con `buildSalesWhere` el fragmento de condiciones, y ejecutar con
  `prisma.$queryRaw` dos consultas (datos paginados + conteo total) contra:

```sql
FROM order_totals ot
JOIN orders o ON o.id = ot.order_id
LEFT JOIN customers c ON c.id = o.customer_id
LEFT JOIN LATERAL (SELECT MIN(paid_at) AS first_paid_at FROM payments WHERE order_id = o.id) fp ON true
LEFT JOIN LATERAL (SELECT array_agg(DISTINCT method::text) AS methods FROM payments WHERE order_id = o.id) pm ON true
WHERE <buildSalesWhere>
ORDER BY COALESCE(fp.first_paid_at, o.cancelled_at) DESC
LIMIT <pageSize> OFFSET <(page-1)*pageSize>
```

  seleccionando `o.id AS "orderId"`,
  `COALESCE(fp.first_paid_at, o.cancelled_at) AS "refDate"`,
  `COALESCE(c.name, o.guest_name, 'Cliente ocasional') AS "customerName"`,
  `COALESCE(pm.methods, ARRAY[]::text[]) AS methods`, `ot.total`,
  `ot.paid`, `ot.pending`, `o.status`. Derivar `SaleStatus` en TS a partir
  de `status`/`paid`/`pending` con la misma regla de `buildSalesWhere`
  (`cancelado` → `"anulado"`; `pending === 0` → `"pagado"`; `paid === 0` →
  `"pendiente"`; si no, `"parcial"`) antes de devolver cada fila.
- [ ] **Step 2 (verificación manual):** Con datos de prueba (al menos un
  pedido pagado completo, uno parcial, uno pendiente sin pagos previos a
  cancelarse, uno anulado post-entrega de la Task 3), llamar
  `GET /api/sales` sin filtros y con cada filtro por separado
  (`search`, `from`/`to`, `method`, `saleStatus`) desde el navegador o
  `curl` autenticado, y confirmar que cada fila trae el estado esperado y
  que la paginación (`total`, `page`, `pageSize`) es consistente.
- [ ] **Step 3: Commit**

```bash
git add src/app/api/sales/route.ts
git commit -m "feat: endpoint GET /api/sales (listado de ventas por pedido)"
```

---

### Task 7: `GET /api/reports/sales-summary`

**Files:**
- Create: `src/app/api/reports/sales-summary/route.ts`

**Interfaces:**
- Consumes: `salesQuerySchema` (ignora `page`/`pageSize`),
  `buildSalesWhere` (Task 5).
- Produces: `GET /api/reports/sales-summary?...` → `SalesSummary`.

- [ ] **Step 1:** Implementar el handler con una sola `$queryRaw` sobre el
  mismo `FROM`/`WHERE` de Task 6 (sin `ORDER BY`/`LIMIT`), agregando:
  - `recaudado` = `SUM(ot.paid) FILTER (WHERE o.status <> 'cancelado')`
  - `ventas` = `COUNT(*) FILTER (WHERE o.status <> 'cancelado')`
  - `pendiente` = `SUM(ot.pending) FILTER (WHERE o.status <> 'cancelado')`
  - `anuladas` = `COUNT(*) FILTER (WHERE o.status = 'cancelado')`

  con `COALESCE(..., 0)` en cada suma para evitar `null` cuando no hay
  filas.
- [ ] **Step 2 (verificación manual):** Con los mismos datos de prueba de
  Task 6, confirmar que `recaudado` no incluye el pedido anulado
  post-entrega, que `anuladas` sí lo cuenta, y que cambiar el rango de
  fechas cambia los cuatro números de forma consistente con lo que
  devuelve `/api/sales` para el mismo rango.
- [ ] **Step 3: Commit**

```bash
git add src/app/api/reports/sales-summary/route.ts
git commit -m "feat: endpoint GET /api/reports/sales-summary (tarjetas de resumen)"
```

---

### Task 8: Componentes de resumen, filtros y exportación CSV

**Files:**
- Create: `src/components/admin/sales/SalesSummaryCards.tsx`
- Create: `src/components/admin/sales/SalesFilters.tsx`
- Create: `src/lib/exportCsv.ts`

**Interfaces:**
- Consumes: `SalesSummary`, `SaleStatus`, `PaymentMethod`, `Card`,
  `lucide-react` (`DollarSign`, `Receipt`, `Clock`, `Ban` o similares).
- Produces:
  - `<SalesSummaryCards summary={SalesSummary | null} />` (muestra
    skeleton/placeholder mientras `summary` es `null`).
  - `<SalesFilters search from to method saleStatus onSearchChange
    onFromChange onToChange onMethodChange onSaleStatusChange
    onQuickRange={(range: "hoy"|"ayer"|"7d"|"mes") => void} />` — los
    botones de acceso rápido calculan `from`/`to` (formato `YYYY-MM-DD`) y
    llaman a `onQuickRange`, que el padre traduce a `onFromChange`/`onToChange`.
  - `exportSalesCsv(rows: SaleRow[]): void` en `exportCsv.ts` — construye
    un CSV en memoria (columnas Venta, Fecha, Cliente, Método, Monto,
    Estado; `methods.join(" + ")` en la columna Método) y dispara la
    descarga con un `<a>` temporal + `Blob` (sin librería nueva). Con
    `rows.length === 0` genera un archivo con solo la fila de encabezados.
- [ ] **Step 1:** Implementar `SalesSummaryCards` (4 `Card`, mismo estilo
  que las tarjetas ya usadas en el resto del admin: icono, título, valor
  en `Bs.`, descripción secundaria opcional).
- [ ] **Step 2:** Implementar `SalesFilters` (input de texto, dos `input
  type=date`, botones de acceso rápido, `select` de método, `select` de
  estado) con el mismo patrón de clases que `src/app/admin/orders/page.tsx`.
- [ ] **Step 3:** Implementar `exportSalesCsv` en `src/lib/exportCsv.ts`.
- [ ] **Step 4 (verificación manual):** Montar temporalmente los tres en
  `/admin/sales` (aunque la página final sea la Task 9) con datos de
  prueba, confirmar que los accesos rápidos de fecha arman el rango
  correcto y que `exportSalesCsv([])` descarga un CSV con solo encabezados
  que abre bien en una hoja de cálculo.
- [ ] **Step 5: Commit**

```bash
git add src/components/admin/sales/SalesSummaryCards.tsx src/components/admin/sales/SalesFilters.tsx src/lib/exportCsv.ts
git commit -m "feat: tarjetas de resumen, filtros y exportación CSV de Ventas"
```

---

### Task 9: Detalle de venta, reimpresión y anulación

**Files:**
- Create: `src/components/admin/sales/SaleDetailPanel.tsx`
- Create: `src/components/admin/sales/ReceiptView.tsx`
- Modify: `src/components/admin/CancelOrderModal.tsx`

**Interfaces:**
- Consumes: `GET /api/orders/[id]` (sin cambios, ya trae `orderItems` +
  `payments` + `customer`), `apiFetch`, `useToast`, `Card`, `Button`.
- Produces:
  - `<CancelOrderModal isOpen orderId onClose onCancelled postDelivery?
    amount? />` — cuando `postDelivery` es `true`, cambia el texto de
    advertencia a "Esta venta ya fue entregada. Se revertirá el stock y se
    registrará un egreso de caja por Bs. {amount}." y el título a "Anular
    venta". Llama al mismo endpoint `PUT /api/orders/[id]` que ya usa
    (ningún cambio de lógica, solo de copy condicional).
  - `<SaleDetailPanel orderId onChanged />` — carga el `Order` por id,
    muestra (solo lectura) items con subtotales, pagos individuales
    (método, monto, fecha, referencia), total/pagado/pendiente, y expone
    botones "Reimprimir" (abre `ReceiptView`) y "Anular venta" (abre
    `CancelOrderModal` con `postDelivery={order.status === "entregado"}`,
    deshabilitado con `title` explicativo si `role !== "admin"` y el
    pedido está `entregado`, u oculto si `order.status === "cancelado"`).
  - `<ReceiptView order={Order} onClose />` — layout angosto tipo recibo
    (negocio, pedido, cliente, items, pagos, total) montado en un modal;
    el botón "Imprimir" llama `window.print()` tras aplicar
    `className="print:block hidden"` al contenedor del recibo y
    `"print:hidden"` al resto de la página (usar un `@media print` en
    `globals.css` si no basta con utilidades Tailwind: ocultar `nav`,
    tarjetas de resumen y filtros, mostrar solo `#receipt-print-root`).
- [ ] **Step 1:** Modificar `CancelOrderModal` para aceptar
  `postDelivery?: boolean` y `amount?: number`, condicionando el texto del
  párrafo de advertencia y el título del `Modal`.
- [ ] **Step 2:** Implementar `SaleDetailPanel` (fetch + render de solo
  lectura, reutilizando la estructura de tablas de `OrderDetailPanel` pero
  sin controles de edición/cobro).
- [ ] **Step 3:** Implementar `ReceiptView` + el bloque `@media print` en
  `src/app/globals.css` necesario para que solo se imprima el recibo.
- [ ] **Step 4 (verificación manual):** Abrir el detalle de una venta con
  pago dividido, confirmar que se ven ambos pagos y el total correcto;
  imprimir (vista previa de impresión del navegador) y confirmar que solo
  aparece el recibo; anular una venta `entregada` como admin desde este
  panel y confirmar el aviso con el monto correcto y que, tras confirmar,
  el estado pasa a "Anulado"; repetir como `empleado` y confirmar que el
  botón está deshabilitado con el tooltip explicativo.
- [ ] **Step 5: Commit**

```bash
git add src/components/admin/sales/SaleDetailPanel.tsx src/components/admin/sales/ReceiptView.tsx src/components/admin/CancelOrderModal.tsx src/app/globals.css
git commit -m "feat: detalle de venta, reimpresión de comprobante y anulación desde Ventas"
```

---

### Task 10: `src/app/admin/sales/page.tsx` — página final

**Files:**
- Modify: `src/app/admin/sales/page.tsx`

**Interfaces:**
- Consumes: todo lo producido en Tasks 4–9 (`/api/sales`,
  `/api/reports/sales-summary`, `SalesSummaryCards`, `SalesFilters`,
  `SaleDetailPanel`, `exportSalesCsv`), más `Pagination`, `SlideOver`,
  `useToast` ya existentes.
- Produces: la página completa — encabezado, tarjetas, filtros, tabla,
  paginación, detalle en `SlideOver`, botón de exportar.

- [ ] **Step 1:** Reescribir la página: estado de filtros (search, from,
  to, method, saleStatus, page), dos `useEffect`/`load()` (uno para
  `/api/sales`, uno para `/api/reports/sales-summary`, ambos dependientes
  de los mismos filtros salvo `page` para el resumen), tabla con columnas
  Venta/Fecha/Cliente/Método/Monto/Estado/Acciones (badges de estado con
  los mismos criterios de color que `src/app/admin/orders/page.tsx`),
  estado vacío (`Card` centrada) cuando `items.length === 0`, botón
  "Exportar CSV" que, antes de llamar `exportSalesCsv`, recorre todas las
  páginas del filtro actual con `pageSize=100` para no exportar solo la
  página visible.
- [ ] **Step 2 (verificación manual, checklist completo del rediseño):**
  1. Filtros: cada uno por separado y combinados, incluidos los accesos
     rápidos de fecha, devuelven las filas esperadas.
  2. Cálculos: las 4 tarjetas coinciden con sumar a mano las filas
     visibles para un rango acotado de prueba.
  3. Pago dividido: aparece como una sola fila con ambos métodos listados.
  4. Estados: un pedido de cada estado (pagado/pendiente/parcial/anulado)
     muestra el badge correcto.
  5. Modo claro/oscuro: togglear el tema y revisar tarjetas, tabla,
     filtros, modal de detalle y recibo en ambos.
  6. `npm run build` y `npm run lint` sin errores nuevos.
- [ ] **Step 3: Commit**

```bash
git add src/app/admin/sales/page.tsx
git commit -m "feat: rediseño completo de la ventana Ventas"
```
