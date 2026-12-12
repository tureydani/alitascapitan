# Imágenes de producto en Venta Rápida (Supabase Storage)

## Intención y por qué

En `/admin/pos` (venta rápida) el catálogo muestra todos los productos con el
mismo ícono de pollo genérico. Con muchos productos similares, encontrar el
correcto a simple vista es lento. El objetivo es que cada producto pueda
tener una foto propia, subida desde el formulario de administración de
productos, almacenada en Supabase Storage, y visible en todos los lugares
donde ayuda a identificar el producto más rápido durante el cobro. Si un
producto no tiene foto, se sigue viendo exactamente lo que se ve hoy (el
ícono genérico) — la imagen es 100% opcional.

## Alcance

**Incluye:**
- Columna `image_url` (nullable) en `products`.
- Subida de archivo (PNG/JPEG/WEBP) desde `/admin/products`, con vista previa.
- Almacenamiento en un bucket público de Supabase Storage.
- Nueva ruta API para subir/reemplazar la imagen de un producto.
- Mostrar la imagen en:
  - La grilla de catálogo de venta rápida (`ProductCatalog`).
  - El modal de selección de presentaciones (`PresentationPickerModal`).
  - La tabla y el formulario de `/admin/products`.
- Reemplazo de imagen: subir una nueva reemplaza la anterior sin dejar
  archivos huérfanos.

**No incluye (v1):**
- Editor de imágenes (recorte, rotación, compresión del lado del cliente).
- Múltiples imágenes por producto — una sola.
- Migración de datos (no existen imágenes previas que migrar).
- Mostrar la imagen en el panel del carrito (`CurrentOrderPanel`) ni en
  comprobantes impresos — ahí el producto ya se identifica por nombre una
  vez agregado; añadirlo no aporta velocidad y sí ruido visual.

## Restricciones encontradas (no inventadas)

- `src/lib/upload.ts` ya existe pero no está conectado a ninguna ruta ni
  formulario: guarda en disco local (`public/uploads`), lo cual no es viable
  en un hosting serverless (filesystem efímero) y no es lo que pediste
  (Supabase). Se reemplaza su contenido en vez de mantenerlo en paralelo.
- `.env`/`.env.example` ya reservan `MAX_UPLOAD_SIZE_BYTES` (5 MB) pensado
  justamente para esto — se reutiliza tal cual.
- No hay `@supabase/supabase-js` instalado ni ningún cliente de Supabase en
  el proyecto: hay que añadir la dependencia y crearlo desde cero.
- `products.image_url` no existe ni en `database_schema.sql` ni en
  `prisma/schema.prisma` — requiere migración.
- Las imágenes se sirven con `<img>` plano, no `next/image`: el host del
  bucket de Supabase es específico de tu proyecto y así se evita configurar
  `images.remotePatterns` en `next.config.ts`.

## Enfoque

Ya elegiste la forma de construirlo (subida de archivo, no pegar un link),
así que no hay alternativas que presentar aquí — el resto son decisiones de
implementación, marcadas como "mi criterio" abajo.

## Diseño

**Base de datos**
- Migración: `ALTER TABLE products ADD COLUMN image_url varchar(500);`
  (nullable, sin default — ausente = se usa el ícono genérico actual).
- `prisma/schema.prisma`: `imageUrl String? @map("image_url") @db.VarChar(500)`.
- `database_schema.sql` se actualiza para que la base completa siga
  reflejando el estado real.

**Supabase Storage**
- Bucket público `product-images` (mi criterio: público porque son fotos de
  comida para mostrar en el punto de venta, no datos sensibles; así el
  `<img>` del catálogo las carga directo sin pasar por una ruta propia).
- Ruta del objeto: `{productId}.{ext}` — determinística. Subir una imagen
  nueva para el mismo producto sobreescribe el archivo anterior (`upsert`),
  así nunca quedan archivos huérfanos ni hace falta borrarlos a mano.
- El bucket se crea automáticamente la primera vez que se sube una imagen,
  si todavía no existe (llamada idempotente antes de subir).

**Backend**
- `src/lib/supabase.ts` (nuevo): cliente de Supabase del lado servidor,
  usando `SUPABASE_SERVICE_ROLE_KEY` (nunca expuesto al navegador).
- `src/lib/upload.ts` (reemplaza su contenido actual): valida tipo MIME
  (`png`/`jpeg`/`webp`) y tamaño (`MAX_UPLOAD_SIZE_BYTES`), sube el archivo
  al bucket y devuelve la URL pública.
- Nueva ruta `POST /api/products/[id]/image` (multipart/form-data, campo
  `file`): requiere sesión admin/empleado, valida que el producto exista,
  sube la imagen, guarda `image_url` en el producto y devuelve el producto
  actualizado.
- `createProductSchema`/`updateProductSchema` no cambian — la imagen se
  sube aparte, después de crear o al editar, con el `id` ya conocido.

**Frontend**
- `src/types/product.ts`: `Product.imageUrl: string | null`.
- `/admin/products`: input de archivo + vista previa en el formulario
  (al crear: se crea el producto primero y, si se eligió archivo, se sube
  enseguida con el `id` recién creado; al editar: sube y reemplaza en el
  acto). Miniatura en la tabla junto al nombre.
- `ProductCatalog`: si `product.imageUrl` existe, se muestra como imagen de
  fondo de la tarjeta en vez del ícono de pollo; si no, se mantiene el ícono.
- `PresentationPickerModal`: miniatura pequeña junto al nombre del producto
  en el encabezado del modal.

**Variables de entorno (nuevas)**
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_PRODUCT_IMAGES_BUCKET` (default `product-images` si no se define)

Se agregan a `.env.example` documentadas. **Tú pones los valores reales en
tu `.env` local (y en las variables de entorno de donde despliegues) — no
se comparten aquí en el chat.**

**Dependencia nueva:** `@supabase/supabase-js`.

## No-objetivos / anti-objetivos

- No se debe romper el catálogo ni el formulario de productos para quien
  no sube ninguna imagen — debe verse y funcionar exactamente igual que hoy.
- No se debe bloquear la creación/edición de un producto si la subida de
  la imagen falla — el producto se guarda igual; el error de imagen se
  muestra aparte y se puede reintentar.
- No se debe dejar expuesta la `SUPABASE_SERVICE_ROLE_KEY` en ningún código
  que corra en el navegador.

## Qué queda a tu criterio confirmar

1. Falta que crees (si no existe) un proyecto de Supabase y pongas
   `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en tu `.env` —
   sin esto el código queda listo pero las subidas fallarán hasta que lo
   hagas.
2. Nombre del bucket `product-images` — dime si prefieres otro nombre.

## Qué queda a criterio del implementador

- Nombres exactos de mensajes de error, tamaño de miniatura, estilos.
