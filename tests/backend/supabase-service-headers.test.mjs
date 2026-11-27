import { expect, test } from "vitest";
import { isSupabasePublicKey, supabaseServiceHeaders } from "../../netlify/functions/_lib/supabaseServiceHeaders.mjs";

test("keeps a modern service key out of Authorization", () => {
  expect(supabaseServiceHeaders("sb_secret_synthetic")).toEqual({ apikey: "sb_secret_synthetic" });
});

test("preserves the legacy JWT headers for the local gateway", () => {
  expect(supabaseServiceHeaders("synthetic-legacy")).toEqual({
    apikey: "synthetic-legacy", Authorization: "Bearer synthetic-legacy",
  });
});

test("only accepts the public key class for requests scoped to the caller", () => {
  const token = (role) => "header." + Buffer.from(JSON.stringify({ role })).toString("base64url") + ".synthetic";
  expect(isSupabasePublicKey("sb_publishable_synthetic")).toBe(true);
  expect(isSupabasePublicKey(token("anon"))).toBe(true);
  expect(isSupabasePublicKey(token("service_role"))).toBe(false);
  expect(isSupabasePublicKey("sb_secret_synthetic")).toBe(false);
});
