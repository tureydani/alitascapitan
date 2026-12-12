# Imágenes de producto (Supabase Storage) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let each product in `/admin/pos` (venta rápida) have an optional photo, uploaded from `/admin/products`, stored in Supabase Storage, and shown everywhere it helps identify the product fast — with no change in behavior for products that have no photo.

**Architecture:** Add a nullable `image_url` column to `products`. A new server-only Supabase client uploads the file to a public Storage bucket (`product-images`, one object per product, path `{productId}.{ext}`, `upsert: true` so re-uploading replaces the old file). A new route `POST /api/products/[id]/image` does the upload and writes the resulting URL onto the product. The product create/update flow is untouched — the image is attached in a second call once the product's `id` is known. The frontend renders `<img>` when `imageUrl` is set, and falls back to the current icon when it's `null`.

**Tech Stack:** Next.js (App Router) API routes, Prisma, PostgreSQL, `@supabase/supabase-js` (new dependency), plain `<img>` (no `next/image`).

**Spec:** `docs/superpowers/specs/2026-12-12-product-images-design.md`

## Global Constraints

- Image types: PNG, JPEG, WEBP only.
- Max upload size: `MAX_UPLOAD_SIZE_BYTES` env var (already defined, 5 MB default) — reuse as-is, don't introduce a second limit.
- Bucket name: `product-images` (overridable via `SUPABASE_PRODUCT_IMAGES_BUCKET`, defaults to `product-images` if unset).
- Storage object path: `{productId}.{ext}` — deterministic, so re-upload overwrites via `upsert: true` and no cleanup/orphan logic is needed.
- `SUPABASE_SERVICE_ROLE_KEY` must never be referenced from client-side code (no `NEXT_PUBLIC_` prefix, never imported in a `"use client"` file).
- A failed image upload must never block creating/updating the product itself.
- A product with `imageUrl: null` must render and behave exactly as it does today (generic icon, no layout shift).
- Images render via plain `<img>`, not `next/image`.

## Review Focus

