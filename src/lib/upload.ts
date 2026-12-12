import { ensureProductImagesBucket, getProductImagesBucket } from "@/lib/supabase";

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export class UploadError extends Error {}

/**
 * Uploads a product's image to Supabase Storage after validating its MIME
 * type and size. The object path is keyed by product id, so a later
 * re-upload overwrites the same file (no orphans to clean up).
 */
export async function uploadProductImage(productId: number, file: File): Promise<string> {
  const maxSize = Number(process.env.MAX_UPLOAD_SIZE_BYTES ?? 5 * 1024 * 1024);

  if (file.size > maxSize) {
    throw new UploadError(
      `La imagen supera el tamaño máximo permitido (${Math.round(maxSize / 1024 / 1024)}MB)`
    );
  }

  const ext = ALLOWED_MIME_TO_EXT[file.type];
  if (!ext) {
    throw new UploadError("Tipo de imagen no permitido. Usa PNG, JPEG o WEBP.");
  }

  await ensureProductImagesBucket();
  const { supabase, bucket } = getProductImagesBucket();
  const path = `${productId}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error } = await supabase.storage.from(bucket).upload(path, buffer, {
    contentType: file.type,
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
