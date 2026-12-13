import sharp from "sharp";
import { ensureProductImagesBucket, getProductImagesBucket } from "@/lib/supabase";

const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

// Product photos only ever show as small thumbnails/previews (POS grid, product
// table, receipt), so there is no reason to keep the original resolution or
// format: re-encoding to WebP at this size and quality cuts file size drastically
// with no visible quality loss, which keeps storage and page weight down.
const MAX_DIMENSION = 1024;
const WEBP_QUALITY = 80;

export class UploadError extends Error {}

/**
 * Uploads a product's image to Supabase Storage after validating its MIME
 * type and size, and re-encoding it to a compressed WebP. The object path is
 * keyed by product id, so a later re-upload overwrites the same file (no
 * orphans to clean up).
 */
export async function uploadProductImage(productId: number, file: File): Promise<string> {
  const maxSize = Number(process.env.MAX_UPLOAD_SIZE_BYTES ?? 5 * 1024 * 1024);

  if (file.size > maxSize) {
    throw new UploadError(
      `La imagen supera el tamaño máximo permitido (${Math.round(maxSize / 1024 / 1024)}MB)`
    );
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new UploadError("Tipo de imagen no permitido. Usa PNG, JPEG o WEBP.");
  }

  const original = Buffer.from(await file.arrayBuffer());

  let compressed: Buffer;
  try {
    compressed = await sharp(original)
      .rotate() // aplica la orientación EXIF antes de recomprimir, luego la descarta
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch {
    throw new UploadError("No se pudo procesar la imagen. Verifica que el archivo no esté dañado.");
  }

  await ensureProductImagesBucket();
  const { supabase, bucket } = getProductImagesBucket();
  const path = `${productId}.webp`;

  const { error } = await supabase.storage.from(bucket).upload(path, compressed, {
    contentType: "image/webp",
    upsert: true,
  });
  if (error) {
    throw new UploadError(`No se pudo subir la imagen: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  // The object path is fixed per product, so getPublicUrl returns the same
  // URL on every re-upload. Without a cache-buster, the CDN's default
  // cacheControl (1h) and the browser would keep showing the old photo.
  return `${data.publicUrl}?v=${Date.now()}`;
}