- **Upload with no file selected on create/edit:** `imageFile` stays `null`, the image step is skipped entirely, no empty multipart request is sent.
- **Oversized or wrong-type file:** `/api/products/[id]/image` rejects it with a 400 and the Spanish message from `UploadError`, and the product's existing `imageUrl` (if any) is left untouched in the DB.
- **Uploading to a product id that doesn't exist:** the route returns 404 before touching Supabase.
- **Re-uploading a second image for the same product:** the old object at `{productId}.{ext}` is replaced (same path, `upsert: true`), not left as an orphan, and `imageUrl` still resolves (same public URL pattern, same extension assumption only breaks if the new file has a different extension than the old one — acceptable, documented below under what's left open).
- **Unauthenticated request to the image route:** rejected the same way the existing `PUT /api/products/[id]` already rejects it (`requireSession(["admin","empleado"])`), before reading the form data.

---

### Task 1: Database — `image_url` column

**Files:**
- Create: `prisma/migrations/20261212200000_add_product_image_url/migration.sql`
- Modify: `prisma/schema.prisma` (`Product` model)
- Modify: `database_schema.sql` (`products` table)

**Interfaces:**
- Produces: `Product.imageUrl` (Prisma field, `String | null`, maps to DB column `image_url`), consumed by every later task that reads/writes a product through Prisma.

- [ ] **Step 1: Write the migration**

`prisma/migrations/20261212200000_add_product_image_url/migration.sql`:
```sql
-- AlterTable
ALTER TABLE "products" ADD COLUMN     "image_url" VARCHAR(500);
```

- [ ] **Step 2: Add the field to the Prisma schema**

In `prisma/schema.prisma`, inside `model Product`, add after `available`:
```prisma
imageUrl  String?  @map("image_url") @db.VarChar(500)
```

- [ ] **Step 3: Apply the migration and regenerate the client**

Run: `npx prisma migrate dev --name add_product_image_url`
Expected: `Already in sync, no schema change or pending migration was found` is NOT what you want — expect it to detect and apply `20261212200000_add_product_image_url` (or, if the timestamp folder you created doesn't match what Prisma's history expects, let `migrate dev` generate its own migration from the schema change and keep that one instead of the hand-written file). Confirm with: `npx prisma migrate status` → "Database schema is up to date".

- [ ] **Step 4: Mirror the column in the plain-SQL schema file**

In `database_schema.sql`, in `CREATE TABLE products (...)`, add a line after `available boolean NOT NULL DEFAULT true -- false = no se vende`:
```sql
    image_url varchar(500)                            -- NULL = sin foto, se usa el ícono genérico
```
(adjust the trailing comma on the previous line accordingly)

- [ ] **Step 5: Verify**

Run: `npx prisma db execute --schema prisma/schema.prisma --stdin <<< "SELECT image_url FROM products LIMIT 1;"`
Expected: runs without error (column exists, likely empty result set).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations database_schema.sql
git commit -m "feat: add image_url column to products"
```

---

### Task 2: Supabase client, storage upload helper, config

**Files:**
- Create: `src/lib/supabase.ts`
- Modify: `src/lib/upload.ts` (replace entire contents — the current local-disk implementation isn't wired into anything and isn't viable once deployed, per the spec)
- Modify: `package.json` (add `@supabase/supabase-js`)
- Modify: `.env.example`
- Modify: `.env` (add the same keys, left blank/placeholder for you to fill with your real Supabase project values)

**Interfaces:**
- Produces: `ensureProductImagesBucket(): Promise<void>` and `getProductImagesBucket(): { supabase: SupabaseClient; bucket: string }` from `src/lib/supabase.ts`.
- Produces: `uploadProductImage(productId: number, file: File): Promise<string>` and `class UploadError extends Error` from `src/lib/upload.ts` — consumed by Task 3's route.

- [ ] **Step 1: Add the dependency**

Run: `npm install @supabase/supabase-js`

- [ ] **Step 2: Document the new env vars**

Append to `.env.example`:
```
# Supabase Storage (fotos de producto). Crea el proyecto en supabase.com y
# copia estos valores desde Project Settings → API.
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
SUPABASE_PRODUCT_IMAGES_BUCKET="product-images"
```
Append the same three keys to `.env`, with empty values for the first two (`""`) and `SUPABASE_PRODUCT_IMAGES_BUCKET="product-images"` filled in, plus a one-line comment telling you (the project owner) to fill in the first two from your Supabase project before images will work.

- [ ] **Step 3: Write `src/lib/supabase.ts`**

```ts
import { createClient, SupabaseClient } from "@supabase/supabase-js";
```
Export `getProductImagesBucket(): { supabase: SupabaseClient; bucket: string }`: lazily creates (and caches in a module-level variable) a `SupabaseClient` from `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (`{ auth: { persistSession: false } }`), throwing a plain `Error` with a clear Spanish message ("Supabase no está configurado: falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY") if either is missing. Bucket name is `process.env.SUPABASE_PRODUCT_IMAGES_BUCKET || "product-images"`.
Export `async function ensureProductImagesBucket(): Promise<void>`: calls `supabase.storage.getBucket(bucket)`; if it doesn't exist, calls `supabase.storage.createBucket(bucket, { public: true })`, swallowing an error whose message says the bucket already exists (race with a concurrent request) and rethrowing any other error.

- [ ] **Step 4: Replace `src/lib/upload.ts`**

Remove the local-disk implementation (`ALLOWED_MIME_TO_EXT`, `UPLOAD_DIR`, `mkdir`/`writeFile` usage) entirely. Replace with:
- `export class UploadError extends Error {}` (unchanged)
- A module-level `ALLOWED_MIME_TO_EXT` map, same three entries as before but extensions without the leading dot: `{ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }`.
- `export async function uploadProductImage(productId: number, file: File): Promise<string>`:
  1. Validate `file.size` against `Number(process.env.MAX_UPLOAD_SIZE_BYTES ?? 5 * 1024 * 1024)`, throwing `UploadError` with the same message format the old code used if it's over.
  2. Validate `file.type` is a key of `ALLOWED_MIME_TO_EXT`, throwing `UploadError("Tipo de imagen no permitido. Usa PNG, JPEG o WEBP.")` otherwise.
  3. `await ensureProductImagesBucket()`.
  4. `const { supabase, bucket } = getProductImagesBucket();`
  5. Build `path = \`${productId}.${ALLOWED_MIME_TO_EXT[file.type]}\``.
  6. `await supabase.storage.from(bucket).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: true })` — on `error`, throw `new UploadError(\`No se pudo subir la imagen: ${error.message}\`)`.
  7. `const { data } = supabase.storage.from(bucket).getPublicUrl(path);` return `data.publicUrl`.

- [ ] **Step 5: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: no errors referencing `src/lib/supabase.ts` or `src/lib/upload.ts`.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/lib/supabase.ts src/lib/upload.ts .env.example .env
git commit -m "feat: add Supabase Storage client and product image upload helper"
```

---

### Task 3: Upload API route

**Files:**
- Create: `src/app/api/products/[id]/image/route.ts`

**Interfaces:**
- Consumes: `uploadProductImage(productId: number, file: File): Promise<string>` and `UploadError` from `src/lib/upload.ts` (Task 2); `requireSession(allowedRoles?: SessionPayload["role"][])` from `src/lib/session.ts`; `errorToResponse`, `serialize` from `src/lib/api.ts`; `prisma` from `src/lib/prisma.ts`.
- Produces: `POST /api/products/:id/image` — accepts `multipart/form-data` with a `file` field, returns the updated, serialized `Product` (same shape as `GET /api/products/:id`) on success.

- [ ] **Step 1: Write the route**

`src/app/api/products/[id]/image/route.ts`, following the existing pattern in `src/app/api/products/[id]/route.ts`:
```ts
type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  try {
    await requireSession(["admin", "empleado"]);
    const { id } = await params;
    const productId = Number(id);

    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No se envió ningún archivo" }, { status: 400 });
    }

    let imageUrl: string;
    try {
      imageUrl = await uploadProductImage(productId, file);
    } catch (err) {
      if (err instanceof UploadError) {
        return NextResponse.json({ error: err.message }, { status: 400 });
      }
      throw err;
    }

    const product = await prisma.product.update({ where: { id: productId }, data: { imageUrl } });
    return NextResponse.json(serialize(product));
  } catch (err) {
    return errorToResponse(err);
  }
}
```

- [ ] **Step 2: Verify manually against the running dev server**

Run: `npm run dev` (if not already running), then, logged in as admin in the browser so the session cookie is set, from a second terminal with that cookie copied from devtools:
```bash
curl -i -X POST http://localhost:3000/api/products/1/image \
  -H "Cookie: <session cookie from browser>" \
  -F "file=@path/to/test-image.png;type=image/png"
