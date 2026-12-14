# Número de pedido diario por jornada de caja — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada pedido nuevo recibe un correlativo (`daily_number`) que
empieza en 1 cada vez que se abre una jornada de caja, visible en vez del
`id` interno en la lista de pedidos, el panel de detalle y el ticket
impreso.

**Architecture:** Migración SQL que agrega `cash_session_id` y
`daily_number` a `orders` y mueve la asignación de ambos al trigger
`order_before()` (rama INSERT), reusando `open_session()` y bloqueando la
fila de la jornada para evitar correlativos duplicados por carrera. El
resto es: reflejar las columnas en `schema.prisma`, en el tipo `Order` de
TypeScript, y en las pantallas/ticket que hoy muestran `#{order.id}`.

**Tech Stack:** Next.js 16 / TypeScript, Prisma 6 + PostgreSQL (triggers
en `plpgsql`), sin framework de tests (el repo no tiene `jest`/`vitest`);
la verificación de la base se hace con `psql` contra la base de datos
local de desarrollo (`DATABASE_URL` en `.env`, ya accesible — confirmado
con `npx prisma migrate status`), y la de TypeScript con `npx tsc --noEmit`.

**Spec:** `docs/superpowers/specs/2026-12-14-numero-pedido-diario-design.md`

## Global Constraints

- El `id` interno de `orders` no se toca ni se renumera: sigue siendo la
  llave de todas las relaciones (pagos, inventario, etc.).
- Pedidos históricos quedan con `cash_session_id`/`daily_number` en
  `NULL` — no hay backfill de datos.
- Crear un pedido nuevo (INSERT en `orders`) pasa a exigir una jornada de
  caja abierta (ya lo exigía el cobro); el mensaje de error es el mismo
  que ya lanza `open_session()`: `'No hay una jornada de caja abierta'`.
- El formato del código en el ticket es `V-{ddmmyy}-{daily_number con 3
  dígitos}` (ej. `V-141225-007`), usando la fecha del propio pedido
  (`createdAt`), no la de apertura de la jornada.
- Fuera de alcance: `src/app/admin/sales/page.tsx`, `reports/page.tsx` y
  cualquier vista de "Ventas" — siguen mostrando el `id` interno; no
  estaban en el diseño aprobado.

## Review Focus

- Dos pedidos creados casi al mismo tiempo dentro de la misma jornada no
  deben recibir el mismo `daily_number` (condición de carrera) — Task 1.
- Crear un pedido sin ninguna jornada de caja abierta debe fallar con el
  mensaje existente, no con un error distinto o un pedido a medio crear —
  Task 1.
- Un pedido histórico sin `daily_number` (`NULL`) debe seguir mostrando
  algo razonable (su `id`) en vez de "#null" o reventar la UI — Task 3.
- Buscar un pedido por número en `/admin/orders` debe encontrarlo por el
  número que el usuario ve en pantalla (`daily_number`), no solo por el
  `id` interno que ya no se muestra — Task 3.
- El ticket impreso no debe romperse para pedidos antiguos sin
  `daily_number` (debe caer a algo basado en `id`) — Task 4.

---

## Task 1: Migración — columnas y trigger de numeración diaria

**Files:**
- Create: `prisma/migrations/20261214120000_add_order_daily_number/migration.sql`
- Modify: `prisma/schema.prisma:69-91` (model `Order`), `prisma/schema.prisma:130-145` (model `CashSession`)

**Interfaces:**
- Produces: columna `orders.cash_session_id` (int, nullable, FK a
  `cash_sessions.id`) y `orders.daily_number` (int, nullable). Campos
  Prisma `Order.cashSessionId: number | null`, `Order.dailyNumber: number
  | null`, relación `Order.cashSession: CashSession | null`,
  `CashSession.orders: Order[]`. Cualquier pedido creado desde ahora en
  adelante sale con ambos campos no nulos (los pone el trigger); un
  INSERT sin jornada abierta lanza excepción y no crea la fila.

