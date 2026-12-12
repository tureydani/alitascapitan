// Plain end-to-end smoke test against a running `npm run dev` server.
// No framework: run with `node scripts/smoke-test.mjs`.
import assert from "node:assert";

const BASE = "http://localhost:3000";
let cookie = "";

async function call(path, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

function step(name, fn) {
  return fn()
    .then(() => console.log(`OK  - ${name}`))
    .catch((err) => {
      console.error(`FAIL - ${name}`);
      console.error(err);
      process.exit(1);
    });
}

async function main() {
  const admin = { username: "admin", password: "test12345" };
  const empleado = { username: "empleado1", password: "test12345" };

  await step("login as admin", async () => {
    const { status } = await call("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(admin),
    });
    assert.strictEqual(status, 200);
  });

  let customerId, productId, presentationId, orderId, paymentId, sessionId;

  await step("create customer", async () => {
    const { status, data } = await call("/api/customers", {
      method: "POST",
      body: JSON.stringify({ name: `Smoke Test ${Date.now()}` }),
    });
    assert.strictEqual(status, 201);
    customerId = data.id;
  });

  await step("create product", async () => {
    const { status, data } = await call("/api/products", {
      method: "POST",
      body: JSON.stringify({ name: `Smoke Product ${Date.now()}`, unit: "unidad", stock: 20 }),
    });
    assert.strictEqual(status, 201);
    productId = data.id;
  });

  await step("create presentation", async () => {
    const { status, data } = await call("/api/product-presentations", {
      method: "POST",
      body: JSON.stringify({ productId, name: "Unica", price: 15 }),
    });
    assert.strictEqual(status, 201);
    presentationId = data.id;
  });

  await step("open cash session", async () => {
    const { status, data } = await call("/api/cash-sessions", {
      method: "POST",
      body: JSON.stringify({ openingAmount: 0 }),
    });
    assert.strictEqual(status, 201);
    sessionId = data.id;
  });

  await step("opening a second cash session while one is open is rejected", async () => {
    const { status } = await call("/api/cash-sessions", {
      method: "POST",
      body: JSON.stringify({ openingAmount: 0 }),
    });
    assert.strictEqual(status, 409);
  });

  let unavailablePresentationId;
  await step("producto no disponible is rejected on order-items", async () => {
    const { data: product } = await call("/api/products", {
      method: "POST",
      body: JSON.stringify({ name: `Smoke Unavailable ${Date.now()}`, unit: "unidad", available: false }),
    });
    const { data: presentation } = await call("/api/product-presentations", {
      method: "POST",
      body: JSON.stringify({ productId: product.id, name: "Unica", price: 5 }),
    });
    unavailablePresentationId = presentation.id;
    const { data: order } = await call("/api/orders", {
      method: "POST",
      body: JSON.stringify({ customerId, items: [{ presentationId, quantity: 1 }] }),
    });
    const { status } = await call("/api/order-items", {
      method: "POST",
      body: JSON.stringify({ orderId: order.id, presentationId: unavailablePresentationId, quantity: 1 }),
    });
    assert.strictEqual(status, 400);
  });

  await step("create order", async () => {
    const { status, data } = await call("/api/orders", {
      method: "POST",
      body: JSON.stringify({ customerId, items: [{ presentationId, quantity: 1 }] }),
    });
    assert.strictEqual(status, 201);
    orderId = data.id;
  });

  await step("add order item", async () => {
    const { status } = await call("/api/order-items", {
      method: "POST",
      body: JSON.stringify({ orderId, presentationId, quantity: 1 }),
    });
    assert.strictEqual(status, 201);
  });

  await step("deliver with pending balance is rejected", async () => {
    const { status } = await call(`/api/orders/${orderId}`, {
      method: "PUT",
      body: JSON.stringify({ status: "entregado" }),
    });
    assert.strictEqual(status, 400);
  });

  await step("overpayment above the pending balance is rejected", async () => {
    const { status } = await call("/api/payments", {
      method: "POST",
      body: JSON.stringify({ orderId, amount: 9999, requestKey: crypto.randomUUID() }),
    });
    assert.strictEqual(status, 400);
  });

  const sharedRequestKey = crypto.randomUUID();
  await step("register a partial payment", async () => {
    const { status, data } = await call("/api/payments", {
      method: "POST",
      body: JSON.stringify({ orderId, amount: 10, requestKey: sharedRequestKey }),
    });
    assert.strictEqual(status, 201);
    paymentId = data.id;
  });

  await step("reusing the same requestKey is rejected as a duplicate", async () => {
    const { status } = await call("/api/payments", {
      method: "POST",
      body: JSON.stringify({ orderId, amount: 5, requestKey: sharedRequestKey }),
    });
    assert.strictEqual(status, 409);
  });

  await step("register remaining balance", async () => {
    const { status, data } = await call("/api/payments", {
      method: "POST",
      body: JSON.stringify({ orderId, amount: 20, requestKey: crypto.randomUUID() }),
    });
    assert.strictEqual(status, 201);
  });

  await step("deliver after full payment succeeds", async () => {
    const { status, data } = await call(`/api/orders/${orderId}`, {
      method: "PUT",
      body: JSON.stringify({ status: "entregado" }),
    });
    assert.strictEqual(status, 200);
    assert.strictEqual(data.status, "entregado");
  });

  await step("voiding a payment on an already-delivered order is rejected", async () => {
    const { status } = await call(`/api/payments/${paymentId}`, {
      method: "PUT",
      body: JSON.stringify({ voidReason: "should not be allowed" }),
    });
    assert.strictEqual(status, 400);
  });

  await step("empleado cannot void payments (admin-only)", async () => {
    const adminCookie = cookie;
    cookie = "";
    await call("/api/auth/login", { method: "POST", body: JSON.stringify(empleado) });
    const { status } = await call(`/api/payments/${paymentId}`, {
      method: "PUT",
      body: JSON.stringify({ voidReason: "attempt as empleado" }),
    });
    assert.strictEqual(status, 403);
    cookie = adminCookie;
  });

  let secondOrderId, secondPaymentId;
  await step("create a second order", async () => {
    const { status, data } = await call("/api/orders", {
      method: "POST",
      body: JSON.stringify({ customerId, items: [{ presentationId, quantity: 1 }] }),
    });
    assert.strictEqual(status, 201);
    secondOrderId = data.id;
  });

  await step("register a payment on the second order", async () => {
    const { status, data } = await call("/api/payments", {
      method: "POST",
      body: JSON.stringify({ orderId: secondOrderId, amount: 15, requestKey: crypto.randomUUID() }),
    });
    assert.strictEqual(status, 201);
    secondPaymentId = data.id;
  });

  await step("cancelling an order with an active payment is rejected", async () => {
    const { status } = await call(`/api/orders/${secondOrderId}`, {
      method: "PUT",
      body: JSON.stringify({ status: "cancelado", cancelReason: "smoke test cancel" }),
    });
    assert.strictEqual(status, 400);
  });

  await step("void the second order's payment", async () => {
    const { status } = await call(`/api/payments/${secondPaymentId}`, {
      method: "PUT",
      body: JSON.stringify({ voidReason: "clearing the way to cancel" }),
    });
    assert.strictEqual(status, 200);
  });

  await step("cancel the second order with a reason", async () => {
    const { status, data } = await call(`/api/orders/${secondOrderId}`, {
      method: "PUT",
      body: JSON.stringify({ status: "cancelado", cancelReason: "smoke test cancel" }),
    });
    assert.strictEqual(status, 200);
    assert.strictEqual(data.status, "cancelado");
  });

  await step("empleado cannot close the cash session (admin-only)", async () => {
    const adminCookie = cookie;
    cookie = "";
    await call("/api/auth/login", { method: "POST", body: JSON.stringify(empleado) });
    const { status } = await call(`/api/cash-sessions/${sessionId}`, {
      method: "PUT",
      body: JSON.stringify({ countedAmount: 0 }),
    });
    assert.strictEqual(status, 403);
    cookie = adminCookie;
  });

  await step("close the cash session", async () => {
    const { status } = await call(`/api/cash-sessions/${sessionId}`, {
      method: "PUT",
      body: JSON.stringify({ countedAmount: 0 }),
    });
    assert.strictEqual(status, 200);
  });

  await step("filter payments by date range (Ventas)", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const { status, data } = await call(`/api/payments?from=${today}&to=${today}`);
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(data.items));
  });

  await step("sales report defaults to the last 7 days (Reportes)", async () => {
    const { status, data } = await call("/api/reports/sales");
    assert.strictEqual(status, 200);
    assert.ok(Array.isArray(data));
  });

  console.log("\nAll smoke test steps passed.");
}

main();