```
Expected without real Supabase credentials yet: a 400 or 500 whose JSON `error` message is about Supabase configuration, not a crash with no response — confirms the route and validation run end-to-end up to the point where real credentials are required. Once you've added real `NEXT_PUBLIC_SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` to `.env` and restarted the dev server, re-run the same command and expect `200` with a JSON body containing `"imageUrl": "https://....supabase.co/storage/v1/object/public/product-images/1.png"`.
Also verify: the same request with an oversized file, or a `.txt` file, returns `400` with the matching Spanish message; a request to `/api/products/999999/image` (nonexistent id) returns `404`.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/products/[id]/image/route.ts
git commit -m "feat: add product image upload endpoint"
```

---

### Task 4: Admin products page — upload UI

**Files:**
- Modify: `src/types/product.ts`
- Modify: `src/app/admin/products/page.tsx`

**Interfaces:**
- Consumes: `POST /api/products/:id/image` (Task 3); existing `POST /api/products` and `PUT /api/products/:id` (unchanged, already return the serialized `Product`).
- Produces: `Product.imageUrl: string | null` on the shared type, consumed by Task 5's catalog components.

- [ ] **Step 1: Add `imageUrl` to the `Product` type**

In `src/types/product.ts`, add `imageUrl: string | null;` to the `Product` type (after `available`).

- [ ] **Step 2: Add image state to the form**

In `src/app/admin/products/page.tsx`, add two pieces of state alongside `form`: `const [imageFile, setImageFile] = useState<File | null>(null);` and `const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);`. In `startEdit(p)`, set `setExistingImageUrl(p.imageUrl)` and `setImageFile(null)`. In `resetForm`, also reset both back to `null`.

- [ ] **Step 3: Upload the image after create/update**

In `handleSubmit`, after the existing `if (form.id) { ... } else { ... }` block: capture the product id from each branch (the `PUT`/`POST` calls already return the serialized product — type the `apiFetch` calls as `apiFetch<Product>(...)` and use `.id`, or `form.id!` on the update branch). Then, if `imageFile` is set:
```ts
if (imageFile) {
  try {
    const fd = new FormData();
    fd.append("file", imageFile);
    await apiFetch(`/api/products/${productId}/image`, { method: "POST", body: fd });
  } catch (imgErr) {
    toast.error(imgErr instanceof Error ? imgErr.message : "No se pudo subir la imagen");
  }
}
```
This runs after the existing success toast for the product itself, and its own failure must not re-throw (per Global Constraints: image failure never blocks the product save) — it's already isolated in its own `try/catch` with its own toast. After it, continue into the existing `resetForm(); await load();`, additionally calling `setImageFile(null)` (covered by `resetForm` from Step 2).

