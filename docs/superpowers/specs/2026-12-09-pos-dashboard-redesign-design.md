# Diseño: Rediseño del panel + módulo POS integrado

## Intención y por qué

El sistema hoy es un panel administrativo funcional (Productos, Pedidos, Clientes,
Caja, Usuarios) pero sin pantalla de venta rápida: para cobrar, un empleado crea un
pedido vacío y va agregando items uno por uno desde la vista de detalle. El dueño
quiere una pantalla de **Punto de Venta (POS)** pensada para atención rápida de
clientes (buscar producto → elegir presentación → cobrar → siguiente cliente), y
que todo el panel adopte una identidad visual profesional y minimalista unificada
(naranja/blanco) en vez de la paleta heredada de la landing (roja/mostaza). La
landing pública ya no es necesaria: el proyecto es solo sistema administrativo.

## Objetivos

- Pantalla POS de dos columnas (catálogo | pedido actual) para crear pedidos y
  cobrarlos sin navegar entre pantallas.
- Un sistema de modales y toasts reutilizable que reemplace `alert()`/`confirm()`/
  `prompt()` en todo el panel.
- Re-skin completo del panel con la paleta e iconografía (Lucide) especificadas.
- Nueva navegación agrupada en "Operaciones" (POS, Pedidos, Ventas) y
  "Administración" (Productos, Inventario, Clientes, Personal, Caja, Reportes,
  Configuración).
- Pantallas nuevas para tablas que ya tienen API pero no UI: `inventory_movements`
  (Inventario) e historial de `cash_sessions` (Caja).
- Reporte básico de ventas real usando la vista `order_totals`.
- Eliminar la landing pública (`src/app/page.tsx` actual y `src/components/site/*`)
  y cualquier asset en `public/` que solo ella use.

## No-objetivos

- No se tocan los ENUM, triggers, vistas ni constraints de Postgres.
- No se crean tablas nuevas.
- No se reemplaza la autenticación por cookie/JWT existente.
- Configuración no tendrá persistencia real (no hay tabla de settings): queda
  como placeholder "próximamente", documentado como limitación.

## Anti-objetivos (que no se busca)

- Que el panel administrativo se sienta como una pantalla de ventas saturada:
  Productos/Clientes/Personal/Caja conservan su propia estructura, solo cambian
  de piel visual.
- Cálculos de precio/stock/caja hechos en el cliente: todo total, saldo pendiente
  y efectivo esperado se muestra tal cual lo devuelve el backend (`order_totals`,
  `cash_summary`, triggers).
- Confirmar un pago QR/tarjeta solo porque se seleccionó el método: la referencia
  queda registrada, pero no se simula una confirmación bancaria que no existe.

## Restricciones

- Todo pago requiere una jornada de caja abierta (igual que hoy); la UI debe
  chequear `/api/cash-sessions/current` antes de habilitar el cobro.
- Un pedido solo se edita en `en_preparacion` y sin pagos vigentes (ya lo aplican
  los triggers; la UI solo debe mostrar el error, no pelear contra la regla).
- `request_key` (UUID) se sigue usando para evitar cobros duplicados, igual que
  en la vista de detalle actual.
- Nunca eliminar físicamente pedidos/pagos/movimientos (ya lo impiden los
  triggers `forbid_change`).

## Enfoques considerados

1. **Reescritura total de una sola vez.** Todo el panel se reconstruye en un solo
   paso con el nuevo sistema de diseño. Más consistente desde el día uno, pero
   es un cambio enorme y riesgoso de validar (sección 15 pide comprobar que nada
   existente se rompa).
2. **Incremental, por capas.** Primero las piezas compartidas (tokens de color,
   `Toast`, `Modal`, `Button`/`Card`, iconos Lucide), después re-skin de las
   páginas existentes una por una, y en paralelo las pantallas nuevas (POS,
   Inventario, historial de Caja, Reportes). Permite verificar cada pieza contra
   el comportamiento actual antes de seguir, y entregar valor (ej. POS) sin
   esperar a que todo el panel esté re-pintado.
3. **Isla aparte para el POS.** Dejar las páginas actuales intactas y construir el
   POS con su propio estilo, sin tocar el resto. Se descarta: el propio pedido
   pide una navegación unificada "Operaciones/Administración" y una identidad
   visual consistente en todo el panel; un POS con piel distinta al resto
   rompería justamente eso.

**Elegido: enfoque 2 (incremental por capas).** Es el que mejor calza con la
validación final pedida (no romper lo que ya funciona) y permite construir el
sistema de modales/toasts una sola vez y reusarlo en todo el panel, incluidas las
páginas viejas, sin duplicar lógica.

## Decisiones de diseño (mis llamadas)

- **Detalle de pedido = panel lateral, no modal ni página aparte.** La sección 8
  pide "modal o panel lateral"; elijo panel lateral deslizante porque el detalle
  tiene varias secciones (items, pagos, acciones) que no caben cómodas en un
  modal. Extraigo la lógica actual de `/admin/orders/[id]` a un componente
  `OrderDetailPanel` reutilizable: la ruta `/admin/orders/[id]` sigue existiendo
  (permite enlazar directo a un pedido) y además se abre como panel desde la
  lista de Pedidos y desde el POS al confirmar un pedido.
- **"Ventas" (grupo Operaciones) = bitácora de pagos**, de solo lectura, filtrable
  por fecha/método, distinta de "Pedidos" (que es gestión: cambiar estado,
  cobrar, cancelar) y de "Reportes" (que es agregados). Se arma sobre
  `/api/payments` con filtros nuevos por fecha (ya existe la tabla, solo se
  añaden query params al GET existente).
- **Carrito del POS es 100% client-side hasta confirmar.** Elegir producto no
  llama al backend. Al presionar "Confirmar pedido": `POST /api/orders` (crea el
  pedido vacío) y luego `POST /api/order-items/bulk` (ya existe) con todos los
  items del carrito en una sola llamada transaccional. Esto calza con los pasos
  1-9 de la sección 6 del pedido y reusa el endpoint bulk que ya existe sin
  crear uno nuevo.
- **Reportes = sumatorias diarias de `order_totals`.** Nuevo endpoint de solo
  lectura `GET /api/reports/sales?from&to` que agrupa por día (total, pagado,
  pendiente, cantidad de pedidos). Es una vista agregada sobre una vista ya
  existente, no una tabla nueva ni lógica de negocio duplicada.
- **Toasts y modales: componentes propios, sin librería nueva** (el pedido pide
  no añadir librerías innecesarias). Un `ToastProvider` + `useToast()` con
  contexto de React, y un `Modal` base reutilizado por los 12 modales pedidos en
  la sección 9. Única librería nueva: `lucide-react` (pedida explícitamente para
  iconografía).
- **Modo oscuro:** variables CSS (`data-theme="dark"` en `<html>`), con un
  toggle en la navegación que persiste en `localStorage`. Claro es el default.
- **Configuración:** placeholder "próximamente" dentro del grupo Administración,
  documentando que no hay tabla de settings todavía.
- **Ruta `/`:** redirige a `/admin` (ya acordado con el usuario antes de este
  pedido), sin landing pública.

## Lo que queda a cargo de quien construya

- Nombres de archivo exactos de cada componente/página dentro de la estructura
  ya existente (`src/app/admin/...`, `src/components/admin/...`).
- Microcopy exacto de toasts más allá de los ejemplos ya dados en la sección 9
  del pedido.
- Breakpoints responsive específicos (tablet vs desktop) dentro de las pautas de
  la sección 13.
