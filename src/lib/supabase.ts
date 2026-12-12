import { createClient, SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase no está configurado: falta NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY"
    );
  }
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

function getBucketName(): string {
  return process.env.SUPABASE_PRODUCT_IMAGES_BUCKET || "product-images";
}

export function getProductImagesBucket(): { supabase: SupabaseClient; bucket: string } {
  return { supabase: getClient(), bucket: getBucketName() };
}

export async function ensureProductImagesBucket(): Promise<void> {
  const { supabase, bucket } = getProductImagesBucket();
  const { data } = await supabase.storage.getBucket(bucket);
  if (data) return;

  const { error } = await supabase.storage.createBucket(bucket, { public: true });
  if (error && !error.message.includes("already exists")) {
    throw error;
  }
}
