# Rediseño del panel + módulo POS — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reemplazar la landing pública por un panel administrativo único,
re-skineado con la identidad naranja/blanco pedida, con un sistema de
modales/toasts reutilizable, y agregar las pantallas que faltan (POS, Ventas,
Inventario, historial de Caja, Reportes, Configuración) sobre el backend ya
existente.

**Architecture:** Next.js 16 App Router + React 19 + Tailwind 4 sobre el backend
Prisma/Postgres ya existente (sin cambios de esquema). Se construye primero un
kit de UI compartido (tokens de color, `Toast`, `Modal`, `Button`, `Card`,
Lucide) y luego se re-skinean las páginas existentes y se agregan las nuevas,
cada una como una tarea independiente y verificable.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind 4, Prisma 6,
`lucide-react` (nueva dependencia, única agregada), Zod (ya en uso).

**Spec:** [docs/superpowers/specs/2026-12-09-pos-dashboard-redesign-design.md](../specs/2026-12-09-pos-dashboard-redesign-design.md)

## Global Constraints

- Paleta exacta: blanco `#FFFFFF`, fondo `#F5F6F8`, borde `#E5E7EB`, naranja
  `#EA580C`, naranja hover `#C2410C`, texto `#292524`, gris secundario
  `#78716C`, verde `#16A34A`, amarillo `#D97706`, rojo `#DC2626`.
- Cero `alert()`/`confirm()`/`prompt()` del navegador en el código nuevo o
  modificado; todo pasa por `Modal`/`Toast`.
- Ningún cálculo de precio, stock o caja en el cliente: todo total/saldo/
  efectivo esperado viene del backend (`order_totals`, `cash_summary`,
  triggers).
- No se crean tablas, columnas ni ENUM nuevos. No se modifica la autenticación.
- `request_key` (UUID) obligatorio en todo POST a `/api/payments` disparado
  desde la UI nueva.
- Ninguna operación de borrado físico; las acciones "eliminar" sobre pedidos/
  pagos/jornadas no existen en la UI (los triggers las rechazarían).
- Única dependencia nueva permitida: `lucide-react`.

## Review Focus

- **Cobrar sin jornada de caja abierta:** el botón de cobro (POS y panel de
  pedido) debe deshabilitarse y mostrar un toast de advertencia, no solo
  fallar tras el submit.
- **Doble clic en "Confirmar pago":** el modal de pago debe bloquear su botón
  mientras la petición está en vuelo (reusa `requestKey` + estado "procesando")
  para no disparar dos pagos.
- **Pedido con pago vigente ya no editable:** al abrir el panel de detalle de
  un pedido con pagos vigentes, los controles de agregar/quitar item deben
  estar ocultos, no solo fallar al enviar.
- **`stock === null`** en Inventario y en las tarjetas del POS debe mostrarse
  como "Sin control de stock", nunca como `0` o vacío.
- **Filtro de fechas vacío o invertido en Ventas/Reportes** (p. ej. `from` >
  `to`, o ambos vacíos) debe devolver un resultado vacío o el rango por
  defecto sin romper la página, nunca un 500.

---

## Mapa de archivos

**Nuevos (UI compartida):**
- `src/components/ui/Toast.tsx`, `src/components/ui/Modal.tsx`,
  `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`
- `src/hooks/useTheme.ts`

**Nuevos (admin, por página):**
- `src/components/admin/ConfirmModal.tsx`, `CustomerFormModal.tsx`,
  `PaymentModal.tsx`, `CancelOrderModal.tsx`, `VoidPaymentModal.tsx`,
  `OrderDetailPanel.tsx`, `SlideOver.tsx`
- `src/components/admin/caja/OpenSessionModal.tsx`, `CloseSessionModal.tsx`,
  `CashMovementModal.tsx`
- `src/components/admin/inventory/InventoryMovementModal.tsx`
- `src/components/admin/pos/ProductCatalog.tsx`,
  `CurrentOrderPanel.tsx`, `PresentationPickerModal.tsx`,
  `ConfirmOrderModal.tsx`
- `src/app/admin/pos/page.tsx`, `src/app/admin/inventory/page.tsx`,
  `src/app/admin/caja/history/page.tsx`, `src/app/admin/sales/page.tsx`,
  `src/app/admin/reports/page.tsx`, `src/app/admin/settings/page.tsx`
