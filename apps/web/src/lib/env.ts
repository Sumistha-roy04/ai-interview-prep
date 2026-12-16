/**
 * Central place for reading public configuration.
 * The app must still boot (landing page + avatar spike) when Supabase is not configured yet,
 * so every consumer checks `supabaseConfig` before using it.
 */
export const supabaseConfig = (() => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
})();

export const voiceServiceUrl = process.env.NEXT_PUBLIC_VOICE_SERVICE_URL ?? "http://localhost:8000";

/** CC0 MPFB avatar from the TalkingHead repo. Override with a self-hosted GLB in production. */
export const defaultAvatarUrl =
  process.env.NEXT_PUBLIC_AVATAR_URL ??
  "https://raw.githubusercontent.com/met4citizen/TalkingHead/main/avatars/mpfb.glb";
