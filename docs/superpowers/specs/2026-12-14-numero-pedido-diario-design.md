# Diseño: número de pedido diario por jornada de caja

## Intención y por qué
Hoy el "número de pedido" que se muestra en todos lados (lista de pedidos,
panel de detalle, ticket impreso) es el `id` autoincremental interno de la
tabla `orders`. Ese `id` nunca se reinicia, así que un día termina en el
pedido 50 y al día siguiente sigue en 51, lo cual confunde en el local.

Se quiere un número que se reinicie cada vez que se abre una jornada de
caja nueva ("caja" = `cash_sessions`), manteniendo el `id` interno intacto
porque de él dependen las relaciones con pagos, inventario, etc.

## Alcance
- **Sí**: nuevo número correlativo por jornada, visible en pedidos, POS,
  panel de detalle y ticket impreso.
- **No**: cambiar el `id` interno, renumerar pedidos históricos, tocar la
  lógica de cobro o de cierre de caja.

## Decisiones ya tomadas (con el usuario)
1. El número se reinicia **por jornada de caja abierta**, no por fecha de
   calendario (opción A).
2. Para que la numeración sea inequívoca, **crear un pedido exigirá tener
   una jornada de caja abierta** (opción A1). Hoy solo se exigía para
   cobrar; se extiende esa misma regla a la creación del pedido. Esto es
   un cambio de comportamiento menor: quien intente tomar un pedido sin
   abrir caja antes verá el mismo error que ya existe para cobrar
   ("No hay una jornada de caja abierta").

## Enfoque técnico
- **Esquema** (`orders`): dos columnas nuevas.
  - `cash_session_id int REFERENCES cash_sessions(id)` — jornada a la que
    pertenece el pedido.
  - `daily_number int` — correlativo dentro de esa jornada (1, 2, 3...).
- **Trigger** (`order_before()`, rama INSERT): al crear el pedido,
  - `NEW.cash_session_id := open_session();` (ya existe esta función; si
    no hay jornada abierta, lanza la excepción de siempre).
  - `NEW.daily_number := 1 + MAX(daily_number) de pedidos con ese mismo
    cash_session_id` (0 si es el primero).
  - Para evitar que dos pedidos simultáneos se lleven el mismo número, se
    bloquea la fila de la jornada (`FOR UPDATE`) antes de calcular el
    máximo, en vez del `FOR SHARE` actual de `open_session()`.
- **Pedidos históricos**: quedan con `cash_session_id`/`daily_number` en
  `NULL` (no se migran datos). La UI usa el `id` como respaldo para esos
  casos (`#{dailyNumber ?? id}`), así no se rompe nada viejo.

## Formato visible
- **Listas, panel de detalle, POS**: número grande pasa de `#{id}` a
  `#{dailyNumber}` (con respaldo a `id` si es `null`). La fecha completa
  ya se muestra aparte, así que no hace falta repetirla ahí.
- **Ticket impreso** (`receiptPrint.ts`): el código `V-000050` (basado en
  `id`) pasa a ser un código que combina fecha + correlativo, por ejemplo
  `V-141225-007` (ddmmyy + correlativo de 3 dígitos), usando la fecha del
  propio pedido (`createdAt`) y su `dailyNumber`.

## Archivos que se tocan
- `prisma/schema.prisma` + nueva migración SQL (columnas + trigger).
- `src/types/admin.ts` (agregar `cashSessionId`/`dailyNumber` a `Order`).
- `src/app/admin/orders/page.tsx`, `src/components/admin/OrderDetailPanel.tsx`,
  `src/components/admin/pos/CurrentOrderPanel.tsx`,
  `src/components/admin/pos/ConfirmOrderModal.tsx` (mostrar el nuevo número).
- `src/lib/receiptPrint.ts` (nuevo formato de código en el ticket).

## Queda a criterio del implementador
- Formato exacto del padding del correlativo en el ticket (se propone 3
  dígitos, ajustable si el volumen diario lo supera).
- Mensaje de error que verá el mesero si intenta crear un pedido sin caja
  abierta (reusar el texto ya existente de `open_session()`).