- `src/lib/reports.ts`, `src/app/api/reports/sales/route.ts`

**Modificados:** `src/app/globals.css`, `src/app/layout.tsx`,
`src/app/page.tsx`, `src/app/admin/layout.tsx`,
`src/components/admin/AdminNav.tsx`, `src/app/admin/products/page.tsx`,
`src/app/admin/customers/page.tsx`, `src/app/admin/users/page.tsx`,
`src/app/admin/login/page.tsx`, `src/app/admin/orders/page.tsx`,
`src/app/admin/orders/[id]/page.tsx`, `src/app/admin/caja/page.tsx`,
`src/app/api/payments/route.ts`, `package.json`.

**Eliminados:** `src/components/site/*` (6 archivos), `src/hooks/useCarousel.ts`,
`src/lib/cart.ts`, assets de `public/` que solo use la landing.

---

### Task 1: Dependencia Lucide + tokens de color/tema

**Files:**
- Modify: `package.json`
- Modify: `src/app/globals.css`
- Create: `src/hooks/useTheme.ts`

**Interfaces:**
- Produces: variables CSS `--color-bg`, `--color-surface`, `--color-border`,
  `--color-primary`, `--color-primary-hover`, `--color-text`,
  `--color-text-muted`, `--color-success`, `--color-warning`,
  `--color-danger` (valores de Global Constraints), activas por defecto y
  redefinidas bajo `[data-theme="dark"]`. `useTheme(): { theme: "light"|"dark"; toggle: () => void }`
  (lee/escribe `localStorage["theme"]` y el atributo `data-theme` en
  `document.documentElement`).

- [ ] **Step 1:** Instalar `lucide-react`: `npm install lucide-react`
- [ ] **Step 2:** Reemplazar en `src/app/globals.css` el bloque `:root`/`@theme inline`
  por los tokens de Global Constraints (modo claro) y agregar un bloque
  `[data-theme="dark"]` con una variante oscura razonable de cada token.
  Eliminar las `@keyframes`/clases `drip-text`, `slide-down`, `flash-once`,
  `title-flash-pop`, `footer-*` (section "Ported from..." — solo las usaba la
  landing, que se elimina en la Task 4).
- [ ] **Step 3:** Implementar `useTheme()` en `src/hooks/useTheme.ts`.
- [ ] **Step 4 (verificación manual):** `npm run dev`, abrir cualquier página
  admin, confirmar en devtools que `:root` expone los tokens nuevos y que no
  quedan referencias a `--color-rojo`/`--color-mostaza` rotas (build sin
  warnings de Tailwind por clases inexistentes).
- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/app/globals.css src/hooks/useTheme.ts
git commit -m "feat: tokens de color naranja/blanco y toggle de tema oscuro"
```

---

### Task 2: Sistema de Toasts

**Files:**
- Create: `src/components/ui/Toast.tsx`
- Modify: `src/app/layout.tsx`

**Interfaces:**
- Produces: `<ToastProvider>` (envuelve `children`), hook
  `useToast(): { success(msg: string): void; warning(msg: string): void; error(msg: string): void }`.
  Éxito y advertencia se auto-descartan a los 4s; error permanece hasta que el
  usuario lo cierra con una X.
- Consumes: tokens de Task 1 (`--color-success`, `--color-warning`, `--color-danger`).

- [ ] **Step 1:** Implementar `ToastProvider`/`useToast` en `Toast.tsx` con
  contexto de React y una pila de toasts renderizada en un `<div>` fijo
  (esquina inferior derecha).
- [ ] **Step 2:** Envolver `{children}` de `src/app/layout.tsx` con `<ToastProvider>`.
- [ ] **Step 3 (verificación manual):** Agregar temporalmente un botón de
  prueba en `/admin` que llame a `useToast().success("prueba")`, confirmar que
  aparece y desaparece solo a los 4s, y que `error("prueba")` no desaparece
  sola. Quitar el botón de prueba antes de continuar.
- [ ] **Step 4: Commit**

```bash
git add src/components/ui/Toast.tsx src/app/layout.tsx
git commit -m "feat: sistema de notificaciones toast"
```

---

### Task 3: Modal base, ConfirmModal, Button, Card

**Files:**
- Create: `src/components/ui/Modal.tsx`, `src/components/ui/Button.tsx`,
  `src/components/ui/Card.tsx`, `src/components/admin/ConfirmModal.tsx`

**Interfaces:**
- Produces: `<Modal isOpen title onClose>children</Modal>` (overlay +
  `Escape`/click-fuera para cerrar, foco inicial en el modal);
  `<Button variant="primary"|"secondary"|"danger" loading? disabled?>`;
  `<Card>`; `<ConfirmModal isOpen title message confirmLabel danger? onConfirm onClose loading?>`.
  Todo modal de acción destructiva o financiera usa `ConfirmModal` o `Modal`
  directamente — nunca `window.confirm`.

- [ ] **Step 1:** Implementar `Button` y `Card` con las clases Tailwind de la
  paleta de Task 1 (primario = fondo naranja/hover naranja oscuro, bordes
  `--color-border`, esquinas `rounded-xl`, sombra suave).
- [ ] **Step 2:** Implementar `Modal` (portal simple con `createPortal` o
  posicionamiento fixed; sin animaciones innecesarias per Global Constraints).
- [ ] **Step 3:** Implementar `ConfirmModal` sobre `Modal` + `Button`.
- [ ] **Step 4 (verificación manual):** Montar `ConfirmModal` en una página de
  prueba temporal, confirmar que Escape y click fuera cierran, que el botón
  queda deshabilitado mientras `loading`, y que no dispara `onConfirm` dos
  veces con doble clic rápido.
- [ ] **Step 5: Commit**

```bash
git add src/components/ui/Modal.tsx src/components/ui/Button.tsx src/components/ui/Card.tsx src/components/admin/ConfirmModal.tsx
git commit -m "feat: componentes base Modal, Button, Card y ConfirmModal"
```

---

### Task 4: Eliminar la landing pública

**Files:**
- Delete: `src/components/site/AnimatedUnderlineCenterExpand.tsx`,
  `CarouselSection.tsx`, `CartModal.tsx`, `Footer.tsx`, `Header.tsx`,
  `ProductsMenu.tsx`, `src/hooks/useCarousel.ts`, `src/lib/cart.ts`
- Modify: `src/app/page.tsx`

**Interfaces:**
- Produces: `GET /` responde con un redirect 307 a `/admin` (`redirect("/admin")`
  de `next/navigation` en un Server Component).

- [ ] **Step 1:** Buscar referencias restantes a los archivos a borrar
  (`grep -rn "components/site\|useCarousel\|lib/cart" src`) y confirmar que
  solo los usa `src/app/page.tsx`.
- [ ] **Step 2:** Borrar los 8 archivos listados arriba.
- [ ] **Step 3:** Reemplazar el contenido de `src/app/page.tsx` por un
  Server Component que llama `redirect("/admin")`.
- [ ] **Step 4:** Revisar `public/` (`ls public`) y borrar los assets que solo
  usaba la landing (ej. imágenes de carrusel) si ya no los referencia nada en
  `src/`.
- [ ] **Step 5 (verificación):** `npm run build` pasa sin errores de imports
  rotos. Manualmente: visitar `/` redirige a `/admin` (o `/admin/login` si no
  hay sesión).
- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: eliminar landing pública, el sistema es admin-only"
```

---

### Task 5: Navegación admin rediseñada

**Files:**
- Modify: `src/components/admin/AdminNav.tsx`, `src/app/admin/layout.tsx`

**Interfaces:**
- Consumes: `useTheme()` (Task 1), iconos de `lucide-react`.
- Produces: `AdminNav` con dos grupos visuales — **Operaciones** (POS,
  Pedidos, Ventas) y **Administración** (Productos, Inventario, Clientes,
  Personal, Caja, Reportes, Configuración) — más un botón de toggle de tema.
  Las rutas que aún no existen (`/admin/pos`, `/admin/sales`,
  `/admin/inventory`, `/admin/reports`, `/admin/settings`) se agregan al array
  de links ya aquí; sus páginas se crean en tareas posteriores, así que hasta
  entonces apuntan a un 404 esperado (no bloquea esta tarea).

- [ ] **Step 1:** Reestructurar el array `links` de `AdminNav` en dos grupos
  con sus iconos Lucide (`ShoppingCart`, `ClipboardList`, `Receipt`,
  `Package`, `Boxes`, `Users`, `UserCog`, `Wallet`, `BarChart3`, `Settings`).
  "Personal" apunta a `/admin/users` (nombre visible cambia, ruta no).