- [ ] **Step 1: Crear la carpeta de migración y su SQL**

Carpeta: `prisma/migrations/20261214120000_add_order_daily_number/`.
Contenido de `migration.sql`:

```sql
-- Agrega numeración diaria de pedidos por jornada de caja: cada pedido
-- nuevo se liga a la jornada abierta y recibe un correlativo que empieza
-- en 1 dentro de esa jornada. Los pedidos existentes quedan en NULL (no
-- se migran datos históricos). Crear un pedido ahora exige una jornada
-- abierta, igual que ya exigía cobrar (ver open_session()).
ALTER TABLE "orders"
    ADD COLUMN "cash_session_id" int REFERENCES cash_sessions(id),
    ADD COLUMN "daily_number" int;

CREATE OR REPLACE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid int;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'en_preparacion' THEN
            RAISE EXCEPTION 'Un pedido nuevo empieza en preparación';
        END IF;
        sid := open_session();
        -- Bloquea la fila de la jornada para que dos pedidos simultáneos
        -- no calculen el mismo MAX(daily_number) y choquen.
        PERFORM 1 FROM cash_sessions WHERE id = sid FOR UPDATE;
        NEW.cash_session_id := sid;
        NEW.daily_number := 1 + COALESCE(
            (SELECT MAX(daily_number) FROM orders WHERE cash_session_id = sid), 0);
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

    -- OLD.status = 'en_preparacion'
    IF NEW.discount IS DISTINCT FROM OLD.discount THEN
        IF EXISTS (SELECT 1 FROM payments WHERE order_id = OLD.id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'El pedido % ya tiene pagos', OLD.id;
        END IF;
        IF NEW.discount > COALESCE((SELECT SUM(quantity * unit_price) FROM order_items
                                      WHERE order_id = OLD.id), 0) THEN
            RAISE EXCEPTION 'El descuento no puede superar el total del pedido';
        END IF;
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

- [ ] **Step 2: Aplicar la migración a la base local y regenerar el cliente**

Run: `npx prisma migrate deploy && npx prisma generate`
Expected: `1 migration found... Applied` y luego la generación del cliente
sin errores.

- [ ] **Step 3: Reflejar las columnas en `prisma/schema.prisma`**

En `model Order` (tras `cancelReason`), agregar:

```prisma
cashSessionId Int?         @map("cash_session_id")
dailyNumber   Int?         @map("daily_number")
```

y en el bloque de relaciones del mismo modelo, agregar (mismo estilo que
las demás relaciones del modelo):

```prisma
cashSession CashSession? @relation(fields: [cashSessionId], references: [id], onDelete: NoAction, onUpdate: NoAction)
```

En `model CashSession`, junto a `payments Payment[]`, agregar:

```prisma
orders Order[]
```

- [ ] **Step 4: Verificar con `prisma validate` que el esquema generado coincide con la base**

Run: `npx prisma validate && npx prisma migrate status`
Expected: `The schema at prisma\schema.prisma is valid` y `Database schema
is up to date!` (sin "drift").

- [ ] **Step 5: Verificación manual con SQL — correlativo y bloqueo por jornada**

Run (`psql` contra `DATABASE_URL`, o `npx prisma db execute --stdin`),
usando un `user_id` y `customer_id` válidos existentes en la base de
prueba:

```sql
-- Debe fallar si no hay jornada abierta:
INSERT INTO orders (user_id, status) VALUES (<user_id>, 'en_preparacion');
-- Expected: ERROR: No hay una jornada de caja abierta

-- Abrir una jornada, crear 2 pedidos, confirmar 1 y 2:
INSERT INTO cash_sessions (opened_by) VALUES (<user_id>);
INSERT INTO orders (user_id, status) VALUES (<user_id>, 'en_preparacion');
INSERT INTO orders (user_id, status) VALUES (<user_id>, 'en_preparacion');
SELECT id, cash_session_id, daily_number FROM orders ORDER BY id DESC LIMIT 2;
-- Expected: daily_number = 1 y 2, mismo cash_session_id

