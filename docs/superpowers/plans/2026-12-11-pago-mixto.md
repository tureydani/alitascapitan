# Pago Mixto (Efectivo + QR) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a cashier split one order's charge between two payment methods (Efectivo + QR) from a single "Pago mixto" control inside the existing `PaymentModal`, instead of having to reopen the modal twice.

**Architecture:** No backend or schema change: `payments` already stores one row per method/amount and the `payment_before` trigger validates each insert against the order's remaining balance (`database_schema.sql:245-278`). `PaymentModal.tsx` gains a toggle that swaps the single method+amount form for two amount fields (Efectivo, QR); on submit it fires two sequential `POST /api/payments` calls (skipping any field left at 0), each with its own `requestKey`.

**Tech Stack:** Next.js (App Router) client component, TypeScript, existing `apiFetch` helper, no new dependencies.

**Spec:** This plan document (no separate design doc file — the full brainstorming conversation and approved short design are the spec; see summary above).

## Global Constraints

- No API routes, Prisma schema, or SQL changes — `Payment` model and `payment_before` trigger already support multiple payments per order.
- Reuse existing `/api/payments` POST endpoint as-is; call it once per non-zero method amount.
- Each payment amount must stay `> 0` and the total (efectivo + qr) must not exceed `pending` (same rule the single-payment form already enforces; the DB trigger is the final authority).
- No new npm packages. No test framework exists in this repo (`package.json` has no `test` script) — verification is manual via `npm run dev` in the browser, not automated tests.
- Keep Spanish UI copy consistent with the rest of `PaymentModal.tsx` (e.g. "Efectivo", "QR", "Cobrar").

## Review Focus

- Mixed total exceeds `pending` (e.g. efectivo 50 + qr 60 on a 100 pending order) — form must block submit with the existing "El importe supera el saldo pendiente" style message, not rely solely on the DB trigger.
- One field left at 0 while the other covers the full amount — must behave like a normal single-method payment (only one POST fires), not send a zero-amount payment that the `amount > 0` constraint would reject.
- Both fields at 0 — submit must be blocked client-side with a clear message, not attempt any POST.
- Second POST fails after the first succeeded (e.g. cash session closed mid-submit) — the modal must not claim full success; it should surface the error and let `onPaid()` still refresh the order so the partial payment already recorded is visible.
- Switching the "Pago mixto" toggle off and back on, or reopening the modal, must reset split amounts to a fresh default (summing to the current `pending`), not leak stale values from a previous order.

---

### Task 1: Add mixed-payment mode to `PaymentModal`

**Files:**
- Modify: `src/components/admin/PaymentModal.tsx`

**Interfaces:**
- Consumes: existing `apiFetch<T>(url, init)` from `@/lib/apiClient`; `PaymentMethod` and `CashSession` types from `@/types/admin`; `Modal`, `Button` from `@/components/ui`; `useToast()` from `@/components/ui/Toast`. Existing props unchanged: `{ isOpen, orderId, pending, onClose, onPaid }`.
- Produces: no new exports — this is a self-contained UI change inside the existing component. Behavior relied on by `OrderDetailPanel.tsx`: `onPaid()` is still called exactly once after all payment(s) in a submit succeed, and `onClose()` still closes the modal.

- [ ] **Step 1: Add mixed-mode state and toggle control**

  In `PaymentModal.tsx`, add state: `const [isMixed, setIsMixed] = useState(false);`, `const [cashAmount, setCashAmount] = useState("");`, `const [qrAmount, setQrAmount] = useState("");`.

  In the `useEffect` that resets fields when `isOpen`/`pending` changes, also reset: `setIsMixed(false)`, `setCashAmount(String(pending))`, `setQrAmount("0")`.

  Add a toggle above the method `<select>`, e.g. a checkbox or small button labeled "Pago mixto (Efectivo + QR)" bound to `isMixed`/`setIsMixed`.

- [ ] **Step 2: Render split-amount fields when mixed mode is on**

  When `isMixed` is `true`, hide the existing method `<select>` and single `amount` input; show two labeled number inputs instead: "Efectivo" bound to `cashAmount`, "QR" bound to `qrAmount` (same `type="number" step="0.01" min="0"` styling as the current amount input). Keep the `reference` input visible in both modes (it will apply to whichever payment(s) are created — pass it as `reference` on each POST, same as today).

  When `isMixed` is `false`, keep rendering exactly what exists today (method select + single amount input), unchanged.

- [ ] **Step 3: Validate and submit mixed payments in `handleSubmit`**

  Branch at the top of `handleSubmit`: if `isMixed`, compute `cash = Number(cashAmount) || 0` and `qr = Number(qrAmount) || 0`.
  - If `cash <= 0 && qr <= 0`: `toast.error("Ingrese al menos un monto mayor a 0")` and return.
  - If `cash + qr > pending`: `toast.error("El importe supera el saldo pendiente")` and return.
  - Otherwise, set `saving(true)`, then for each of `[{ method: "efectivo", amount: cash }, { method: "qr", amount: qr }]` with `amount > 0`, call `apiFetch("/api/payments", { method: "POST", body: JSON.stringify({ orderId, method, amount, reference: reference || null, requestKey: crypto.randomUUID() }) })` sequentially (`await` each in order, generating a fresh `requestKey` per call since two payments can't share the unique `request_key`).
  - On success of both: same as today — `toast.success(...)`, `onPaid()`, `onClose()`.
  - On error from either call: `toast.error(...)` with the thrown message, still call `onPaid()` so any already-created payment shows up in the order's payment list, but do not call `onClose()` (so the user sees the updated pending balance and can retry the remainder). Always `setSaving(false)` in `finally`.

  Leave the existing non-mixed branch (`else { ... }`) exactly as it is today.

- [ ] **Step 4: Manual verification in the browser**

  Run `npm run dev`, open an order with a pending balance in the admin UI, click "Cobrar", toggle "Pago mixto", and verify:
  - Default split pre-fills to the full `pending` amount in Efectivo with QR at 0, both editable.
  - Setting efectivo + qr to sum exactly to `pending` and submitting creates two `Payment` rows (visible in the order's "Pagos" table with their respective methods) and the modal closes.
  - Setting a combination that exceeds `pending` shows the error toast and does not submit.
  - Setting QR to 0 and Efectivo to the full pending amount results in only one payment row (method `efectivo`), not a stray zero-amount QR row.
  - Reopening the modal on a different order resets the mixed toggle off and amounts to that order's pending value.

- [ ] **Step 5: Commit**

```bash
git add src/components/admin/PaymentModal.tsx
git commit -m "feat: permitir pagos mixtos (efectivo + QR) en el modal de cobro"
```