- [ ] **Step 2:** Re-skinear el nav con los tokens de Task 1 (fondo blanco,
  activo = naranja) y agregar el botón de tema (`Sun`/`Moon` de Lucide)
  llamando a `useTheme().toggle`.
- [ ] **Step 3:** Actualizar el fondo de `src/app/admin/layout.tsx` a
  `var(--color-bg)` en vez de `#FFFBE8`.
- [ ] **Step 4 (verificación manual):** `/admin` muestra los dos grupos, el
  resaltado del link activo funciona, y el toggle de tema cambia los colores
  de fondo/tarjeta.
- [ ] **Step 5: Commit**

```bash
git add src/components/admin/AdminNav.tsx src/app/admin/layout.tsx
git commit -m "feat: navegacion admin agrupada en Operaciones/Administracion"
```

---

### Task 6: Re-skin Productos + borrado por ConfirmModal

**Files:**
- Modify: `src/app/admin/products/page.tsx`

**Interfaces:**
- Consumes: `Card`, `Button`, `ConfirmModal` (Task 3), `useToast` (Task 2).

- [ ] **Step 1:** Reemplazar los `<div>`/`<table>` planos por `Card` para los
  contenedores de formulario y tabla, y los botones por `Button`.
- [ ] **Step 2:** Reemplazar `confirm("¿Eliminar este producto?")` por un
  `ConfirmModal` controlado por estado (`deletingProduct: Product | null`).
- [ ] **Step 3:** Reemplazar los `setError`/mensajes en texto plano por
  `useToast().error(...)` en los catch, y un `useToast().success(...)` tras
  guardar/crear/eliminar con éxito.
- [ ] **Step 4 (verificación manual):** Crear, editar, eliminar un producto y
  una presentación desde la UI; confirmar que no aparece ningún
  `window.confirm` y que los toasts se muestran.
- [ ] **Step 5: Commit**

```bash
git add src/app/admin/products/page.tsx
git commit -m "style: re-skin de Productos con Card/Button/ConfirmModal/Toast"
```

---

### Task 7: CustomerFormModal + re-skin Clientes

**Files:**
- Create: `src/components/admin/CustomerFormModal.tsx`
- Modify: `src/app/admin/customers/page.tsx`

**Interfaces:**
- Produces: `<CustomerFormModal isOpen onClose onCreated={(customer: Customer) => void}>`
  — modal con nombre (obligatorio) y NIT/CI (opcional), hace `POST /api/customers`
  y llama `onCreated` con la respuesta. Reutilizable por Task 12 (POS).
- Consumes: `Modal`, `Button` (Task 3), `useToast` (Task 2).

- [ ] **Step 1:** Implementar `CustomerFormModal` extrayendo la validación ya
  existente de `createCustomerSchema` (solo en el backend; el frontend
  simplemente envía y muestra el error que venga).
- [ ] **Step 2:** Re-skinear `/admin/customers/page.tsx` con `Card`/`Button`,
  usando `CustomerFormModal` para "nuevo cliente" en vez del formulario
  inline actual, y `useToast` para resultados.
- [ ] **Step 3 (verificación manual):** Crear un cliente desde el modal,
  confirmar que aparece en la lista y el toast de éxito.
- [ ] **Step 4: Commit**

```bash
git add src/components/admin/CustomerFormModal.tsx src/app/admin/customers/page.tsx
git commit -m "feat: modal de cliente reutilizable y re-skin de Clientes"
```

---

### Task 8: Re-skin Personal (Usuarios) y Login

**Files:**
- Modify: `src/app/admin/users/page.tsx`, `src/app/admin/login/page.tsx`

**Interfaces:**
- Consumes: `Card`, `Button`, `ConfirmModal`, `useToast`.

- [ ] **Step 1:** Re-skinear `/admin/users` igual que Task 6 (Card/Button,
  cualquier confirmación destructiva por `ConfirmModal`, toasts).
- [ ] **Step 2:** Re-skinear `/admin/login` con la paleta nueva (fondo
  `--color-bg`, tarjeta blanca centrada, botón primario naranja).
- [ ] **Step 3 (verificación manual):** Login funciona visualmente con la
  paleta nueva; alta/edición de usuario admin funciona igual que antes.
- [ ] **Step 4: Commit**

