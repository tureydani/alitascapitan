# Rediseño de la ventana Ventas + anulación completa post-entrega

## Intención y por qué

`/admin/sales` hoy es una tabla cruda de `Payment` (fecha, pedido, método,
monto, estado) sin resumen, sin filtros útiles, sin detalle y sin forma de
anular una venta ya entregada. El objetivo es convertirla en la pantalla que
la recepcionista usa el día a día para saber cuánto se cobró, revisar una
venta puntual y anular una venta completa (incluso ya entregada) cuando haga
falta, sin salir del módulo.

No es un sistema de analítica financiera: sin gráficos, sin comparativas
históricas, sin rentabilidad. Es consulta + control operativo diario.

## Alcance

**Incluye:**
- Encabezado + 4 tarjetas de resumen (recaudado, ventas, pendiente, anuladas).
- Barra de filtros (texto, rango de fechas con accesos rápidos, método, estado).
- Tabla de ventas por **pedido** (no por pago), con badges de estado.
- Panel de detalle (SlideOver) con items, pagos individuales y saldo.
- Reimpresión de comprobante (vista imprimible vía `window.print()`).
- Anulación de venta:
  - Pre-entrega: reutiliza lo que ya existe (cancelar pedido / anular pago).
  - **Post-entrega (nuevo):** anula el pedido completo, revierte el stock y
    registra un egreso de caja por el monto cobrado. Solo admin.
- Exportación a CSV respetando los filtros aplicados.

**No incluye (v1):**
- Exportación a Excel/PDF con librerías nuevas (CSV cubre el caso de uso;
  Excel abre CSV sin problema).
- Reversión de pagos históricos individuales en una venta post-entrega
  (ver Opción B abajo — el pago original queda intacto, el efecto en caja
  se registra como egreso nuevo).
- Reimpresión con layout de impresora térmica real (se usa impresión de
  navegador estándar).
- Nuevo valor de enum para `OrderStatus` (se reutiliza `cancelado`).

## No-objetivos / anti-objetivos

- No se debe poder anular dos veces la misma venta, ni anular una venta sin
  motivo.
- No se debe alterar `payments` de una venta post-entrega (son historial
  fiscal de lo que realmente se cobró ese día).
- No se debe poder registrar el egreso de la anulación sin una jornada de
  caja abierta (igual que cobrar un pago ya lo exige).
- No se debe romper ninguna de las reglas ya existentes en los triggers de
  `orders`, `payments` ni `inventory_movements`.

## Restricciones encontradas (no inventadas)

- `order_totals` (vista SQL) ya da `total`/`paid`/`pending` por pedido, y
  fuerza `pending = 0` cuando `status = 'cancelado'`.
- El trigger `order_before()` impide cualquier cambio de `status` una vez
  que el pedido deja `en_preparacion` — hay que ampliarlo deliberadamente
  para permitir `entregado → cancelado`.
- El trigger `payment_before()` ya impide anular un pago cuya jornada de
  caja ya cerró, con el mensaje explícito "registre un egreso" — la
  anulación post-entrega sigue esa misma filosofía en vez de contradecirla.
- El trigger `order_cancel` (AFTER UPDATE ... WHEN NEW.status = 'cancelado')
  ya llama a `sync_stock(NEW.id)`, que revierte el stock de cualquier pedido
  que pase a `cancelado`, sin importar en qué estado estaba antes. **No hace
  falta escribir lógica de reversión de inventario nueva** — alcanza con
  permitir la transición de estado.
- `voidPaymentSchema`/`updateOrderSchema` (zod) ya exigen motivo obligatorio
  para anular pago / cancelar pedido — se sigue el mismo patrón.

## Enfoques considerados (para la anulación post-entrega)

- **Opción A — camino mixto:** anular el pedido; para los pagos, anular
  directo los que están en jornada abierta y registrar egreso solo para los
  de jornada cerrada. Revertir inventario. Más fiel al detalle histórico,
  pero dos caminos distintos (dependientes del estado de cada jornada) y
  más casos de prueba.
- **Opción B — un solo camino (elegida por el usuario):** anular el pedido
  y revertir inventario; **nunca** tocar los pagos originales; siempre
  registrar un egreso en la jornada abierta actual por el monto total
  cobrado del pedido. Más simple y predecible, y coincide con la filosofía
  que ya propone la base de datos para pagos de jornadas cerradas.
- **Opción C — nuevo estado `anulado`** distinto de `cancelado`. Mejor
  trazabilidad futura, pero obliga a tocar el enum `OrderStatus` en tipos,
  filtros y etiquetas de toda la app. Descartada para v1 por alcance.