- [ ] **Step 4: Add the file input + preview to the form JSX**

In the form `<Card>`, add (e.g. spanning the grid, near the `available` checkbox): a `<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImageFile(e.target.files?.[0] ?? null)} />` plus, directly below it, a preview `<img>` shown when `imageFile` (via `URL.createObjectURL(imageFile)`, in a `useMemo`/computed on render — simplest: compute `const previewUrl = imageFile ? URL.createObjectURL(imageFile) : existingImageUrl;` each render, no need to revoke for this low-frequency admin form) or `existingImageUrl` is set, `className="h-16 w-16 object-cover rounded-lg"`, else no preview element at all.

- [ ] **Step 5: Add a thumbnail column to the products table**

Add a `<th>` (e.g. before "Nombre") and matching `<td>` in each row: a 10×10 (`h-10 w-10`) rounded `<img src={p.imageUrl} />` when `p.imageUrl` is set, otherwise an empty placeholder `<div className="h-10 w-10 rounded bg-[var(--color-bg)]" />` so the column doesn't jump width.

- [ ] **Step 6: Verify manually in the browser**

Run: `npm run dev`, open `/admin/products`, create a product with an image attached (PNG under 5 MB) → expect: the product appears in the table with its thumbnail, and editing it shows the same image as the existing preview. Create a product with no image → expect: table row shows the empty placeholder, no error, nothing different from today's behavior. Edit an existing product without touching the file input → expect: image is left as-is (no second upload call fires, since `imageFile` is `null`).

- [ ] **Step 7: Commit**

```bash
git add src/types/product.ts src/app/admin/products/page.tsx
git commit -m "feat: upload and preview product images in the admin product form"
```

---

### Task 5: Venta rápida — show the image

**Files:**
- Modify: `src/components/admin/pos/ProductCatalog.tsx`
- Modify: `src/components/admin/pos/PresentationPickerModal.tsx`

**Interfaces:**
- Consumes: `Product.imageUrl: string | null` (Task 4).

- [ ] **Step 1: Show the image on the catalog card**

In `ProductCatalog.tsx`, in the card's image area (the `<div className="flex items-center justify-center h-24 ...">` currently always rendering `<Drumstick />`), render `p.imageUrl ? <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" /> : <Drumstick size={36} className="text-[var(--pos-accent-bg)]" />`.

- [ ] **Step 2: Show the image in the presentation picker**

In `PresentationPickerModal.tsx`, as the first child inside the `<div className="font-pos-body flex flex-col gap-3">` (above the presentations list), when `product?.imageUrl` is set, render `<img src={product.imageUrl} alt={product.name} className="h-24 w-full object-cover rounded-xl" />`. (The shared `Modal` component's `title` prop is a plain `string`, so the thumbnail goes in the body rather than the header — no change to `Modal.tsx`.)

- [ ] **Step 3: Verify manually in the browser**

Run: `npm run dev`, open `/admin/pos`. For a product with an uploaded image → expect: its catalog card shows the photo instead of the drumstick icon, and opening its presentation picker shows the same photo above the presentation list. For a product with no image → expect: catalog card and picker look exactly as they do today.

- [ ] **Step 4: Commit**

```bash
git add src/components/admin/pos/ProductCatalog.tsx src/components/admin/pos/PresentationPickerModal.tsx
git commit -m "feat: show product image in venta rápida catalog and presentation picker"
```

---

## What's left open (by design, per the spec)

- Real Supabase credentials (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) must be added to `.env` (and to Vercel's environment variables once deployed) before any upload will actually succeed — Task 3's verification step covers both the "not configured yet" and "configured" cases explicitly.
- If a product's image is replaced with a file of a *different* image type than its current one (e.g. first uploaded as `.png`, later replaced with a `.jpg`), the old object at the old path is never deleted — a harmless orphan, not a correctness bug (the new `imageUrl` always points at the new object). Cleaning that up is out of scope per the spec's non-goals.