```bash
git add src/app/admin/users/page.tsx src/app/admin/login/page.tsx
git commit -m "style: re-skin de Personal y Login"
```

---

### Task 9: OrderDetailPanel + modales de pedido/pago + re-skin Pedidos

**Files:**
- Create: `src/components/admin/OrderDetailPanel.tsx`,
  `src/components/admin/SlideOver.tsx`, `src/components/admin/PaymentModal.tsx`,
  `src/components/admin/CancelOrderModal.tsx`, `src/components/admin/VoidPaymentModal.tsx`
- Modify: `src/app/admin/orders/[id]/page.tsx`, `src/app/admin/orders/page.tsx`

**Interfaces:**
- Produces: `<SlideOver isOpen onClose>children</SlideOver>` (panel lateral
  sobre `Modal`'s overlay, contenido ancla a la derecha).
  `<OrderDetailPanel orderId: number onChanged?: () => void>` — toda la lógica
  hoy en `orders/[id]/page.tsx` (cargar pedido, agregar/quitar item, marcar
  entregado), MENOS el formulario de pago y los flujos de cancelar/anular que
  se extraen a sus propios modales.
  `<PaymentModal isOpen orderId pending: number onClose onPaid={() => void}>`
  — section 7 completa (método, monto, referencia, `requestKey`, validación
  contra `pending`, bloqueo si no hay jornada abierta — consulta
  `/api/cash-sessions/current` al abrir).
  `<CancelOrderModal isOpen orderId onClose onCancelled={() => void}>` (pide
  motivo obligatorio). `<VoidPaymentModal isOpen paymentId onClose onVoided={() => void}>`
  (pide motivo, solo visible para `role === "admin"`).
- Consumes: `Modal`, `ConfirmModal`, `Button`, `Card` (Task 3), `useToast`
  (Task 2), tipos `Order`/`Payment`/`PaymentMethod` de `@/types/admin`.

- [ ] **Step 1:** Extraer de `orders/[id]/page.tsx` la carga y mutación de
  items/estado del pedido a `OrderDetailPanel`, dejando el bloque de pagos y
  cancelación fuera (se reemplazan por los modales).
- [ ] **Step 2:** Implementar `SlideOver` sobre `Modal`.
- [ ] **Step 3:** Implementar `PaymentModal` (chequeo de jornada abierta →
  si no hay, deshabilita el submit y muestra `useToast().warning("No hay una jornada de caja abierta")`
  en vez de dejar que falle el POST).
- [ ] **Step 4:** Implementar `CancelOrderModal` y `VoidPaymentModal` sobre
  `Modal`/`ConfirmModal`.
- [ ] **Step 5:** `orders/[id]/page.tsx` pasa a ser un wrapper fino que
  renderiza `<OrderDetailPanel orderId={Number(id)} />` a ancho completo (ya
  no slide-over) para mantener el deep-link.
- [ ] **Step 6:** Re-skinear `orders/page.tsx` (Card/Button), agregar filtro
  por estado (select) y búsqueda por número/cliente (input), y al hacer click
  en una fila abrir `OrderDetailPanel` dentro de un `SlideOver` en vez de
  navegar a la ruta.
- [ ] **Step 7 (verificación manual):** Desde `/admin/orders`: filtrar por
  estado, buscar por cliente, abrir un pedido en el panel lateral, agregar un
  item, cobrarlo parcialmente y completo desde `PaymentModal` (confirmar que
  doble clic no duplica el pago), cancelarlo con motivo, anular un pago como
  admin. Repetir la carga directa de `/admin/orders/[id]` y confirmar que
  sigue funcionando igual.
- [ ] **Step 8: Commit**

```bash
git add src/components/admin/OrderDetailPanel.tsx src/components/admin/SlideOver.tsx src/components/admin/PaymentModal.tsx src/components/admin/CancelOrderModal.tsx src/components/admin/VoidPaymentModal.tsx src/app/admin/orders
git commit -m "feat: panel lateral de pedido y modales de pago/cancelacion/anulacion"
```

---

### Task 10: Caja — modales, re-skin e historial de jornadas

**Files:**
- Create: `src/components/admin/caja/OpenSessionModal.tsx`,
  `CloseSessionModal.tsx`, `CashMovementModal.tsx`,
  `src/app/admin/caja/history/page.tsx`
- Modify: `src/app/admin/caja/page.tsx`

**Interfaces:**
- Produces: `OpenSessionModal`/`CloseSessionModal`/`CashMovementModal` sobre
  `Modal` (mismos campos que los formularios inline actuales). `CloseSessionModal`
  muestra el `expectedCash` ya cargado antes de pedir el monto contado y
  calcula/exhibe la diferencia (`countedAmount - expectedCash`) **solo como
  previsualización en el modal**; el valor que persiste es el que calcula el
  backend.
  `/admin/caja/history` lista `GET /api/cash-sessions` (ya devuelve todas,
  ordenadas desc) y al expandir una fila cerrada hace `GET /api/cash-sessions/:id`
  para mostrar su `summary` con la misma tabla que usa hoy `/admin/caja`.

- [ ] **Step 1:** Implementar los tres modales de Caja, reemplazando los
  formularios inline de `caja/page.tsx`.
- [ ] **Step 2:** Re-skinear `caja/page.tsx` (Card/Button/Toast) y agregar un
  link a `/admin/caja/history`.
- [ ] **Step 3:** Implementar `caja/history/page.tsx`: tabla de jornadas
  (id, apertura, cierre, diferencia si está cerrada) con fila expandible que
  carga el resumen completo.
- [ ] **Step 4 (verificación manual):** Abrir jornada, registrar un ingreso y
  un egreso, cerrar jornada viendo la diferencia antes de confirmar, y
  verificar que aparece en el historial con su resumen correcto.
- [ ] **Step 5: Commit**

```bash
git add src/components/admin/caja src/app/admin/caja
git commit -m "feat: modales de caja e historial de jornadas"
```

---

### Task 11: Inventario

**Files:**
- Create: `src/app/admin/inventory/page.tsx`,
  `src/components/admin/inventory/InventoryMovementModal.tsx`

**Interfaces:**
- Produces: `/admin/inventory` lista productos (`GET /api/products?pageSize=100`)
  con columnas Producto/Unidad/Stock/Disponibilidad (stock `null` →
  "Sin control de stock"); cada fila expande el historial
  (`GET /api/inventory-movements?productId=`) y tiene un botón "Registrar
  movimiento" que abre `InventoryMovementModal`.
  `InventoryMovementModal` (`productId`, `onClose`, `onRegistered`): tipo
  (entrada/ajuste — ajuste oculto para `role !== "admin"`), cantidad (positiva
  para entrada; para ajuste permite negativa salvo 0, como ya valida
  `createInventoryMovementSchema`), motivo obligatorio.

- [ ] **Step 1:** Implementar `InventoryMovementModal`.
- [ ] **Step 2:** Implementar `/admin/inventory/page.tsx` con la tabla y el
  historial expandible.
- [ ] **Step 3 (verificación manual):** Registrar una entrada como empleado
  (debe funcionar), intentar un ajuste como empleado (debe fallar con el
  mensaje del backend mostrado en un toast), registrar un ajuste como admin
  y confirmar que el stock de la tabla se actualiza tras recargar.
- [ ] **Step 4: Commit**

```bash
git add src/app/admin/inventory src/components/admin/inventory
git commit -m "feat: pantalla de Inventario con historial y registro de movimientos"
```

---

### Task 12: POS — catálogo, carrito y confirmación de pedido

**Files:**
- Create: `src/app/admin/pos/page.tsx`,
  `src/components/admin/pos/ProductCatalog.tsx`,
  `src/components/admin/pos/CurrentOrderPanel.tsx`,
  `src/components/admin/pos/PresentationPickerModal.tsx`,
  `src/components/admin/pos/ConfirmOrderModal.tsx`

**Interfaces:**
- Produces: tipo local `PosCartItem = { presentationId: number; productName: string; presentationName: string; unitPrice: number; quantity: number; note?: string }`
  y estado de carrito en `pos/page.tsx` (`cart: PosCartItem[]`, funciones
  `addItem`, `updateQuantity`, `updateNote`, `removeItem`, `clear`), más
  `customerId: number | null`.
  `ProductCatalog({ onPick: (product, presentation) => void })` — buscador +
  tarjetas desde `GET /api/products?available=true&pageSize=100`; al elegir
  presentación abre `PresentationPickerModal` (no agrega directo, section 9
  pide ese modal como componente propio) que llama `onPick`.
  `CurrentOrderPanel({ cart, customerId, onQuantityChange, onNoteChange, onRemove, onPickCustomer, onConfirm })`
  — lista, +/-, nota, total (suma local solo para mostrar antes de crear el
  pedido — el total real posterior lo da `order_totals`), botón "Confirmar
  pedido" deshabilitado si `cart.length === 0`.
  `ConfirmOrderModal({ isOpen, cart, customerId, onClose, onConfirmed: (orderId: number) => void })`
  — al confirmar: `POST /api/orders` → `POST /api/order-items/bulk` con los
  items del carrito, usando el `orderId` devuelto; en éxito llama
  `onConfirmed(orderId)` y limpia el carrito (Step 8 de la sección 6 del
  pedido); en error deja el carrito intacto y muestra `useToast().error(...)`.
- Consumes: `CustomerFormModal` (Task 7), `PaymentModal`/`OrderDetailPanel`/
  `SlideOver` (Task 9) — tras `onConfirmed(orderId)`, `pos/page.tsx` abre el
  pedido recién creado en un `SlideOver` con `OrderDetailPanel` para cobrarlo
  ahí mismo sin salir del POS.

- [ ] **Step 1:** Implementar `ProductCatalog` con buscador en tiempo real
  (filtro client-side sobre la lista ya cargada, sin categorías — el esquema
  no tiene columna de categoría, así que esa parte de la sección 5 no
  aplica, documentado aquí).
- [ ] **Step 2:** Implementar `PresentationPickerModal`.
- [ ] **Step 3:** Implementar `CurrentOrderPanel` con selector de cliente
  (buscar existentes vía `GET /api/customers`, "Cliente ocasional" por
  defecto, botón para abrir `CustomerFormModal`).
- [ ] **Step 4:** Implementar `ConfirmOrderModal`.
- [ ] **Step 5:** Ensamblar `pos/page.tsx` con el layout de dos columnas
  (catálogo izquierda, `CurrentOrderPanel` derecha, visible siempre incluso
  con scroll del catálogo).
- [ ] **Step 6 (verificación manual):** Flujo completo: buscar producto,
  elegir presentación, agregar dos líneas distintas, cambiar cantidad de una,
  agregar una observación, elegir "cliente ocasional", confirmar pedido,
  cobrarlo completo desde el panel que se abre, y confirmar que el pedido
  aparece correcto en `/admin/orders`. Repetir creando un cliente nuevo desde
  el POS. Repetir intentando confirmar con el carrito vacío (el botón debe
  estar deshabilitado).
- [ ] **Step 7: Commit**

```bash
git add src/app/admin/pos src/components/admin/pos
git commit -m "feat: pantalla POS con catalogo, carrito y confirmacion de pedido"
```

---

### Task 13: Ventas (bitácora de pagos)

**Files:**
- Modify: `src/app/api/payments/route.ts`
- Create: `src/app/admin/sales/page.tsx`

**Interfaces:**
- Produces: `GET /api/payments` acepta además `from`/`to` (fechas ISO,
  filtran por `paidAt`) y `method`; con `from`/`to` ausentes o inválidos no
  filtra por fecha (Review Focus: nunca 500 por rango vacío/invertido — si
  `from > to` simplemente no hay resultados, no es un error).
  `/admin/sales` — tabla de solo lectura (fecha, pedido, cliente, método,
  monto, estado vigente/anulado) con filtros de fecha y método.

- [ ] **Step 1:** Extender el `GET` de `payments/route.ts`: construir el
  `where` de Prisma agregando `paidAt: { gte, lte }` cuando `from`/`to` sean
  fechas válidas, y `method` cuando venga.
- [ ] **Step 2:** Agregar al final de `scripts/smoke-test.mjs` un `step` que
  llame `GET /api/payments?from=<hoy>&to=<hoy>` y verifique `status === 200`.
- [ ] **Step 3:** Implementar `/admin/sales/page.tsx`.
- [ ] **Step 4 (verificación):** `node scripts/smoke-test.mjs` contra
  `npm run dev` pasa. Manualmente: filtrar ventas de hoy y por método en la
  UI.
- [ ] **Step 5: Commit**

```bash
git add src/app/api/payments/route.ts scripts/smoke-test.mjs src/app/admin/sales
git commit -m "feat: filtro de fecha/metodo en pagos y pantalla de Ventas"
```

---

### Task 14: Reportes (ventas agregadas por día)

**Files:**
- Create: `src/lib/reports.ts`, `src/app/api/reports/sales/route.ts`,
  `src/app/admin/reports/page.tsx`

**Interfaces:**
- Produces: `getSalesReport(from: Date, to: Date): Promise<{ day: string; orders: number; total: number; paid: number; pending: number }[]>`
  en `reports.ts`, usando una consulta raw sobre la vista `order_totals`
  agrupada por `date_trunc('day', created_at)` entre `from` y `to`.
  `GET /api/reports/sales?from&to` → `requireSession(["admin","empleado"])`,
  valida `from`/`to` con Zod (`z.coerce.date()`), si faltan usa los últimos 7
  días por defecto.
  `/admin/reports` — selector de rango de fechas + tabla con las filas de
  `getSalesReport`.

- [ ] **Step 1:** Implementar `getSalesReport` en `reports.ts`.
- [ ] **Step 2:** Implementar la ruta `reports/sales/route.ts`.
- [ ] **Step 3:** Agregar a `scripts/smoke-test.mjs` un `step` que llame
  `GET /api/reports/sales` (sin params, debe usar el default de 7 días) y
  verifique `status === 200` y `Array.isArray(data)`.
- [ ] **Step 4:** Implementar `/admin/reports/page.tsx`.
- [ ] **Step 5 (verificación):** `node scripts/smoke-test.mjs` pasa.
  Manualmente: cambiar el rango de fechas y confirmar que la tabla refleja
  pedidos conocidos de la base de prueba.
- [ ] **Step 6: Commit**

```bash
git add src/lib/reports.ts src/app/api/reports/sales src/app/admin/reports scripts/smoke-test.mjs
git commit -m "feat: reporte de ventas diario sobre order_totals"
```

---

### Task 15: Configuración (placeholder)

**Files:**
- Create: `src/app/admin/settings/page.tsx`

**Interfaces:**
- Produces: página estática con `Card` explicando que la sección está en
  construcción (sin formulario, sin llamadas a API — no hay tabla de
  settings, ver limitación documentada en el diseño).

- [ ] **Step 1:** Implementar la página placeholder.
- [ ] **Step 2 (verificación manual):** `/admin/settings` carga sin errores
  para ambos roles.
- [ ] **Step 3: Commit**

```bash
git add src/app/admin/settings
git commit -m "feat: placeholder de Configuracion"
```

---

## Self-Review

1. **Cobertura del spec:** identidad visual → Task 1/5/6-10; sin
   alert/confirm/prompt → Tasks 3/6/9/10/11; nav Operaciones/Administración →
   Task 5; POS completo (secciones 5-7) → Tasks 7/9/12; Pedidos (sección 8) →
   Task 9; modales 1-12 (sección 9) → Tasks 3/7/9/10/11/12 (cubre los 12:
   presentación, cliente, confirmar pedido, pago, detalle=panel, entrega=
   ConfirmModal en Task 9, cancelar, anular pago, abrir/cerrar jornada,
   ingreso/egreso, ajuste de inventario); toasts (sección 9) → Task 2; Caja →
   Task 10; Inventario → Task 11; reglas técnicas (sección 12) → constraints
   globales + cada task respeta los endpoints/triggers existentes; Reportes →
   Task 14; Ventas → Task 13; Configuración → Task 15; landing fuera → Task 4.
2. **Verificación de pasos:** cada task tiene al menos un paso de
   verificación concreto (manual o smoke-test) antes del commit.
3. **Consistencia de tipos:** `PosCartItem`, `OrderDetailPanel`,
   `PaymentModal`, `SlideOver`, `ConfirmModal` se nombran igual en todas las
   tasks que los consumen (Tasks 7/9/10/11/12).
4. **Review Focus:** las 5 líneas de arriba están cada una asignada a una
   task (jornada cerrada → Task 9 Step 3; doble clic → Task 3 Step 4 y Task 9
   Step 3; pedido no editable → Task 9 Step 1; stock null → Task 11 Step 2 y
   Task 12 Step 1; rango de fechas → Task 13 Step 1/Task 14 Step 1).
5. **Proporción:** 15 tasks para un spec de 15 secciones; ningún paso incluye
   cuerpos de función completos salvo donde el spec fija el valor exacto
   (paleta, fórmula de diferencia).
