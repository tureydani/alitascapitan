# Rediseño de backend para el nuevo esquema de base de datos (Alitas Capitan)

## Intención y por qué

La base de datos se reemplazó por un esquema más completo (`database_schema.sql`):
agrega `customers`, `product_presentations`, `inventory_movements`,
`cash_sessions`, `payments`, `cash_movements`, y mueve buena parte de las
reglas de negocio (descuento de stock, cálculo de precio por ítem, control de
pagos y caja) a funciones/triggers de Postgres. El código de la app (rutas API,
validación Zod, tipos, páginas admin) todavía asume el esquema viejo y no
compila ni funciona contra la base nueva. Hay que adaptarlo.

## Goals

- Adaptar `products`, `orders`, `order_items`, `users` a los campos reales del
  nuevo esquema.
- Crear la misma estructura de carpetas (`src/app/api/<entidad>/route.ts` +
  `[id]/route.ts`) para las tablas nuevas: `customers`, `product_presentations`,
  `inventory_movements`, `cash_sessions`, `payments`, `cash_movements`.
- Traducir los `RAISE EXCEPTION` de los triggers en respuestas de error
  legibles, en vez de un 500 genérico.
- Limpiar los nombres de relación feos que dejó la introspección de Prisma
  (`users_orders_cancelled_byTousers`, etc.) antes de construir sobre ellos.
- Dejar páginas admin simples y funcionales para las entidades nuevas
  (clientes, presentaciones, caja, pagos), sin pulir el diseño visual.
- Verificar con pruebas manuales/smoke (sin agregar un framework de testing
  nuevo, porque el proyecto no tiene uno) que los CRUDs nuevos y adaptados
  funcionan de punta a punta contra la base real.

## Non-goals

- Rediseño visual/UX del admin (lo hace el usuario después).
- Introducir un framework de testing (Jest/Vitest) — no existe hoy en el
  proyecto y agregarlo es una decisión aparte.
- Reimplementar en la app reglas que el trigger ya garantiza (ej. no se valida
  "¿hay sesión de caja abierta?" en TS si el trigger ya lo hace y basta
  traducir el error).

## Anti-goals / riesgos conocidos

- **Se pierde la foto de producto.** La tabla `products` nueva no tiene
  `image_url`. `src/lib/upload.ts` deja de usarse desde los productos; se
  mantiene el archivo (puede servir para otra cosa) pero no se llama más
  desde `products/route.ts`.
- **Las facturas (`invoices`) desaparecen.** Se reemplazan conceptualmente
  por `payments` + la vista `order_totals` (saldo pendiente por pedido). La
  carpeta `src/app/api/invoices/` y la página `admin/invoices` se eliminan.

## Constraints

- Seguir el patrón ya establecido: Zod en `validation.ts`, helpers de error en
  `api.ts`, `requireSession` para auth, `serialize` para Decimals.
- Los triggers son la fuente de verdad para las reglas de negocio; el código
  de la ruta debe ser lo más fino posible (un `create`/`update`/`delete` con
  manejo de errores), no reimplementar lo que el trigger ya hace.
- No tocar el esquema SQL (`database_schema.sql` / migración) — ya está
  aplicado y correcto.

## Approach (decidido)

Una sola vía razonable aquí (no hay alternativas de arquitectura en juego):
mantener el patrón existente de Next route handlers + Prisma, con dos ajustes:

1. **Capa de traducción de errores de trigger.** Los `RAISE EXCEPTION` de
   Postgres llegan a Prisma como `PrismaClientUnknownRequestError` (no tienen
   código conocido como P2002/P2025). Se agrega a `src/lib/api.ts` una función
   que detecta este caso, extrae el mensaje humano que puso el trigger
   (viene en `err.message`, buscando el texto después de `ERROR:`) y lo
   devuelve como 400 en vez de 500.
2. **Limpieza de `schema.prisma`.** Antes de escribir código nuevo, se edita
   manualmente el schema introspectado para:
   - renombrar relaciones ambiguas (`users_orders_user_idTousers` →
     `handledBy`, `users_orders_cancelled_byTousers` → `cancelledBy`, etc.)
     con `@relation("...")` + nombre de campo limpio.
   - mapear columnas `snake_case` a nombres de campo `camelCase` con `@map`,
     igual que se hacía en el schema viejo (`orderId @map("order_id")`).
   - Esto es cosmético para Prisma Client; no cambia la base de datos.

## Decisiones pendientes, resueltas

