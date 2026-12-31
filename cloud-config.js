/**
 * ============================================================
 * Cloud Configuration (Supabase — ឥតគិតថ្លៃ 100%, មិនបាច់កាតធនាគារ)
 * ============================================================
 * ១. ចូល https://supabase.com បង្កើត Project ថ្មី (Free Plan)
 * ២. បើក SQL Editor -> Copy/Paste ឯកសារ supabase_setup.sql -> ចុច Run
 * ៣. ចូល Project Settings -> API Keys -> Copy "Project URL" និង
 *    "Publishable key" (sb_publishable_...) ឬ "anon public" key មកដាក់ខាងក្រោម
 *    (ហាមដាច់ខាតដាក់ secret key / service_role key ក្នុង Browser!)
 *
 * បើទុកទទេដូចដើម App នឹងរត់ជា Local Server Mode (START_APP.bat) ដោយស្វ័យប្រវត្តិ។
 */

export const cloudConfig = {
  supabaseUrl: '',
  supabasePublishableKey: '',
  supabaseAnonKey: '' // optional legacy fallback
};

export const STORAGE_BUCKET = 'vault-files';

export function getSupabaseKey(cfg = cloudConfig) {
  const key = String(cfg?.supabasePublishableKey || cfg?.supabaseAnonKey || '').trim();
  if (key.startsWith('sb_secret_')) {
    throw new Error('សុវត្ថិភាព៖ ហាមប្រើ Secret Key (sb_secret_...) ក្នុង Frontend! សូមប្រើ Publishable Key វិញ។');
  }
  return key;
}

export function isCloudConfigured(cfg = cloudConfig) {
  const url = String(cfg?.supabaseUrl || '').trim();
  const key = String(cfg?.supabasePublishableKey || cfg?.supabaseAnonKey || '').trim();
  if (key.startsWith('sb_secret_')) return false;
  return Boolean(
    url &&
    key &&
    url.startsWith('https://') &&
    !url.includes('YOUR_PROJECT') &&
    !key.includes('YOUR_ANON_KEY') &&
    !key.includes('YOUR_PUBLISHABLE_KEY')
  );
}
