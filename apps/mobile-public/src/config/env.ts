// Same public values the web uses (shared/supabaseClient.js), so the app runs without a .env file.
const FALLBACKS = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://zgjaxanqfkweslkxtayt.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpnamF4YW5xZmt3ZXNsa3h0YXl0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDcyNzk3NjgsImV4cCI6MjA2Mjg1NTc2OH0.Abif2Fu2uHyby--t_TAacEbjG8jCxmgsCbLx6AinT6c',
} as const;

function readRequiredEnv(name: keyof typeof FALLBACKS): string {
  const value = process.env[name]?.trim();
  return value || FALLBACKS[name];
}

function readOptionalEnv(name: string): string {
  const value = process.env[name]?.trim();
  return value || '';
}

export const SUPABASE_URL: string = readRequiredEnv('EXPO_PUBLIC_SUPABASE_URL');
export const SUPABASE_ANON_KEY: string = readRequiredEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY');
export const OPENWEATHER_API_KEY: string = readOptionalEnv('EXPO_PUBLIC_OPENWEATHER_API_KEY');