- **Entregar pedido sin pagar.** No se permite. El `PUT /orders/[id]` que
  intente cambiar `status` a `entregado` valida primero (con una query a
  `order_totals` o el cálculo equivalente) que el saldo pendiente sea 0;
  si no, devuelve 400. Esta regla no existe en el trigger, así que es
  lógica nueva en la ruta (única reimplementación de regla de negocio en TS
  de todo este trabajo, documentada aquí para que no se pierda de vista).
- **`payments.request_key`.** Sí se usa. El front genera un UUID
  (`crypto.randomUUID()`) al abrir el formulario de cobro y lo manda en el
  POST; si el usuario reintenta por un fallo de red reenvía el mismo UUID,
  y la restricción `UNIQUE` de la columna hace que el segundo intento
  choque con P2002 en vez de cobrar dos veces (se traduce ese 409 a "Este
  cobro ya se registró").
- **Ocultar acciones admin-only en la UI para `empleado`.** Sí. Anular
  pago, cerrar jornada de caja y registrar un `ajuste` de stock no se
  muestran si `session.role !== "admin"`. El backend igual exige
  `requireSession(["admin"])` en esas mutaciones — la UI es solo cosmética,
  el trigger/ruta sigue siendo la autoridad real.

## Estructura de rutas (API)

Modificadas:
- `products` — campos: `name`, `unit`, `stock`, `available` (sin price/type/
  status/imageUrl).
- `orders` — `customerId?`, `handledBy` (antes `handledById`, ahora
  obligatorio = sesión), `status` (crear siempre en `en_preparacion`; update
  solo puede ir a `entregado` o `cancelado`, con `cancelReason` +
  `cancelledBy` obligatorios si se cancela).
- `order_items` — `presentationId` en vez de `productId`; `note` opcional;
  precio/unidades ya no se calculan en TS (los pone el trigger). Se elimina la
  lógica manual de `$transaction` para stock en `order-items/route.ts`.
- `users` — sin cambios de fondo (default de rol cambia a `empleado`).

Nuevas (mismo patrón carpeta + `[id]`):
- `customers` — CRUD simple.
- `product-presentations` — list (filtra por `productId`), create, update,
  delete. Sin página admin propia: se gestiona embebido en la página de
  edición de producto.
- `inventory-movements` — list (filtra por `productId`), create. Solo
  `entrada` y `ajuste` son creables desde la app (`venta`/`reversion` las
  genera el trigger al tocar `order_items`); sin `[id]` porque son
  inmutables (el trigger prohíbe update/delete).
- `cash-sessions` — list, create (abrir), `[id]` solo PUT (cerrar con
  `countedAmount`). Sin DELETE (trigger lo prohíbe). Se agrega
  `GET /cash-sessions/current` como azúcar para "¿hay una jornada abierta?".
- `payments` — list (filtra por `orderId`), create, `[id]` solo PUT (anular
  con `voidReason`). Sin DELETE.
- `cash-movements` — list (filtra por `cashSessionId`), create. Sin `[id]`
  (inmutables).

## UI admin (funcional, sin pulir)

- `admin/products`: quitar campos price/type/status/imagen del formulario;
  agregar gestión de presentaciones (nombre + precio + unidades) dentro de la
  página de edición del producto.
- `admin/orders` y `admin/orders/[id]`: selector de cliente en vez de texto
  libre; mostrar saldo pendiente (`order_totals`); acción de cancelar con
  motivo; registrar/anular pagos desde el detalle del pedido.
- `admin/invoices` se elimina.
- `admin/customers` (nueva): tabla simple con alta/edición/borrado.
- `admin/caja` (nueva): abrir/cerrar jornada, ver `cash_summary` de la
  jornada actual, registrar ingresos/egresos.

## Verificación

Sin introducir un framework de test: un script en `scripts/smoke-test.mjs`
que, contra la base real (dev), ejercite el flujo completo (crear cliente →
producto → presentación → pedido → item → pago → cerrar caja → cancelar un
pedido de prueba) y falle con mensaje claro si algo no cuadra. Se corre con
`node scripts/smoke-test.mjs` después de `npm run dev`. Además, correr
`npx tsc --noEmit` para confirmar que todo compila.

## Qué queda a criterio del que construye

- Nombres exactos de archivos/componentes dentro de cada carpeta admin,
  mientras sigan el patrón ya usado.
- Mensajes de error exactos devueltos al usuario (en español, cortos, como
  los existentes).
- Si el "resumen de caja" se muestra como tabla o como tarjetas — cualquier
  solución simple vale, se mejora visualmente después.