-- Cerrar esa jornada y abrir otra: el siguiente pedido debe volver a 1.
UPDATE cash_sessions SET closed_by = <user_id>, counted_amount = 0
  WHERE id = (SELECT id FROM cash_sessions WHERE closed_at IS NULL);
INSERT INTO cash_sessions (opened_by) VALUES (<user_id>);
INSERT INTO orders (user_id, status) VALUES (<user_id>, 'en_preparacion');
SELECT daily_number FROM orders ORDER BY id DESC LIMIT 1;
-- Expected: daily_number = 1
```

Expected overall: los tres bloques se comportan como se anota arriba.
Limpiar las filas de prueba (`DELETE FROM orders WHERE id IN (...)`,
`DELETE FROM cash_sessions WHERE id IN (...)`) al terminar, para no dejar
datos de prueba en la base de desarrollo.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20261214120000_add_order_daily_number
git commit -m "feat: numerar pedidos por jornada de caja (daily_number)"
```

---

## Task 2: Tipos de TypeScript

**Files:**
- Modify: `src/types/admin.ts:39-54` (`Order`)

**Interfaces:**
- Consumes: columnas de Task 1 (`cashSessionId: number | null`,
  `dailyNumber: number | null`).
- Produces: `Order.cashSessionId: number | null` y `Order.dailyNumber:
  number | null` disponibles para toda la UI (Tasks 3 y 4).

- [ ] **Step 1: Agregar los campos al tipo `Order`**

En `src/types/admin.ts`, dentro de `export type Order = { ... }`, tras
`cancelReason: string | null;`, agregar:

```ts
cashSessionId: number | null;
dailyNumber: number | null;
```

- [ ] **Step 2: Verificar que compila**

Run: `npx tsc --noEmit`
Expected: sin errores nuevos relacionados a `Order` (los endpoints usan
`include`, no `select`, así que Prisma ya devuelve estos campos; no hace
falta tocar las rutas de API).

- [ ] **Step 3: Commit**

```bash
git add src/types/admin.ts
git commit -m "feat: agregar cashSessionId y dailyNumber al tipo Order"
```

---

## Task 3: Número visible en pedidos, detalle y búsqueda

**Files:**
- Modify: `src/app/admin/orders/page.tsx:102-193`
- Modify: `src/components/admin/OrderDetailPanel.tsx:238`
- Modify: `src/app/api/orders/route.ts:26-35`

**Interfaces:**
- Consumes: `Order.dailyNumber`, `Order.id` (Task 2).
- Produces: función de ayuda inline `orderLabel(o: { id: number;
  dailyNumber: number | null }) => string` (nueva, definida una vez en
  `src/app/admin/orders/page.tsx` y reutilizada en el `SlideOver`; no se
  exporta, cada archivo que la necesite la repite igual de corta —
  `o.dailyNumber ?? o.id`).

- [ ] **Step 1: Mostrar el correlativo en la tarjeta de cada pedido**

En `src/app/admin/orders/page.tsx:155`, cambiar:

```tsx
<span className="text-2xl font-bold text-[var(--color-text)]">#{o.id}</span>
```

por:

```tsx
<span className="text-2xl font-bold text-[var(--color-text)]">#{o.dailyNumber ?? o.id}</span>
```

- [ ] **Step 2: Buscar por el número visible, no solo por el `id` interno**

En `src/app/api/orders/route.ts:26-35`, cambiar el bloque `if
(Number.isInteger(asId) && String(asId) === search)` para que el filtro
numérico sea `where.OR = [{ id: asId }, { dailyNumber: asId }]` en vez de
`where.id = asId`, manteniendo el resto del `else` (búsqueda por nombre)
igual.

