// Le chiavi secret moderne sono chiavi API. Solo le chiavi legacy sono JWT.
export const supabaseServiceHeaders = (key) => ({
  apikey: key,
  ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }),
});

export function isSupabasePublicKey(key) {
  if (!key) return false;
  if (key.startsWith("sb_publishable_")) return true;
  try {
    return JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role === "anon";
  } catch {
    return false;
  }
}