Se construye la **Opción B**.

## Diseño

### 1. Base de datos (nueva migración)

Modificar `order_before()` para permitir `entregado → cancelado`:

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

    -- OLD.status = 'en_preparacion' (igual que antes)
    IF NEW.status = 'cancelado' THEN
        IF EXISTS (SELECT 1 FROM payments WHERE order_id = OLD.id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'Anule los pagos antes de cancelar el pedido';
        END IF;
        NEW.cancelled_at := now();
    END IF;
    RETURN NEW;
END $$;
```

El trigger `order_cancel` (ya existente, no se toca) reutiliza `sync_stock`
y revierte el inventario automáticamente apenas el `UPDATE` deja
`status = 'cancelado'`, sea el pedido que haya estado `en_preparacion` o
`entregado`.

### 2. API — `PUT /api/orders/[id]`

Añadir una rama para "anulación post-entrega", distinguible porque
`existing.status === "entregado"` y el nuevo `status === "cancelado"`:

- Exigir `session.role === "admin"` (los demás status changes siguen
  permitidos para `admin` y `empleado` como hoy).
- Exigir que exista una jornada de caja abierta (mismo chequeo que
  `POST /api/payments`); si no hay, `400` antes de tocar nada.
- **Condición de carrera a cerrar** (hallada en la revisión): hoy nada a
  nivel de base de datos impide anular un pago de un pedido `entregado` en
  paralelo a esta operación — solo lo bloquea la UI
  (`OrderDetailPanel.tsx`), no el trigger `payment_before()`. Sin un lock,
  el monto del egreso podría calcularse con datos que un `PUT
  /api/payments/[id]` concurrente deja obsoletos. Se cierra bloqueando la
  fila del pedido en ambos endpoints dentro de su transacción:
  `SELECT id FROM orders WHERE id = $1 FOR UPDATE` como primer paso tanto
  en este `PUT /api/orders/[id]` (rama post-entrega) como al inicio de
  `PUT /api/payments/[id]` (antes de leer `existing`). Esto serializa
  cualquier anulación de pago con cualquier anulación de venta del mismo
  pedido, sin cambiar el comportamiento visible de ninguna de las dos.
- En una única `prisma.$transaction`:
  1. `SELECT ... FOR UPDATE` sobre el pedido (ver arriba).
  2. Calcular `paid` vigente del pedido (suma de `payments` no anulados)
     **antes** de la actualización, ya con el lock tomado.
  3. `order.update({ status: "cancelado", cancelReason, cancelledBy })`
     (dispara los triggers de SQL: valida admin, revierte stock).
  4. `cashMovement.create({ type: "egreso", amount: paid, reason:
     "Anulación venta #<id>: <cancelReason>" })` en la jornada abierta.
- Si `paid === 0` (pedido entregado sin pagos — no debería pasar porque
  `entregado` exige `pending = 0`, pero por robustez) no se crea el
  movimiento de caja.

El resto de `PUT` (pre-entrega, `entregado` normal) no cambia.

### 3. UI — reutilización de módulos existentes

- `CancelOrderModal` se reutiliza también para la anulación post-entrega:
  se le agrega una prop opcional para mostrar una advertencia distinta
  ("Esta venta ya fue entregada. Se revertirá el stock y se registrará un
  egreso de caja por Bs. X") y seguir llamando al mismo endpoint — el
  backend decide qué camino tomar según el estado actual del pedido.
- El botón "Anular venta" en la tabla/detalle de Ventas se muestra siempre
  que el pedido no esté ya `cancelado`, pero solo es clickeable para
  `role === "admin"` cuando el pedido está `entregado` (tooltip explicando
  el motivo si no es admin).

### 4. `/admin/sales` — página nueva

Reemplaza el contenido de `src/app/admin/sales/page.tsx`. **No se reutiliza
`GET /api/orders`** para el listado: esa ruta alimenta también `/admin/orders`
(Pedidos) con paginación/filtros relacionales de Prisma, y los filtros que
necesita Ventas (por fecha de pago, por método, por estado derivado de
`order_totals`) no se pueden expresar como "un `where` más" sobre esa
misma consulta sin reescribirla a SQL crudo — forzarlo ahí mezclaría las
necesidades de dos pantallas distintas en un solo endpoint. En vez de eso:

- **Nuevo `GET /api/sales`** — consulta dedicada, en SQL crudo
  (`$queryRaw`, mismo patrón que `lib/reports.ts`) contra `order_totals`
  más un `LEFT JOIN LATERAL` a `payments` para los métodos usados y a
  `orders`/`customers` para nombre de cliente. Devuelve `{ items, total,
  page, pageSize }` con filas ya resumidas por venta (id, fecha de
  referencia, cliente, métodos, monto, estado).
- El **detalle** (SlideOver) sigue usando `GET /api/orders/[id]`, que no
  cambia — ya trae `orderItems` y `payments` completos.

**Filtro de alcance:** `GET /api/sales` solo devuelve pedidos con al menos
un pago (vigente o anulado) **o** en estado `cancelado` — un pedido en
preparación sin ningún pago todavía no es una "venta", es un pedido abierto
(se ve en `/admin/orders`, no aquí).

**Fecha de referencia de cada venta** (decisión: por fecha de pago, no de
creación del pedido, para que "Ventas de hoy" refleje el dinero que entró
hoy):
- Si el pedido tiene algún pago (vigente o anulado): `MIN(payments.paid_at)`
  de sus pagos.
- Si el pedido fue cancelado **antes** de registrar ningún pago: se usa
  `orders.cancelled_at` (no hay otra fecha de referencia posible).

**Derivación de estado por fila** (desde `order_totals`/`Order`, sin
columna nueva):
- `status === 'cancelado'` → **Anulado**
- `paid === 0` → **Pendiente**
- `pending > 0` → **Parcial**
- `pending === 0` → **Pagado**

**Tarjetas de resumen:** `GET /api/reports/sales-summary` (nuevo, mismo
patrón `$queryRaw` sobre `order_totals` + `payments`), recibe los mismos
filtros vigentes (fecha, método, estado, texto) que `GET /api/sales` y
devuelve `{ recaudado, ventas, pendiente, anuladas }` ya agregados en SQL
— se evita traer todas las páginas al cliente solo para sumar.

**Filtros de la barra** (todos resueltos por `GET /api/sales` /
`GET /api/reports/sales-summary`, no por `/api/orders`):
- Texto: número de pedido o nombre de cliente.
- Fecha: accesos rápidos (Hoy, Ayer, Últimos 7 días, Este mes, Personalizado)
  sobre la fecha de referencia definida arriba.
- Método de pago: `WHERE EXISTS (SELECT 1 FROM payments WHERE order_id =
  orders.id AND method = $1 AND voided_at IS NULL)`.
- Estado (Pagado/Pendiente/Parcial/Anulado): condiciones SQL equivalentes a
  la derivación de arriba, aplicadas directo sobre `order_totals`.

**Tabla:** Venta (`#id`), Fecha, Cliente, Método(s) de pago (badges si hay
más de uno por pago dividido), Monto, Estado (badge), Acciones (Ver
detalle, Reimprimir, Anular — con los mismos criterios de permisos ya
descritos).

