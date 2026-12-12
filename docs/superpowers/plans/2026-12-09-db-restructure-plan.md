# Rediseño de backend para el nuevo esquema — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adapt the Next.js/Prisma app to the new PostgreSQL schema (`database_schema.sql`), building CRUD routes + minimal admin UI for every new table, and remove what no longer exists (`invoices`), while keeping the existing route/validation/error-handling conventions.

**Architecture:** Same pattern as today — Next.js route handlers in `src/app/api/<entity>/route.ts` + `[id]/route.ts`, Prisma Client, Zod validation in `src/lib/validation.ts`, shared error/serialize helpers in `src/lib/api.ts`. Business rules that the new Postgres triggers already enforce are *not* reimplemented in TS; the app only translates the trigger's `RAISE EXCEPTION` into a clean 400 response. The one new business rule the triggers don't cover (block delivering an unpaid order) is added in the Orders route.

**Tech Stack:** Next.js 16 (App Router), Prisma 6, PostgreSQL, Zod, TypeScript. No test framework is added — this project has none today.

**Spec:** `docs/superpowers/specs/2026-12-09-db-restructure-design.md`

## Global Constraints

- Follow existing conventions exactly: `requireSession()` for auth, `errorToResponse()` / `serialize()` from `src/lib/api.ts`, Zod schemas in `src/lib/validation.ts`, pagination shape `{ items, total, page, pageSize }` for list endpoints that had it before.
- No new test framework. Verification = `npx tsc --noEmit` after every task that touches TS, plus the smoke-test script in the final task.
- Do not modify `database_schema.sql` or `prisma/migrations/`. The schema is already applied; only `prisma/schema.prisma` (Prisma's model layer) gets edited, and only for cosmetic renames (Task 1).
- User-facing messages: short, Spanish, matching the existing tone (e.g. `"Producto no encontrado"`).
- Admin-only backend gate (`requireSession(["admin"])`) on: closing a cash session, voiding a payment, creating an `ajuste` stock movement. The UI additionally hides the triggering buttons for `empleado` — cosmetic only, the route is the real gate.
- Orders: `PUT` to `status: "entregado"` must be rejected with 400 if the order's pending balance (from the `order_totals` view) is greater than 0. This is the one business rule added in TS that the triggers don't already cover.
- Payments: the client generates `requestKey` (`crypto.randomUUID()`) once per payment attempt and resends the same value on retry; a repeat is caught by the `payments.request_key` unique constraint (Prisma code `P2002`) and must be translated to a "ya se registró este cobro" message, not a generic 409.
- `products` no longer has `image_url`. Stop calling `src/lib/upload.ts` from the products routes; leave the file itself alone (unused, not deleted).
- `invoices` no longer exists as a table. Delete `src/app/api/invoices/`, `src/app/admin/invoices/page.tsx`, and the `Invoice` type. Its reporting role is replaced by `payments` + the `order_totals` view.

## Review Focus

- Canceling an order that still has a non-voided payment must surface the trigger's own message ("Anule los pagos antes de cancelar el pedido") as a clean 400, not a 500 — covered in Task 8's verification.
- Adding an order item for a presentation whose product has `available = false` must surface "Producto no disponible" cleanly — covered in Task 9's verification.
- Registering a payment above the order's pending balance must be rejected with the trigger's own "El pago supera el saldo pendiente" message — covered in Task 12's verification.
- Opening a second cash session while one is already open must fail on the `one_open_session` unique index with a friendly message, not a raw constraint dump — covered in Task 11's verification.
- An `empleado` hitting an admin-only route directly (bypassing the hidden UI button) must still get rejected by the backend — covered in Tasks 11 and 12's verification (void payment / close session) by calling the route as an `empleado` session.

---

## Task 1: Clean up `prisma/schema.prisma` and regenerate the client

**Files:**
- Modify: `prisma/schema.prisma`

**Interfaces (produced, used by every later task):**
- `User { id, username, passwordHash, role, cashMovements: CashMovement[], openedCashSessions: CashSession[] @relation("CashSessionOpenedBy"), closedCashSessions: CashSession[] @relation("CashSessionClosedBy"), inventoryMovements: InventoryMovement[], handledOrders: Order[] @relation("OrderHandledBy"), cancelledOrders: Order[] @relation("OrderCancelledBy"), createdPayments: Payment[] @relation("PaymentCreatedBy"), voidedPayments: Payment[] @relation("PaymentVoidedBy") }`
- `Product { id, name, unit, stock: Decimal?, available, presentations: ProductPresentation[], inventoryMovements: InventoryMovement[] }` (`@@map("products")`)
- `ProductPresentation { id, productId, name, price, units, product: Product, orderItems: OrderItem[] }` (`@@map("product_presentations")`)
- `Customer { id, name, nitCi, orders: Order[] }` (`@@map("customers")`)
- `Order { id, customerId, userId, status, createdAt, cancelledAt, cancelledBy, cancelReason, customer: Customer?, handledBy: User @relation("OrderHandledBy"), cancelledByUser: User? @relation("OrderCancelledBy"), orderItems: OrderItem[], inventoryMovements: InventoryMovement[], payments: Payment[] }` (`@@map("orders")`)
- `OrderItem { id, orderId, presentationId, quantity, note, unitPrice, units, order: Order, presentation: ProductPresentation }` (`@@map("order_items")`)
- `InventoryMovement { id, productId, type, quantity, orderId, userId, reason, createdAt, product: Product, order: Order?, user: User }` (`@@map("inventory_movements")`)
- `CashSession { id, openedBy, openedAt, openingAmount, closedBy, closedAt, countedAmount, openedByUser: User @relation("CashSessionOpenedBy"), closedByUser: User? @relation("CashSessionClosedBy"), cashMovements: CashMovement[], payments: Payment[] }` (`@@map("cash_sessions")`)
- `Payment { id, orderId, cashSessionId, userId, method, amount, reference, requestKey, paidAt, voidedAt, voidedBy, voidReason, order: Order, cashSession: CashSession, createdByUser: User @relation("PaymentCreatedBy"), voidedByUser: User? @relation("PaymentVoidedBy") }` (`@@map("payments")`)
- `CashMovement { id, cashSessionId, userId, type, amount, reason, createdAt, cashSession: CashSession, user: User }` (`@@map("cash_movements")`)
- Enums unchanged: `UserRole`, `OrderStatus`, `PaymentMethod`, `CashMove`, `StockMove`.
- All snake_case DB columns get `@map("...")`; all snake_case DB tables that got a PascalCase model get `@@map("...")`.

- [ ] **Step 1: Rewrite `prisma/schema.prisma`** with the models/fields/relations listed above, using `@map`/`@relation(name)` so every model field is camelCase and every relation name is unambiguous (no more `xTousers` names).
- [ ] **Step 2: Validate against the live DB**

Run: `npx prisma validate && npx prisma db pull --print`
Expected: no errors; the printed introspection matches the table/column names already in `database_schema.sql` (confirms the `@map`s point at real columns).

- [ ] **Step 3: Regenerate the client**

Run: `npx prisma generate`
Expected: `Generated Prisma Client ... to .\src\generated\prisma`

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma
git commit -m "chore: clean up introspected Prisma schema field and relation names"
```

---

## Task 2: Trigger-error translation helper

**Files:**
- Modify: `src/lib/api.ts`

**Interfaces:**
- Consumes: `Prisma.PrismaClientUnknownRequestError` from `@/generated/prisma/client` (Task 1's client).
- Produces: `errorToResponse(err: unknown): NextResponse` gains a new branch (used unchanged by every route task below — no signature change).

- [ ] **Step 1: Write a throwaway probe script** `scripts/_probe-trigger-error.mjs` that opens a Prisma client, does something a trigger rejects (e.g. `prisma.order.update({ where: { id: 1 }, data: { status: "cancelado" } })` on an order with no `cancelReason`, after seeding one order+user via raw SQL), and `console.log(JSON.stringify(err, Object.getOwnPropertyNames(err)))` on failure.
- [ ] **Step 2: Run it against the dev database** to see the exact shape of a trigger-raised error.

Run: `node scripts/_probe-trigger-error.mjs`
Expected: output showing whether it's a `PrismaClientUnknownRequestError` or `PrismaClientKnownRequestError`, and whether `err.message` contains the trigger's own text (look for the Spanish message from `database_schema.sql`, e.g. "ya no se puede modificar" or similar).

- [ ] **Step 3: Implement the branch in `errorToResponse`**, based on what Step 2 showed: detect the trigger-raised error type, extract the human message with a regex over `err.message` (anchor on the known Spanish trigger strings or a generic `/ERROR:\s*(.+)/` pattern — pick whichever Step 2's real output supports), and return `NextResponse.json({ error: <extracted message> }, { status: 400 })`. Fall through to the existing generic 500 only if extraction fails.
- [ ] **Step 4: Re-run the probe** and confirm the extracted message matches the trigger's Spanish text, then delete `scripts/_probe-trigger-error.mjs`.

Run: `node scripts/_probe-trigger-error.mjs`
Expected: printed message is the clean trigger text, not a stack dump.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api.ts
git commit -m "feat: translate Postgres trigger exceptions into clean error responses"
```

---

## Task 3: Rewrite `src/lib/validation.ts`

**Files:**
- Modify: `src/lib/validation.ts`

**Interfaces (produced, used by Tasks 5–13):**
- `productUnitEnum`, `createProductSchema { name, unit?, stock? (nullable), available? }`, `updateProductSchema` (same shape)
- `createPresentationSchema { productId, name, price, units? }`, `updatePresentationSchema { name, price, units }`
- `createCustomerSchema { name, nitCi? }`, `updateCustomerSchema` (same shape)
- `createOrderSchema { customerId? }` (no `status` — always starts `en_preparacion`), `updateOrderSchema { status: "entregado" | "cancelado", cancelReason? }` with a `.refine()` requiring `cancelReason` when `status === "cancelado"`
- `createOrderItemSchema { orderId, presentationId, quantity, note? }`, `bulkOrderItemsSchema { items: createOrderItemSchema[] }`, `updateOrderItemSchema { quantity?, note? }`
- `stockMoveClientEnum` (`"entrada" | "ajuste"` only), `createInventoryMovementSchema { productId, type, quantity, reason }` with a `.refine()` requiring positive `quantity` when `type === "entrada"`
- `cashSessionOpenSchema { openingAmount? }`, `cashSessionCloseSchema { countedAmount }`
- `createPaymentSchema { orderId, method?, amount, reference?, requestKey? }` (`requestKey` validated with `.uuid()`), `voidPaymentSchema { voidReason }`
- `cashMoveTypeEnum`, `createCashMovementSchema { type, amount, reason }`
- Remove: `createInvoiceSchema` and anything invoice-only.
- Keep unchanged: `loginSchema`, `userRoleEnum`, `createUserSchema`, `updateUserSchema`, `paymentMethodEnum`.

- [ ] **Step 1: Write the schemas** listed above, following the existing style (`z.coerce.number()` for numeric form/JSON fields, `.trim()` on free text, Spanish `.min()`/`.positive()` messages matching the existing ones).
- [ ] **Step 2: Compile check**

Run: `npx tsc --noEmit`
Expected: fails only on files not yet updated (products/orders/etc. routes) — confirms `validation.ts` itself has no type errors. Note which downstream files now show errors; that's the worklist for Tasks 5–13.

- [ ] **Step 3: Commit**

```bash
git add src/lib/validation.ts
git commit -m "feat: replace validation schemas for the new business schema"
```

---

## Task 4: View-reading helpers

**Files:**
- Create: `src/lib/orderTotals.ts`
- Create: `src/lib/cashSummary.ts`

**Interfaces (produced, used by Tasks 8, 11, 12):**
- `getOrderPending(orderId: number): Promise<number>` in `orderTotals.ts` — raw query against the `order_totals` view, returns `0` if the order has no items yet.
- `getCashSummary(sessionId: number): Promise<{ sessionId: number; openedAt: Date; closedAt: Date | null; openingAmount: number; cashSales: number; qrSales: number; cardSales: number; income: number; expense: number; expectedCash: number; countedAmount: number | null; difference: number | null }>` in `cashSummary.ts` — raw query against the `cash_summary` view.

- [ ] **Step 1: Implement `getOrderPending`** with `prisma.$queryRaw` selecting `pending` from `order_totals where order_id = ${orderId}`, converting the `Decimal`/numeric result to `number`.
- [ ] **Step 2: Implement `getCashSummary`** the same way against `cash_summary where session_id = ${sessionId}`, mapping every column to the camelCase shape above.
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no new errors from these two files.

- [ ] **Step 4: Commit**

```bash
git add src/lib/orderTotals.ts src/lib/cashSummary.ts
git commit -m "feat: add read helpers for the order_totals and cash_summary views"
```

---

## Task 5: Products API + type

**Files:**
- Modify: `src/app/api/products/route.ts`
- Modify: `src/app/api/products/[id]/route.ts`
- Modify: `src/types/product.ts`

**Interfaces:**
- Consumes: `createProductSchema`/`updateProductSchema` (Task 3), `errorToResponse`/`serialize` (existing).
- Produces: `Product { id, name, unit, stock: number | null, available, presentations?: ProductPresentation[] }` in `types/product.ts`, used by Task 6, Task 14/17 UI.

- [ ] **Step 1: Rewrite both route files** to use `req.json()` (no more `FormData`/image handling — drop the `saveProductImage`/`UploadError` import), `prisma.product.findMany/create/update/delete` with the new fields, keeping the existing pagination shape `{ items, total, page, pageSize }` and `status`-less filtering (there's no `status` column anymore — drop that query param, keep an `available` boolean filter instead).
- [ ] **Step 2: Rewrite `src/types/product.ts`** with `ProductUnit = "unidad" | "kg" | "litro"`, `Product`, and `ProductPresentation { id, productId, name, price, units }` (the full presentation CRUD type is finalized in Task 6, but the shape is pinned here since `Product` embeds it).
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/products/**` or `src/types/product.ts`.

- [ ] **Step 4: Manual smoke check against the dev server**

Run: `npm run dev` (separate terminal), then:
```bash
curl -s -X POST http://localhost:3000/api/products -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"name":"Papas fritas","unit":"unidad","stock":50,"available":true}'
```
Expected: `201` with the created product, no `price`/`type`/`imageUrl` fields.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/products src/types/product.ts
git commit -m "feat: adapt products API to the new schema (drop price/type/image)"
```

---

## Task 6: Product presentations API

**Files:**
- Create: `src/app/api/product-presentations/route.ts`
- Create: `src/app/api/product-presentations/[id]/route.ts`

**Interfaces:**
- Consumes: `createPresentationSchema`/`updatePresentationSchema` (Task 3), `ProductPresentation` type (Task 5).
- Produces: nothing new consumed elsewhere except the route paths themselves (used by Task 17 UI): `GET /api/product-presentations?productId=`, `POST /api/product-presentations`, `GET|PUT|DELETE /api/product-presentations/:id`.

- [ ] **Step 1: `route.ts`** — `GET` lists presentations (filtered by `productId` query param if present, like `order-items` filters by `orderId` today), ordered by `id asc`; `POST` creates one via `requireSession(["admin","empleado"])` + `createPresentationSchema`.
- [ ] **Step 2: `[id]/route.ts`** — `GET` single; `PUT` updates `name`/`price`/`units` via `updatePresentationSchema`; `DELETE` removes it. All under `requireSession(["admin","empleado"])`.
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/product-presentations/**`.

- [ ] **Step 4: Manual smoke check**

```bash
curl -s -X POST http://localhost:3000/api/product-presentations -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"productId":1,"name":"Porción","price":25.5,"units":1}'
```
Expected: `201` with the created presentation.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/product-presentations
git commit -m "feat: add product-presentations CRUD API"
```

---

## Task 7: Customers API + type

**Files:**
- Create: `src/app/api/customers/route.ts`
- Create: `src/app/api/customers/[id]/route.ts`
- Create: `src/types/customer.ts`

**Interfaces:**
- Consumes: `createCustomerSchema`/`updateCustomerSchema` (Task 3).
- Produces: `Customer { id, name, nitCi: string | null }` in `src/types/customer.ts`, used by Task 8 (Order type), Task 16/18 UI.

- [ ] **Step 1: `types/customer.ts`** with the `Customer` type above.
- [ ] **Step 2: `route.ts`** — `GET` lists all customers ordered by `name asc`; `POST` creates one, `requireSession(["admin","empleado"])`.
- [ ] **Step 3: `[id]/route.ts`** — `GET`/`PUT`/`DELETE`, same auth.
- [ ] **Step 4: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/customers/**` or `src/types/customer.ts`.

- [ ] **Step 5: Manual smoke check**

```bash
curl -s -X POST http://localhost:3000/api/customers -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"name":"Juan Pérez","nitCi":"1234567"}'
```
Expected: `201` with the created customer.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/customers src/types/customer.ts
git commit -m "feat: add customers CRUD API"
```

---

## Task 8: Orders API

**Files:**
- Modify: `src/app/api/orders/route.ts`
- Modify: `src/app/api/orders/[id]/route.ts`

**Interfaces:**
- Consumes: `createOrderSchema`/`updateOrderSchema` (Task 3), `getOrderPending` (Task 4), `Customer` type (Task 7).
- Produces: nothing new consumed elsewhere (the `Order` TS type is finalized in Task 14), but the response shape — `{ id, customerId, userId, status, createdAt, cancelledAt, cancelledBy, cancelReason, customer, orderItems, payments }` — is what Task 14's `Order` type and Task 18's UI must match.

- [ ] **Step 1: Rewrite `route.ts`** — `GET` keeps pagination, `include: { customer: true, orderItems: { include: { presentation: { include: { product: true } } } }, payments: true }`; `POST` takes `createOrderSchema` and creates with `userId: session.userId` (status omitted — DB default `en_preparacion` applies).
- [ ] **Step 2: Rewrite `[id]/route.ts` `GET`** — same `include` as above.
- [ ] **Step 3: Rewrite `[id]/route.ts` `PUT`** — parse `updateOrderSchema`; if `status === "entregado"`, call `getOrderPending(id)` first and return `400 { error: "No se puede entregar un pedido con saldo pendiente" }` if `pending > 0`; if `status === "cancelado"`, pass `cancelledBy: session.userId` along with the parsed `cancelReason`; otherwise just update `status`. Let the trigger reject invalid transitions (e.g. an order no longer `en_preparacion`) and rely on Task 2's translator for that message.
- [ ] **Step 4: Leave `DELETE` out** — `orders` has a `keep_orders` trigger forbidding deletes; remove the `DELETE` handler entirely (don't let it hit the DB only to get a translated error).
- [ ] **Step 5: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/orders/**`.

- [ ] **Step 6: Manual smoke check — the two Review Focus cases for this task**

```bash
# a) deliver with pending balance should fail
curl -s -X PUT http://localhost:3000/api/orders/<id> -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"status":"entregado"}'
# expect 400 "No se puede entregar un pedido con saldo pendiente" (on an order with unpaid items)

# b) cancel an order that has a non-voided payment should fail with the trigger's own message
curl -s -X PUT http://localhost:3000/api/orders/<id-with-payment> -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"status":"cancelado","cancelReason":"prueba"}'
# expect 400 with the trigger's "Anule los pagos antes de cancelar el pedido" text, not a 500
```

- [ ] **Step 7: Commit**

```bash
git add src/app/api/orders
git commit -m "feat: adapt orders API to customers, status transitions, and payment checks"
```

---

## Task 9: Order items API

**Files:**
- Modify: `src/app/api/order-items/route.ts`
- Modify: `src/app/api/order-items/[id]/route.ts`
- Modify: `src/app/api/order-items/bulk/route.ts`

**Interfaces:**
- Consumes: `createOrderItemSchema`/`bulkOrderItemsSchema`/`updateOrderItemSchema` (Task 3).
- Produces: nothing new consumed elsewhere; response shape `{ id, orderId, presentationId, quantity, note, unitPrice, units, presentation: { ...with product } }`.

- [ ] **Step 1: Rewrite `route.ts`** — delete `InsufficientStockError`, `createOrderItemTx`, `createOrderItemWithStockCheck`, `createOrderItemsWithStockCheck` entirely (the `item_before`/`item_after`/`apply_stock_move` triggers now do all of this). `GET` filters by `orderId` query param, `include: { presentation: { include: { product: true } } }`. `POST` is a plain `prisma.orderItem.create({ data: createOrderItemSchema.parse(body), include: {...} })` — no `unitPrice`/`units` in the payload, the trigger fills them in.
- [ ] **Step 2: Rewrite `bulk/route.ts`** — since there's no more app-level transaction helper to import, use `prisma.$transaction(items.map(item => prisma.orderItem.create({ data: item })))` (sequential creates still needed because the trigger's `sync_stock` reads the same order's rows; `$transaction` with an array is fine here since each create is independent SQL, unlike the old manual stock-decrement race).
- [ ] **Step 3: Rewrite `[id]/route.ts`** — `GET` unchanged in shape; `PUT` is a plain `prisma.orderItem.update({ where: { id }, data: updateOrderItemSchema.parse(body) })` (stock sync happens via the `item_stock` trigger); `DELETE` is a plain `prisma.orderItem.delete(...)` (stock reversion happens via the same trigger). Delete all the manual `$transaction`/stock-increment code.
- [ ] **Step 4: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/order-items/**`.

- [ ] **Step 5: Manual smoke check — the Review Focus case for this task**

```bash
# make a product unavailable, then try to add an item from one of its presentations
curl -s -X PUT http://localhost:3000/api/products/<id> -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"name":"X","unit":"unidad","available":false}'
curl -s -X POST http://localhost:3000/api/order-items -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"orderId":<id>,"presentationId":<id>,"quantity":1}'
# expect 400 "Producto no disponible", not a 500
```

- [ ] **Step 6: Commit**

```bash
git add src/app/api/order-items
git commit -m "feat: adapt order-items API to presentations, remove manual stock transactions"
```

---

## Task 10: Inventory movements API

**Files:**
- Create: `src/app/api/inventory-movements/route.ts`

**Interfaces:**
- Consumes: `createInventoryMovementSchema` (Task 3).
- Produces: `GET /api/inventory-movements?productId=`, `POST /api/inventory-movements`, used by Task 17 UI.

- [ ] **Step 1: `GET`** — lists movements filtered by `productId` query param if present, ordered by `createdAt desc`, `include: { user: { select: { id: true, username: true } } }`.
- [ ] **Step 2: `POST`** — `requireSession(["admin","empleado"])` for `type: "entrada"`; additionally `requireSession(["admin"])` (i.e. reject with a 403 before even calling Prisma) when `type === "ajuste"`, since the DB trigger would reject it anyway but a clean app-level 403 is better than relying on the trigger's `require_admin` message for this one. Parse with `createInventoryMovementSchema`, set `userId: session.userId`.
- [ ] **Step 3: No `[id]` route** — movements are immutable (`keep_stock` trigger forbids update/delete); don't build handlers for operations that can only fail.
- [ ] **Step 4: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/inventory-movements/**`.

- [ ] **Step 5: Manual smoke check**

```bash
curl -s -X POST http://localhost:3000/api/inventory-movements -H "Content-Type: application/json" -H "Cookie: <empleado session cookie>" -d '{"productId":1,"type":"ajuste","quantity":-5,"reason":"merma"}'
# expect 403 (empleado blocked at the app level, before hitting the trigger)
```

- [ ] **Step 6: Commit**

```bash
git add src/app/api/inventory-movements
git commit -m "feat: add inventory-movements API (entrada/ajuste only)"
```

---

## Task 11: Cash sessions API

**Files:**
- Create: `src/app/api/cash-sessions/route.ts`
- Create: `src/app/api/cash-sessions/[id]/route.ts`
- Create: `src/app/api/cash-sessions/current/route.ts`

**Interfaces:**
- Consumes: `cashSessionOpenSchema`/`cashSessionCloseSchema` (Task 3), `getCashSummary` (Task 4).
- Produces: `GET /api/cash-sessions`, `POST /api/cash-sessions` (open), `GET /api/cash-sessions/:id` (includes its `getCashSummary` result), `PUT /api/cash-sessions/:id` (close), `GET /api/cash-sessions/current` → `{ session: CashSession | null }`. Used by Task 19 UI.

- [ ] **Step 1: `route.ts`** — `GET` lists sessions ordered by `openedAt desc`; `POST` requires `requireSession(["admin"])` (opening a session needs `require_admin` anyway), parses `cashSessionOpenSchema`, creates with `openedBy: session.userId`.
- [ ] **Step 2: `current/route.ts`** — `GET` (any authenticated role) returns `{ session: await prisma.cashSession.findFirst({ where: { closedAt: null } }) }`.
- [ ] **Step 3: `[id]/route.ts`** — `GET` returns the session merged with `await getCashSummary(id)`; `PUT` requires `requireSession(["admin"])`, parses `cashSessionCloseSchema`, updates with `closedBy: session.userId, countedAmount`. No `DELETE` (`keep_sessions` trigger forbids it).
- [ ] **Step 4: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/cash-sessions/**`.

- [ ] **Step 5: Manual smoke check — the Review Focus case for this task**

```bash
curl -s -X POST http://localhost:3000/api/cash-sessions -H "Content-Type: application/json" -H "Cookie: <admin session cookie>" -d '{"openingAmount":100}'
# then immediately try to open a second one
curl -s -X POST http://localhost:3000/api/cash-sessions -H "Content-Type: application/json" -H "Cookie: <admin session cookie>" -d '{"openingAmount":50}'
# expect the second call to return a clean 400/409 ("Ya hay una jornada de caja abierta" or similar), not a raw unique-constraint dump
```
If the message isn't clean, add a translation case to `errorToResponse` for the `one_open_session` unique index violation (Prisma code `P2002` with the matching index name) before moving on.

- [ ] **Step 6: Manual smoke check — role gate**

```bash
curl -s -X PUT http://localhost:3000/api/cash-sessions/<id> -H "Content-Type: application/json" -H "Cookie: <empleado session cookie>" -d '{"countedAmount":100}'
# expect 403, not success
```

- [ ] **Step 7: Commit**

```bash
git add src/app/api/cash-sessions
git commit -m "feat: add cash-sessions API (open/close/current)"
```

---

## Task 12: Payments API (and remove invoices)

**Files:**
- Create: `src/app/api/payments/route.ts`
- Create: `src/app/api/payments/[id]/route.ts`
- Delete: `src/app/api/invoices/route.ts`
- Delete: `src/app/api/invoices/[id]/route.ts`

**Interfaces:**
- Consumes: `createPaymentSchema`/`voidPaymentSchema` (Task 3), `getOrderPending` (Task 4), `GET /api/cash-sessions/current` logic (reuse the same `findFirst` query, don't call the route internally — just repeat the one-line query).
- Produces: `GET /api/payments?orderId=`, `POST /api/payments`, `GET|PUT /api/payments/:id`. Used by Task 18 UI.

- [ ] **Step 1: Delete the `invoices` route files** and confirm nothing else imports from them (`src/types/admin.ts`'s `Invoice` type is handled in Task 14).
- [ ] **Step 2: `route.ts`** — `GET` filters by `orderId` query param; `POST` requires `requireSession(["admin","empleado"])`, parses `createPaymentSchema`, looks up the current open `cashSession` (404 "No hay una jornada de caja abierta" if none — a clean app-level check rather than relying on the trigger for this specific message, since `open_session()` raising inside the trigger is harder to word nicely), sets `userId: session.userId`, lets the DB assign `cashSessionId` (the `payment_before` trigger overwrites it anyway, per `database_schema.sql`, so pass it as `0` or omit if the column allows a default — match whatever `cashSessionId` needs per Task 1's schema).
- [ ] **Step 3: `[id]/route.ts`** — `GET` single; `PUT` requires `requireSession(["admin"])` (voiding is admin-only per `require_admin` in `payment_before`), parses `voidPaymentSchema`, updates with `voidedBy: session.userId, voidReason`. No `DELETE` (`keep_payments` forbids it).
- [ ] **Step 4: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/payments/**`; confirm `src/app/api/invoices/` no longer exists and nothing references it (grep for `invoice` case-insensitively under `src/`).

- [ ] **Step 5: Manual smoke check — the Review Focus case for this task**

```bash
curl -s -X POST http://localhost:3000/api/payments -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"orderId":<id>,"amount":999999,"requestKey":"<uuid>"}'
# expect 400 with the trigger's "El pago supera el saldo pendiente" message
```

- [ ] **Step 6: Manual smoke check — request_key dedupe**

```bash
curl -s -X POST http://localhost:3000/api/payments -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"orderId":<id>,"amount":10,"requestKey":"11111111-1111-1111-1111-111111111111"}'
curl -s -X POST http://localhost:3000/api/payments -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"orderId":<id>,"amount":10,"requestKey":"11111111-1111-1111-1111-111111111111"}'
# first: 201. second: expect a clean "Este cobro ya se registró" message, not a raw P2002 dump
```
If the message isn't clean, extend `errorToResponse`'s existing `P2002` branch in Task 2 to special-case the `payments_request_key_key` constraint.

- [ ] **Step 7: Manual smoke check — role gate**

```bash
curl -s -X PUT http://localhost:3000/api/payments/<id> -H "Content-Type: application/json" -H "Cookie: <empleado session cookie>" -d '{"voidReason":"prueba"}'
# expect 403
```

- [ ] **Step 8: Commit**

```bash
git add -A src/app/api/payments
git rm -r src/app/api/invoices
git commit -m "feat: add payments API with idempotent request_key, remove invoices"
```

---

## Task 13: Cash movements API

**Files:**
- Create: `src/app/api/cash-movements/route.ts`

**Interfaces:**
- Consumes: `createCashMovementSchema` (Task 3).
- Produces: `GET /api/cash-movements?cashSessionId=`, `POST /api/cash-movements`. Used by Task 19 UI.

- [ ] **Step 1: `GET`** — lists movements filtered by `cashSessionId` query param if present, ordered by `createdAt desc`.
- [ ] **Step 2: `POST`** — `requireSession(["admin","empleado"])`, parses `createCashMovementSchema`, sets `userId: session.userId` (the `cash_move_before` trigger fills in `cashSessionId` from the currently open session, or raises if none is open — let Task 2's translator handle that message). No `[id]` route (`keep_cash` forbids update/delete).
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in `src/app/api/cash-movements/**`.

- [ ] **Step 4: Manual smoke check**

```bash
curl -s -X POST http://localhost:3000/api/cash-movements -H "Content-Type: application/json" -H "Cookie: <session cookie>" -d '{"type":"egreso","amount":20,"reason":"compra de bolsas"}'
# expect 201 if a session is open, or a clean "No hay una jornada de caja abierta" if not
```

- [ ] **Step 5: Commit**

```bash
git add src/app/api/cash-movements
git commit -m "feat: add cash-movements API"
```

---

## Task 14: Rewrite `src/types/admin.ts`

**Files:**
- Modify: `src/types/admin.ts`

**Interfaces (produced, used by Tasks 16, 18, 19):**
- `OrderStatus = "en_preparacion" | "entregado" | "cancelado"`
- `StockMoveType = "entrada" | "ajuste" | "venta" | "reversion"`
- `CashMoveType = "ingreso" | "egreso"`
- `OrderItem { id, orderId, presentationId, quantity, note: string | null, unitPrice: number, units: number, presentation: ProductPresentation & { product: Product } }`
- `Order { id, customerId: number | null, userId: number, status: OrderStatus, createdAt: string, cancelledAt: string | null, cancelledBy: number | null, cancelReason: string | null, customer: Customer | null, orderItems: OrderItem[], payments: Payment[] }`
- `Payment { id, orderId, cashSessionId, userId, method: PaymentMethod, amount: number, reference: string | null, requestKey: string | null, paidAt: string, voidedAt: string | null, voidedBy: number | null, voidReason: string | null }`
- `CashSession { id, openedBy, openedAt: string, openingAmount: number, closedBy: number | null, closedAt: string | null, countedAmount: number | null }`
- `CashSummary` (matches `getCashSummary`'s return shape from Task 4)
- `CashMovement { id, cashSessionId, userId, type: CashMoveType, amount: number, reason: string, createdAt: string }`
- `InventoryMovement { id, productId, type: StockMoveType, quantity: number, orderId: number | null, userId, reason: string | null, createdAt: string }`
- Keep: `UserRole`, `AdminUser`. Remove: `Invoice`.

- [ ] **Step 1: Rewrite the file** importing `Product`, `ProductPresentation` from `@/types/product` and `Customer` from `@/types/customer`, with the types above.
- [ ] **Step 2: Compile check**

Run: `npx tsc --noEmit`
Expected: only errors remaining should be in UI files not yet updated (Tasks 16, 17, 18, 19's worklist).

- [ ] **Step 3: Commit**

```bash
git add src/types/admin.ts
git commit -m "feat: rewrite admin types for the new schema, drop Invoice"
```

---

## Task 15: Admin nav cleanup

**Files:**
- Modify: `src/components/admin/AdminNav.tsx`
- Delete: `src/app/admin/invoices/page.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: nav links `/admin/customers` and `/admin/caja` (built in Tasks 16 and 19), link to `/admin/invoices` removed.

- [ ] **Step 1: Edit `AdminNav.tsx`** — remove the "Facturas" link, add "Clientes" (`/admin/customers`) and "Caja" (`/admin/caja`), following the existing link markup/active-state pattern in the file.
- [ ] **Step 2: Delete `src/app/admin/invoices/page.tsx`.**
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors from `AdminNav.tsx`; confirm no other file imports the deleted invoices page.

- [ ] **Step 4: Commit**

```bash
git add -A src/components/admin/AdminNav.tsx
git rm src/app/admin/invoices/page.tsx
git commit -m "feat: update admin nav for customers/caja, remove invoices link"
```

---

## Task 16: Admin customers page

**Files:**
- Create: `src/app/admin/customers/page.tsx`

**Interfaces:**
- Consumes: `Customer` (Task 7), `apiFetch` (`src/lib/apiClient.ts`, existing).
- Produces: nothing consumed elsewhere.

- [ ] **Step 1: Build the page** following the structure of `src/app/admin/users/page.tsx` (closest existing simple-CRUD admin page: list table + inline create form + edit/delete per row), calling `GET/POST /api/customers` and `PUT/DELETE /api/customers/:id`. Functional only, no visual polish per the design doc.
- [ ] **Step 2: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in this file.

- [ ] **Step 3: Manual check** — `npm run dev`, log in as admin, visit `/admin/customers`, create/edit/delete a customer, confirm the list updates.
- [ ] **Step 4: Commit**

```bash
git add src/app/admin/customers
git commit -m "feat: add admin customers page"
```

---

## Task 17: Admin products page updates

**Files:**
- Modify: `src/app/admin/products/page.tsx`

**Interfaces:**
- Consumes: `Product`, `ProductUnit`, `ProductPresentation` (Task 5), `apiFetch`, product-presentations routes (Task 6).

- [ ] **Step 1: Drop the price/type/status/image form fields and image upload UI**; switch the create/update calls from `FormData` to plain `fetch`/`apiFetch` JSON bodies (matching Task 5's route rewrite); keep `name`, `unit`, `stock`, `available`.
- [ ] **Step 2: Add inline presentation management** — when a product row is expanded/edited, list its presentations (`GET /api/product-presentations?productId=`) with add/edit/delete using `createPresentationSchema`'s fields (`name`, `price`, `units`).
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in this file.

- [ ] **Step 4: Manual check** — create a product, add two presentations to it, edit one, delete the other, confirm no stale FormData/image code paths remain.
- [ ] **Step 5: Commit**

```bash
git add src/app/admin/products
git commit -m "feat: update admin products page for presentations, drop image/price/type"
```

---

## Task 18: Admin orders pages

**Files:**
- Modify: `src/app/admin/orders/page.tsx`
- Modify: `src/app/admin/orders/[id]/page.tsx`

**Interfaces:**
- Consumes: `Order`, `OrderItem`, `Payment` (Task 14), `Customer` (Task 7), orders/order-items/payments routes (Tasks 8, 9, 12), `session.role` (available from whatever auth context the page already reads — follow the existing pattern in `AdminNav.tsx`/layout for reading the current user's role client-side).

- [ ] **Step 1: `page.tsx` (list)** — replace the free-text customer column with the linked `customer.name` (or "Cliente ocasional" if null); replace status badge values for the new 3-value enum.
- [ ] **Step 2: `[id]/page.tsx` (detail) — order info & items** — replace product/price columns with `presentation.product.name` / `presentation.name` / `unitPrice` / `units`; show `note` if present.
- [ ] **Step 3: `[id]/page.tsx` — payments section** — list the order's `payments`; a "Cobrar" form (method, amount, reference) that generates `crypto.randomUUID()` once when the form opens and resends the same value on retry (per Global Constraints); an "Anular" button per payment, visible only when `session.role === "admin"`, calling `PUT /api/payments/:id` with a reason prompt.
- [ ] **Step 4: `[id]/page.tsx` — status actions** — "Marcar entregado" button that calls `PUT /api/orders/:id` with `{ status: "entregado" }` and surfaces the API's pending-balance error if rejected; "Cancelar" button that prompts for a reason and sends `{ status: "cancelado", cancelReason }`.
- [ ] **Step 5: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in either file.

- [ ] **Step 6: Manual check** — create an order for a customer, add items, register a partial payment, try "Marcar entregado" (expect the pending-balance error), pay the rest, mark entregado (expect success), on a separate test order try "Cancelar" with a reason.
- [ ] **Step 7: Commit**

```bash
git add src/app/admin/orders
git commit -m "feat: update admin orders pages for customers, payments, and status rules"
```

---

## Task 19: Admin caja page

**Files:**
- Create: `src/app/admin/caja/page.tsx`

**Interfaces:**
- Consumes: `CashSession`, `CashSummary`, `CashMovement` (Task 14), `cash-sessions`/`cash-movements` routes (Tasks 11, 13), `session.role`.

- [ ] **Step 1: Build the page** — fetch `GET /api/cash-sessions/current`; if none open, show an "Abrir jornada" form (`openingAmount`) visible to `admin` only (backend already gates it, but hide for `empleado` per Global Constraints); if one is open, show its `GET /api/cash-sessions/:id` summary (cash/qr/card sales, income, expense, expected cash) and a "Cerrar jornada" form (`countedAmount`) visible to `admin` only.
- [ ] **Step 2: Add a cash-movements section** — list `GET /api/cash-movements?cashSessionId=<open session id>`, a form to add one (`type`, `amount`, `reason`) visible to any logged-in role.
- [ ] **Step 3: Compile check**

Run: `npx tsc --noEmit`
Expected: no errors in this file.

- [ ] **Step 4: Manual check** — as admin, open a session, add an ingreso and an egreso, confirm the summary numbers move, close the session with a counted amount, confirm the difference shown is correct; as empleado, confirm the open/close buttons are hidden but the movement form still works.
- [ ] **Step 5: Commit**

```bash
git add src/app/admin/caja
git commit -m "feat: add admin caja page (open/close session, movements, summary)"
```

---

## Task 20: Final verification

**Files:**
- Create: `scripts/smoke-test.mjs`

**Interfaces:**
- Consumes: the whole API surface built in Tasks 5–13, a running dev server, and the DB credentials in `.env`.

- [ ] **Step 1: Write `scripts/smoke-test.mjs`** — a plain Node script (no framework) that, against `http://localhost:3000`, logs in as the seeded admin, then runs the full flow end to end, asserting each response with `assert` from `node:assert` and printing a clear failure line (which step, what was expected) if anything doesn't match: create customer → create product → create presentation → open cash session → create order (with that customer) → add order item (that presentation) → try "entregado" with pending balance (expect 400) → register payment for the full amount → mark "entregado" (expect success) → void the payment (expect success, as admin) → create a second order and cancel it with a reason (expect success) → close the cash session.
- [ ] **Step 2: Run the full TypeScript check**

Run: `npx tsc --noEmit`
Expected: zero errors across the whole project.

- [ ] **Step 3: Run the smoke test**

Run: `npm run dev` (separate terminal), then `node scripts/smoke-test.mjs`
Expected: every step prints OK; script exits 0.

- [ ] **Step 4: Commit**

```bash
git add scripts/smoke-test.mjs
git commit -m "test: add end-to-end smoke test script for the new CRUD flows"
```