- [ ] **Step 3: Título del panel de detalle**

En `src/app/admin/orders/page.tsx:193`, el `title` del `SlideOver` usa
`openOrderId` (solo el `id`, antes de cargar el pedido) — déjalo como
título genérico `"Pedido"` en vez de `` `Pedido #${openOrderId}` ``, ya
que el número correcto (`dailyNumber`) no se conoce hasta que
`OrderDetailPanel` carga el pedido y lo muestra en su propio encabezado
(Step 4). Mostrar el `id` ahí sería volver a enseñar el número que ya no
queremos como principal.

- [ ] **Step 4: Encabezado del panel de detalle**

En `src/components/admin/OrderDetailPanel.tsx:238`, cambiar:

```tsx
<h1 className="text-2xl font-bold text-[var(--color-primary)]">Pedido #{order.id}</h1>
```

por:

```tsx
<h1 className="text-2xl font-bold text-[var(--color-primary)]">Pedido #{order.dailyNumber ?? order.id}</h1>
```

- [ ] **Step 5: Verificación manual en el navegador**

Con el servidor corriendo (`npm run dev`), abrir una jornada de caja en
`/admin/caja`, crear 2-3 pedidos desde el POS, y confirmar en
`/admin/orders` que:
- la tarjeta y el panel de detalle muestran `#1`, `#2`, `#3` (no el `id`
  real de la tabla);
- buscar por `"2"` en el campo de búsqueda encuentra ese pedido;
- un pedido viejo (de antes de esta migración, si existe alguno en la
  base local) sigue mostrando un número sin romper la pantalla (cae a su
  `id`).

- [ ] **Step 6: Commit**

```bash
git add src/app/admin/orders/page.tsx src/components/admin/OrderDetailPanel.tsx src/app/api/orders/route.ts
git commit -m "feat: mostrar el numero diario de pedido en vez del id interno"
```

---

## Task 4: Código en el ticket impreso

**Files:**
- Modify: `src/lib/receiptPrint.ts:84,115`

**Interfaces:**
- Consumes: `order.dailyNumber`, `order.id`, `order.createdAt` (ya
  disponibles en `Order`, Task 2).
- Produces: función `orderCode(order: Order): string` (nueva, local a
  `receiptPrint.ts`) que arma `V-{ddmmyy}-{daily_number con 3 dígitos}`
  cuando `order.dailyNumber` no es `null`, o `V-{id con 6 dígitos}` (el
  formato de hoy) cuando sí lo es.

- [ ] **Step 1: Agregar `orderCode` y usarla en los dos lugares que hoy arman `V-...`**

En `src/lib/receiptPrint.ts`, cerca de `escapeHtml`, agregar:

```ts
function orderCode(order: Order): string {
  if (order.dailyNumber === null) return `V-${String(order.id).padStart(6, "0")}`;
  const d = new Date(order.createdAt);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear() % 100).padStart(2, "0");
  return `V-${dd}${mm}${yy}-${String(order.dailyNumber).padStart(3, "0")}`;
}
```

Reemplazar `` `V-${String(order.id).padStart(6, "0")}` `` en las líneas
84 y 115 por `` `${orderCode(order)}` `` (línea 84 queda igual de
estructura, solo cambia la expresión; línea 115 queda `<title>Comprobante
${orderCode(order)}</title>`).

- [ ] **Step 2: Verificar que compila**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Verificación manual — imprimir un ticket**

Desde el POS, con una jornada abierta, cobrar un pedido y usar
"Imprimir"/auto-impresión; en la vista previa de impresión del navegador
confirmar que "N.º Venta" y el `<title>` de la pestaña muestran
`V-ddmmyy-00N` (ej. `V-141225-003`), no `V-000050`.

- [ ] **Step 4: Commit**

```bash
git add src/lib/receiptPrint.ts
git commit -m "feat: codigo de ticket basado en fecha y numero diario de pedido"
```