**Detalle (SlideOver):** variante de solo lectura de `OrderDetailPanel`
(mismos datos: items, pagos individuales con método/monto/fecha/referencia,
total pagado, saldo pendiente) + botones Reimprimir y Anular. No se
reutiliza el componente de edición completo porque la mayoría de sus
controles (agregar item, cobrar) no aplican a una venta ya cerrada/anulada;
se extrae un sub-componente de solo lectura para no duplicar el markup de
la tabla de items/pagos.

**Reimpresión:** un componente `ReceiptView` que renderiza los mismos datos
del detalle en un layout angosto tipo recibo, montado en un `<div
className="hidden print:block">` o ventana separada, y dispara
`window.print()` al hacer clic — sin backend ni librería nueva.

**Exportación CSV:** botón que construye un CSV en el cliente a partir de
la respuesta de `/api/orders` con los filtros vigentes (recorriendo todas
las páginas con el `pageSize` máximo permitido, 100, en llamadas
sucesivas) con columnas Venta, Fecha, Pedido, Cliente, Método, Monto,
Estado — un pago dividido se resume como "Efectivo + QR" en la columna
Método, no se duplica la fila.

## Lo que queda a cargo de quien construya

- Nombres exactos de componentes nuevos (`SaleDetailPanel`,
  `ReceiptView`, etc.) y organización de archivos dentro de
  `src/components/admin/sales/`.
- Redacción exacta de textos de UI (labels, tooltips, mensajes de error).
- Query SQL concreta para `GET /api/reports/sales-summary` (agregando
  sobre `order_totals` con los mismos filtros de fecha/método/estado que
  la tabla).
