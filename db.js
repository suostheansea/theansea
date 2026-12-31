import { cloudConfig, STORAGE_BUCKET, getSupabaseKey, isCloudConfigured } from './cloud-config.js';
import {
  encryptManifestBuffer,
  decryptManifestBuffer,
  importFileDataKey,
  encryptFileBuffer,
  decryptFileBuffer,
  bytesToBase64
} from './crypto.js';

export const MAX_FILE_SIZE_BYTES = 35 * 1024 * 1024; // 35 MB (cleanly under GitHub 50MB CDN limit)

const TOKEN_STORAGE_KEY = 'my_info_auth_token_v1';
const CACHE_STORAGE_KEY = 'my_info_items_cache_v2';
const FOLDERS_CACHE_KEY = 'theansea_folders_cache_v1';
const SESSION_META_KEY = 'theansea_offline_session_v1';
const STATIC_CLOUD_PWD_KEY = 'theansea_cloud_pwd_v1';
const STATIC_CLOUD_ROLE_KEY = 'theansea_cloud_role_v1';
const STATIC_CLOUD_GH_TOKEN_KEY = 'theansea_cloud_gh_token_v1';
const IDB_NAME = 'theansea_offline_vault_v1';
const IDB_STORE = 'files';
const AUTO_OFFLINE_MAX_BYTES = 25 * 1024 * 1024; // auto-cache files up to 25MB into phone IndexedDB

const blobCache = new Map();
const ownMutationTimestamps = new Map();
const offlineSavedIds = new Set();
let offlineChangeListener = null;

let supabaseClientPromise = null;
let manualRefreshHandler = null;
let idbPromise = null;
let activeCloudDataKey = null;
let activeCloudMeta = null; // { role, repo, branch, dataKeyB64, viewerPwd, items }

function isStaticCloudHost() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host.endsWith('.github.io') || host.endsWith('.pages.dev') || host.endsWith('.netlify.app');
}

export function getBackendMode() {
  if (isStaticCloudHost()) return 'static-cloud';
  return isCloudConfigured() ? 'cloud' : 'local';
}

export function getOfflineSavedIds() {
  return new Set(offlineSavedIds);
}

export function onOfflineCacheChange(cb) {
  offlineChangeListener = cb;
}

function notifyOfflineCacheChange() {
  try {
    offlineChangeListener?.(new Set(offlineSavedIds));
  } catch {}
}

function openOfflineDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbPromise;
}

async function idbGetFile(id) {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutFile(record) {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => {
        offlineSavedIds.add(record.id);
        notifyOfflineCacheChange();
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteFile(id) {
  offlineSavedIds.delete(id);
  notifyOfflineCacheChange();
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClearAll() {
  offlineSavedIds.clear();
  notifyOfflineCacheChange();
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbListKeys() {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function saveOfflineSessionMeta(meta) {
  try {
    if (meta) localStorage.setItem(SESSION_META_KEY, JSON.stringify(meta));
    else localStorage.removeItem(SESSION_META_KEY);
  } catch {}
}

function readOfflineSessionMeta() {
  try {
    const raw = localStorage.getItem(SESSION_META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

let backgroundSyncRunning = false;
async function syncFilesToOfflineStorage(items) {
  if (backgroundSyncRunning || !Array.isArray(items)) return;
  backgroundSyncRunning = true;
  try {
    const validFileIds = new Set(items.filter((x) => x.type === 'file').map((x) => x.id));
    const storedKeys = await idbListKeys();

    // Remove deleted files from phone storage
    for (const k of storedKeys) {
      if (!validFileIds.has(k)) {
        await idbDeleteFile(k);
      }
    }

    // Download new or updated file versions into IndexedDB for full offline use
    for (const item of items) {
      if (item.type !== 'file') continue;
      const existing = await idbGetFile(item.id);
      const sig = `${item.version || 1}:${item.updatedAt || 0}`;
      if (existing && existing.sig === sig && existing.blob) {
        offlineSavedIds.add(item.id);
        continue;
      }
      if ((item.fileSize || 0) > AUTO_OFFLINE_MAX_BYTES) continue;
      try {
        await getFileBlob(item);
      } catch {
        // stop background caching if network just dropped
        break;
      }
    }
    notifyOfflineCacheChange();
  } finally {
    backgroundSyncRunning = false;
  }
}

function markOwnMutation(id) {
  if (!id) return;
  ownMutationTimestamps.set(id, Date.now());
  for (const [k, ts] of ownMutationTimestamps.entries()) {
    if (Date.now() - ts > 12000) ownMutationTimestamps.delete(k);
  }
}

function isRecentOwnMutation(id) {
  if (!id) return false;
  const ts = ownMutationTimestamps.get(id);
  return Boolean(ts && Date.now() - ts < 8000);
}

function clientUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function blobCacheKey(item) {
  return `${item.id}:v${item.version || 1}:${item.updatedAt || 0}`;
}

function evictItemBlobs(itemId) {
  const prefix = `${itemId}:`;
  for (const key of blobCache.keys()) {
    if (key.startsWith(prefix)) blobCache.delete(key);
  }
}

function encodeStoragePath(storagePath) {
  return String(storagePath || '')
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/* ============================================================
 * Local Mode Helpers
 * ============================================================ */
function getSavedToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function authHeaders(extra = {}) {
  const token = getSavedToken();
  const headers = { ...extra };
  if (token) headers['X-Auth-Token'] = token;
  return headers;
}

async function apiJson(url, options = {}) {
  const timeoutMs = options.timeoutMs || 6000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      signal: controller.signal,
      headers: authHeaders(options.headers || {})
    });
  } finally {
    clearTimeout(timer);
  }
  let data = {};
  try {
    data = await res.json();
  } catch {
    // ignore non-json
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ============================================================
 * Supabase Cloud Client Loader (Lazy ESM Import)
 * ============================================================ */
const SUPABASE_JS_VERSION = '2.49.4';

async function getSupabase() {
  if (!isCloudConfigured()) {
    throw new Error('មិនទាន់បានកំណត់ Cloud Config (Supabase) ទេ។');
  }
  if (!supabaseClientPromise) {
    supabaseClientPromise = (async () => {
      let mod;
      try {
        mod = await import(`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${SUPABASE_JS_VERSION}/+esm`);
      } catch {
        mod = await import(`https://esm.sh/@supabase/supabase-js@${SUPABASE_JS_VERSION}`);
      }
      const { createClient } = mod;
      return createClient(cloudConfig.supabaseUrl.trim(), getSupabaseKey(), {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    })();
  }
  return supabaseClientPromise;
}

function mapCloudRow(row) {
  return {
    id: row.id,
    type: row.type || 'file',
    title: row.title || row.file_name || 'File',
    content: row.content || '',
    fileName: row.file_name || null,
    mimeType: row.mime_type || 'application/octet-stream',
    fileSize: Number(row.file_size || 0),
    storagePath: row.storage_path || null,
    thumbnail: row.thumbnail || null,
    version: Number(row.version || 1),
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now()
  };
}

function translateCloudAuthError(err) {
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ។';
  }
  if (lower.includes('email not confirmed')) {
    return 'សូមបើកអ៊ីមែលរបស់អ្នក ហើយចុចបញ្ជាក់ (Confirm Email) ជាមុនសិន។';
  }
  if (lower.includes('user already registered')) {
    return 'អ៊ីមែលនេះមានគណនីរួចហើយ។ សូមប្តូរទៅផ្ទាំង "ចូលប្រើ"។';
  }
  if (lower.includes('password should be at least')) {
    return 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ។';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'ទម្រង់អ៊ីមែលមិនត្រឹមត្រូវទេ។';
  }
  return msg || 'មានបញ្ហាក្នុងការភ្ជាប់ Cloud';
}

/* ============================================================
 * Auth API (Unified Cloud + Local)
 * ============================================================ */
function saveStaticCloudSession(pwd, role = 'viewer') {
  try {
    if (pwd) {
      localStorage.setItem(STATIC_CLOUD_PWD_KEY, pwd);
      localStorage.setItem(STATIC_CLOUD_ROLE_KEY, role === 'admin' ? 'admin' : 'viewer');
    } else {
      localStorage.removeItem(STATIC_CLOUD_PWD_KEY);
      localStorage.removeItem(STATIC_CLOUD_ROLE_KEY);
    }
  } catch {}
}

function getStaticCloudPassword() {
  try {
    return localStorage.getItem(STATIC_CLOUD_PWD_KEY) || '';
  } catch {
    return '';
  }
}

function getStaticCloudRole() {
  try {
    return localStorage.getItem(STATIC_CLOUD_ROLE_KEY) === 'admin' ? 'admin' : 'viewer';
  } catch {
    return 'viewer';
  }
}

export function saveCloudAdminToken(token) {
  try {
    const clean = String(token || '').trim();
    if (clean) localStorage.setItem(STATIC_CLOUD_GH_TOKEN_KEY, clean);
    else localStorage.removeItem(STATIC_CLOUD_GH_TOKEN_KEY);
  } catch {}
}

export function hasCloudAdminToken() {
  try {
    return Boolean(localStorage.getItem(STATIC_CLOUD_GH_TOKEN_KEY));
  } catch {
    return false;
  }
}

function getCloudAdminToken() {
  try {
    return localStorage.getItem(STATIC_CLOUD_GH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

async function fetchEncFile(relPath, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${relPath}?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStaticCloudManifest(password, timeoutMs = 5500) {
  // Try Admin vault first, then Viewer vault (if someone knows Admin code -> logs in as Admin!)
  const [adminBuf, viewerBuf] = await Promise.all([
    fetchEncFile('./vault/admin.enc', timeoutMs).catch(() => null),
    fetchEncFile('./vault/manifest.enc', timeoutMs).catch(() => null)
  ]);

  if (!adminBuf && !viewerBuf) {
    const err = new Error('Admin មិនទាន់បានបញ្ជូនទិន្នន័យឡើង Cloud ទេ (សូម Login លើកុំព្យូទ័រ Admin ម្ដងសិន)។');
    err.code = 'VAULT_NOT_PUBLISHED';
    throw err;
  }

  if (adminBuf) {
    try {
      const adminManifest = await decryptManifestBuffer(adminBuf, password);
      if (adminManifest.check === 'THEANSEA_ADMIN_OK') {
        activeCloudDataKey = await importFileDataKey(adminManifest.dataKeyB64, ['decrypt', 'encrypt']);
        activeCloudMeta = {
          role: 'admin',
          repo: adminManifest.repo || 'suostheansea/theansea',
          branch: adminManifest.branch || 'main',
          dataKeyB64: adminManifest.dataKeyB64,
          viewerPwd: adminManifest.viewerPwd || '',
          folders: Array.isArray(adminManifest.folders) ? adminManifest.folders : [],
          items: Array.isArray(adminManifest.items) ? adminManifest.items : []
        };
        return { ...adminManifest, role: 'admin' };
      }
    } catch {
      // Not admin password; try viewer vault below
    }
  }

  if (viewerBuf) {
    const viewerManifest = await decryptManifestBuffer(viewerBuf, password);
    activeCloudDataKey = await importFileDataKey(viewerManifest.dataKeyB64, ['decrypt']);
    activeCloudMeta = {
      role: 'viewer',
      repo: '',
      branch: 'main',
      dataKeyB64: viewerManifest.dataKeyB64,
      viewerPwd: '',
      folders: Array.isArray(viewerManifest.folders) ? viewerManifest.folders : [],
      items: Array.isArray(viewerManifest.items) ? viewerManifest.items : []
    };
    return { ...viewerManifest, role: 'viewer' };
  }

  throw new Error('ពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ។');
}

async function githubApiRequest(ghPath, options = {}) {
  const token = getCloudAdminToken();
  if (!token) {
    throw new Error('ដើម្បីបន្ថែម ឬលុប File ពីទូរសព្ទតាម 4G/5G សូមដាក់ GitHub Token ក្នុង «ការកំណត់ → សិទ្ធិ Admin 4G/5G» ជាមុនសិន។');
  }
  const repo = activeCloudMeta?.repo || 'suostheansea/theansea';
  const url = `https://api.github.com/repos/${repo}/contents/${ghPath}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    const msg = data.message || `GitHub API error (${res.status})`;
    throw new Error(msg.includes('Bad credentials') ? 'GitHub Token មិនត្រឹមត្រូវ ឬផុតកំណត់ហើយ។' : msg);
  }
  return data;
}

async function githubGetSha(ghPath) {
  const token = getCloudAdminToken();
  const repo = activeCloudMeta?.repo || 'suostheansea/theansea';
  const branch = activeCloudMeta?.branch || 'main';
  const res = await fetch(`https://api.github.com/repos/${repo}/contents/${ghPath}?ref=${encodeURIComponent(branch)}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`
    }
  });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.sha || null;
}

async function githubPutBytes(ghPath, uint8Bytes, message) {
  const branch = activeCloudMeta?.branch || 'main';
  const sha = await githubGetSha(ghPath);
  const body = {
    message,
    content: bytesToBase64(uint8Bytes),
    branch
  };
  if (sha) body.sha = sha;
  return githubApiRequest(ghPath, {
    method: 'PUT',
    body: JSON.stringify(body)
  });
}

async function githubDeleteFile(ghPath, message) {
  const branch = activeCloudMeta?.branch || 'main';
  const sha = await githubGetSha(ghPath);
  if (!sha) return;
  await githubApiRequest(ghPath, {
    method: 'DELETE',
    body: JSON.stringify({ message, sha, branch })
  });
}

async function commitStaticCloudManifests(nextItems, nextViewerPwd = undefined, nextFolders = undefined) {
  const adminPwd = getStaticCloudPassword();
  if (!adminPwd || !activeCloudMeta || activeCloudMeta.role !== 'admin') {
    throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលអាចកែប្រែបាន។');
  }
  const viewerPwd = nextViewerPwd !== undefined ? String(nextViewerPwd || '') : (activeCloudMeta.viewerPwd || '');
  const folders = nextFolders !== undefined ? nextFolders : (activeCloudMeta.folders || readCachedFolders() || []);
  const publishedAt = Date.now();
  const sorted = [...nextItems].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const adminManifest = {
    check: 'THEANSEA_ADMIN_OK',
    role: 'admin',
    repo: activeCloudMeta.repo || 'suostheansea/theansea',
    branch: activeCloudMeta.branch || 'main',
    publishedAt,
    dataKeyB64: activeCloudMeta.dataKeyB64,
    viewerPwd,
    folders,
    items: sorted
  };
  const adminEnc = await encryptManifestBuffer(adminManifest, adminPwd);
  await githubPutBytes('vault/admin.enc', adminEnc, 'Update admin vault');

  if (viewerPwd && viewerPwd.length >= 4) {
    const viewerManifest = {
      check: 'THEANSEA_OK',
      role: 'viewer',
      publishedAt,
      dataKeyB64: activeCloudMeta.dataKeyB64,
      folders,
      items: sorted
    };
    const viewerEnc = await encryptManifestBuffer(viewerManifest, viewerPwd);
    await githubPutBytes('vault/manifest.enc', viewerEnc, 'Update viewer vault');
  } else {
    await githubDeleteFile('vault/manifest.enc', 'Disable viewer vault').catch(() => {});
  }

  activeCloudMeta.items = sorted;
  activeCloudMeta.folders = folders;
  activeCloudMeta.viewerPwd = viewerPwd;
  writeCachedItems(sorted);
  writeCachedFolders(folders);
  return sorted;
}

export function getSavedOfflineSession() {
  if (getBackendMode() === 'static-cloud') {
    if (getStaticCloudPassword() && readCachedItems()) {
      return {
        authenticated: true,
        role: getStaticCloudRole(),
        hasViewerPassword: true
      };
    }
    return null;
  }
  const meta = readOfflineSessionMeta();
  if (getSavedToken() && meta) {
    return {
      authenticated: true,
      role: meta.role || 'viewer',
      hasViewerPassword: Boolean(meta.hasViewerPassword)
    };
  }
  return null;
}

export async function getAuthStatus() {
  if (getBackendMode() === 'static-cloud') {
    const savedPwd = getStaticCloudPassword();
    if (!savedPwd) {
      return { mode: 'static-cloud', initialized: true, authenticated: false, role: null, hasViewerPassword: true, email: '' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const keys = await idbListKeys();
      keys.forEach((k) => offlineSavedIds.add(k));
      notifyOfflineCacheChange();
      return { mode: 'static-cloud', initialized: true, authenticated: true, offline: true, role: getStaticCloudRole(), hasViewerPassword: true, email: '' };
    }
    try {
      const manifest = await fetchStaticCloudManifest(savedPwd, 5000);
      saveStaticCloudSession(savedPwd, manifest.role);
      writeCachedItems(manifest.items || []);
      return {
        mode: 'static-cloud',
        initialized: true,
        authenticated: true,
        offline: false,
        role: manifest.role,
        hasViewerPassword: Boolean(manifest.viewerPwd || manifest.role === 'viewer'),
        email: ''
      };
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('ពាក្យសម្ងាត់មិនត្រឹមត្រូវ') || err?.code === 'VAULT_NOT_PUBLISHED') {
        saveStaticCloudSession('');
        activeCloudDataKey = null;
        activeCloudMeta = null;
        await idbClearAll().catch(() => {});
        try { localStorage.removeItem(CACHE_STORAGE_KEY); } catch {}
        return { mode: 'static-cloud', initialized: true, authenticated: false, role: null, hasViewerPassword: true, email: '' };
      }
      const keys = await idbListKeys();
      keys.forEach((k) => offlineSavedIds.add(k));
      notifyOfflineCacheChange();
      return { mode: 'static-cloud', initialized: true, authenticated: true, offline: true, role: getStaticCloudRole(), hasViewerPassword: true, email: '' };
    }
  }
  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr) throw new Error(translateCloudAuthError(sessionErr));
    if (!sessionData?.session) {
      return { mode: 'cloud', initialized: true, authenticated: false, email: '' };
    }
    // Verify JWT server-side via getUser() so revoked/expired sessions cannot pass route guards
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData?.user) {
      await supabase.auth.signOut().catch(() => {});
      return { mode: 'cloud', initialized: true, authenticated: false, email: '' };
    }
    return {
      mode: 'cloud',
      initialized: true,
      authenticated: true,
      role: 'admin',
      hasViewerPassword: false,
      email: userData.user.email || ''
    };
  }
  // Fast offline bypass if browser already knows device is offline
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const savedMeta = readOfflineSessionMeta();
    if (getSavedToken() && savedMeta) {
      const storedKeys = await idbListKeys();
      storedKeys.forEach((k) => offlineSavedIds.add(k));
      notifyOfflineCacheChange();
      return {
        mode: 'local',
        initialized: true,
        authenticated: true,
        offline: true,
        role: savedMeta.role || 'viewer',
        hasViewerPassword: Boolean(savedMeta.hasViewerPassword),
        email: ''
      };
    }
  }

  try {
    const status = await apiJson('/api/auth/status', { timeoutMs: 3500 });
    const out = {
      mode: 'local',
      initialized: Boolean(status.initialized),
      authenticated: Boolean(status.authenticated),
      offline: false,
      role: status.role || null,
      hasViewerPassword: Boolean(status.hasViewerPassword),
      email: ''
    };
    if (out.authenticated) {
      saveOfflineSessionMeta({
        role: out.role || 'admin',
        hasViewerPassword: out.hasViewerPassword,
        savedAt: Date.now()
      });
    } else if (!getSavedToken()) {
      saveOfflineSessionMeta(null);
    }
    return out;
  } catch (err) {
    // Offline fallback: if phone has no Wi-Fi/Internet, allow entering with saved offline vault!
    const savedMeta = readOfflineSessionMeta();
    if (getSavedToken() && savedMeta) {
      const storedKeys = await idbListKeys();
      storedKeys.forEach((k) => offlineSavedIds.add(k));
      notifyOfflineCacheChange();
      return {
        mode: 'local',
        initialized: true,
        authenticated: true,
        offline: true,
        role: savedMeta.role || 'viewer',
        hasViewerPassword: Boolean(savedMeta.hasViewerPassword),
        email: ''
      };
    }
    throw err;
  }
}

export function subscribeAuthState(onChange) {
  if (getBackendMode() !== 'cloud') return () => {};
  let active = true;
  let subscription = null;

  getSupabase()
    .then((supabase) => {
      if (!active) return;
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'SIGNED_OUT') {
          blobCache.clear();
          try {
            localStorage.removeItem(CACHE_STORAGE_KEY);
          } catch {}
        }
        onChange?.({
          event,
          authenticated: Boolean(session?.user),
          email: session?.user?.email || ''
        });
      });
      subscription = data?.subscription || null;
    })
    .catch(() => {});

  return () => {
    active = false;
    subscription?.unsubscribe();
  };
}

export async function setupPassword(password) {
  const res = await apiJson('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  if (res.token) saveToken(res.token);
  saveOfflineSessionMeta({ role: res.role || 'admin', hasViewerPassword: false, savedAt: Date.now() });
  return res;
}

export async function login(password) {
  if (getBackendMode() === 'static-cloud') {
    const manifest = await fetchStaticCloudManifest(String(password || ''), 8000);
    saveStaticCloudSession(String(password || ''), manifest.role);
    writeCachedItems(manifest.items || []);
    return {
      ok: true,
      role: manifest.role,
      hasViewerPassword: Boolean(manifest.viewerPwd || manifest.role === 'viewer'),
      items: manifest.items || []
    };
  }
  const res = await apiJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  if (res.token) saveToken(res.token);
  saveOfflineSessionMeta({ role: res.role || 'admin', hasViewerPassword: false, savedAt: Date.now() });
  return res;
}

export async function cloudSignIn(email, password) {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(email || '').trim(),
    password: String(password || '')
  });
  if (error) throw new Error(translateCloudAuthError(error));
  return data;
}

export async function cloudSignUp(email, password) {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: String(email || '').trim(),
    password: String(password || '')
  });
  if (error) throw new Error(translateCloudAuthError(error));
  return {
    session: data?.session || null,
    needsEmailConfirmation: !data?.session
  };
}

export async function changePassword(currentPassword, newPassword) {
  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    if (String(newPassword || '').length < 6) {
      throw new Error('ពាក្យសម្ងាត់ថ្មីសម្រាប់ Cloud ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ។');
    }
    const { error } = await supabase.auth.updateUser({
      password: String(newPassword)
    });
    if (error) throw new Error(translateCloudAuthError(error));
    return { ok: true };
  }
  return apiJson('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword })
  });
}

export async function setViewerPassword(viewerPassword) {
  if (getBackendMode() === 'static-cloud') {
    const nextPwd = String(viewerPassword || '').trim();
    if (nextPwd && nextPwd.length < 4) {
      throw new Error('ពាក្យសម្ងាត់អ្នកទាញយក ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។');
    }
    if (nextPwd && nextPwd === getStaticCloudPassword()) {
      throw new Error('ពាក្យសម្ងាត់អ្នកទាញយក មិនត្រូវដូចពាក្យសម្ងាត់ Admin ទេ។');
    }
    const items = activeCloudMeta?.items || readCachedItems() || [];
    await commitStaticCloudManifests(items, nextPwd);
    return { ok: true, hasViewerPassword: Boolean(nextPwd) };
  }
  return apiJson('/api/auth/viewer-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ viewerPassword })
  });
}

export async function getCloudPublishStatus() {
  return apiJson('/api/cloud/status');
}

export async function triggerCloudPublish() {
  return apiJson('/api/cloud/publish', { method: 'POST', timeoutMs: 45000 });
}

export async function logout() {
  blobCache.clear();
  activeCloudDataKey = null;
  activeCloudMeta = null;
  saveStaticCloudSession('');
  saveOfflineSessionMeta(null);
  await idbClearAll().catch(() => {});
  try {
    localStorage.removeItem(CACHE_STORAGE_KEY);
    localStorage.removeItem(FOLDERS_CACHE_KEY);
  } catch {
    // ignore
  }
  if (getBackendMode() === 'static-cloud') return;
  if (getBackendMode() === 'cloud') {
    try {
      const supabase = await getSupabase();
      await supabase.auth.signOut();
    } catch {
      // ignore signout error
    }
    return;
  }
  try {
    await apiJson('/api/auth/logout', { method: 'POST' });
  } catch {
    // ignore network error on logout
  }
  saveToken('');
}

export async function getNetworkInfo() {
  if (getBackendMode() === 'static-cloud') {
    return {
      mode: 'static-cloud',
      urls: [
        {
          name: 'Theansea Cloud (4G/5G/Wi-Fi 24/7)',
          url: window.location.origin + window.location.pathname.replace(/index\.html$/, ''),
          isOnline: true
        }
      ]
    };
  }
  if (getBackendMode() === 'cloud') {
    return {
      mode: 'cloud',
      urls: [
        {
          name: 'Cloud Link (4G/5G/Wi-Fi គ្រប់ទីកន្លែង)',
          url: window.location.origin + window.location.pathname.replace(/index\.html$/, '')
        }
      ]
    };
  }
  const data = await apiJson('/api/network');
  return { mode: 'local', ...data };
}

/* ============================================================
 * Local Cache Helpers
 * ============================================================ */
function readCachedItems() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedItems(items) {
  try {
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota error
  }
}

function readCachedFolders() {
  try {
    const raw = localStorage.getItem(FOLDERS_CACHE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeCachedFolders(folders) {
  try {
    localStorage.setItem(FOLDERS_CACHE_KEY, JSON.stringify(Array.isArray(folders) ? folders : []));
  } catch {}
}

export async function triggerManualSync() {
  if (typeof manualRefreshHandler === 'function') {
    await manualRefreshHandler();
  }
}

/* ============================================================
 * Real-Time Items Sync (Cloud Supabase Realtime OR Local SSE)
 * ============================================================ */
export function subscribeItems(onUpdate, onStatus, onUnauthorized, onRemoteChange) {
  if (getBackendMode() === 'static-cloud') {
    return subscribeStaticCloudItems(onUpdate, onStatus, onUnauthorized, onRemoteChange);
  }
  if (getBackendMode() === 'cloud') {
    return subscribeCloudItems(onUpdate, onStatus, onUnauthorized, onRemoteChange);
  }
  return subscribeLocalItems(onUpdate, onStatus, onUnauthorized, onRemoteChange);
}

function subscribeStaticCloudItems(onUpdate, onStatus, onUnauthorized, onRemoteChange) {
  let closed = false;
  let pollTimer = null;
  let lastKnownMap = new Map();

  const cached = readCachedItems();
  const cachedFolders = readCachedFolders();
  if (cached) {
    for (const it of cached) lastKnownMap.set(it.id, `${it.version || 1}:${it.updatedAt || 0}`);
    onUpdate(cached, cachedFolders);
  }
  idbListKeys().then((keys) => {
    keys.forEach((k) => offlineSavedIds.add(k));
    notifyOfflineCacheChange();
  });

  async function fetchLatest() {
    if (closed) return;
    const pwd = getStaticCloudPassword();
    if (!pwd) {
      onUnauthorized?.();
      return;
    }
    try {
      const manifest = await fetchStaticCloudManifest(pwd, 6000);
      if (closed) return;
      const items = Array.isArray(manifest.items) ? manifest.items : [];
      const folders = Array.isArray(manifest.folders) ? manifest.folders : [];

      const hadBaseline = lastKnownMap.size > 0;
      let detectedChange = null;
      const nextMap = new Map();
      for (const it of items) {
        const sig = `${it.version || 1}:${it.updatedAt || 0}`;
        nextMap.set(it.id, sig);
        const prevSig = lastKnownMap.get(it.id);
        if (hadBaseline && prevSig !== sig) {
          evictItemBlobs(it.id);
          if (!detectedChange) {
            detectedChange = {
              reason: prevSig ? 'file_updated' : 'file_uploaded',
              item: it
            };
          }
        }
      }
      lastKnownMap = nextMap;

      writeCachedItems(items);
      writeCachedFolders(folders);
      onUpdate(items, folders);
      onStatus?.('synced');
      syncFilesToOfflineStorage(items);

      if (detectedChange) {
        onRemoteChange?.(detectedChange);
      }
    } catch (err) {
      if (closed) return;
      const msg = String(err?.message || '');
      if (msg.includes('ពាក្យសម្ងាត់មិនត្រឹមត្រូវ') || err?.code === 'VAULT_NOT_PUBLISHED') {
        saveStaticCloudSession('');
        activeCloudDataKey = null;
        activeCloudMeta = null;
        onUnauthorized?.();
        return;
      }
      onStatus?.('offline');
    }
  }

  manualRefreshHandler = () => {
    onStatus?.('syncing');
    return fetchLatest();
  };

  const handleResume = () => {
    if (document.visibilityState !== 'hidden') fetchLatest();
  };
  const handleOffline = () => onStatus?.('offline');

  window.addEventListener('online', handleResume);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('focus', handleResume);
  window.addEventListener('pageshow', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  pollTimer = setInterval(() => {
    if (!closed && document.visibilityState !== 'hidden') fetchLatest();
  }, 25000);

  fetchLatest();

  return () => {
    closed = true;
    manualRefreshHandler = null;
    clearInterval(pollTimer);
    window.removeEventListener('online', handleResume);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('focus', handleResume);
    window.removeEventListener('pageshow', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
  };
}

function subscribeLocalItems(onUpdate, onStatus, onUnauthorized, onRemoteChange) {
  let closed = false;
  let eventSource = null;
  let reconnectTimer = null;
  let pollTimer = null;
  let lastKnownMap = new Map();

  const cached = readCachedItems();
  const cachedFolders = readCachedFolders();
  if (cached) {
    for (const it of cached) lastKnownMap.set(it.id, `${it.version || 1}:${it.updatedAt || 0}`);
    onUpdate(cached, cachedFolders);
  }

  async function fetchLatest(remoteEvent = null) {
    if (closed) return;
    try {
      const resData = await apiJson('/api/items');
      const items = Array.isArray(resData.items) ? resData.items : [];
      const folders = Array.isArray(resData.folders) ? resData.folders : [];
      if (closed) return;

      // Detect newly added or updated items even if SSE missed while phone slept
      const hadBaseline = lastKnownMap.size > 0;
      let detectedChange = null;
      const nextMap = new Map();
      for (const it of items) {
        const sig = `${it.version || 1}:${it.updatedAt || 0}`;
        nextMap.set(it.id, sig);
        const prevSig = lastKnownMap.get(it.id);
        if (hadBaseline && prevSig !== sig && !isRecentOwnMutation(it.id)) {
          evictItemBlobs(it.id);
          if (!detectedChange) {
            detectedChange = {
              reason: prevSig ? 'file_updated' : 'file_uploaded',
              item: it
            };
          }
        }
      }
      lastKnownMap = nextMap;

      writeCachedItems(items);
      writeCachedFolders(folders);
      onUpdate(items, folders);
      onStatus?.('synced');

      // Background-save all files into phone IndexedDB so they work 100% offline!
      syncFilesToOfflineStorage(items);

      if (remoteEvent?.detail?.id && !isRecentOwnMutation(remoteEvent.detail.id)) {
        const matched = items.find((x) => x.id === remoteEvent.detail.id) || remoteEvent.detail;
        onRemoteChange?.({
          reason: remoteEvent.reason,
          item: matched
        });
      } else if (!remoteEvent && detectedChange) {
        onRemoteChange?.(detectedChange);
      }
    } catch (err) {
      if (closed) return;
      if (err.status === 401) {
        saveToken('');
        saveOfflineSessionMeta(null);
        onUnauthorized?.();
        return;
      }
      // Load offline keys so UI shows which files are available without Wi-Fi
      idbListKeys().then((keys) => {
        keys.forEach((k) => offlineSavedIds.add(k));
        notifyOfflineCacheChange();
      });
      onStatus?.('offline');
    }
  }

  manualRefreshHandler = () => {
    onStatus?.('syncing');
    return fetchLatest();
  };

  function connectEvents() {
    if (closed) return;
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }

    const token = getSavedToken();
    const url = token ? `/api/events?token=${encodeURIComponent(token)}` : '/api/events';
    eventSource = new EventSource(url);

    eventSource.onopen = () => {
      if (!closed) {
        onStatus?.('synced');
        fetchLatest();
      }
    };

    eventSource.onmessage = (event) => {
      if (closed) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'sync') {
          if (msg.detail?.id) evictItemBlobs(msg.detail.id);
          fetchLatest(msg);
        }
      } catch {
        // ignore heartbeat
      }
    };

    eventSource.onerror = () => {
      if (closed) return;
      onStatus?.(navigator.onLine ? 'syncing' : 'offline');
      eventSource?.close();
      eventSource = null;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectEvents, 2500);
    };
  }

  const handleOnline = () => {
    onStatus?.('syncing');
    fetchLatest();
    connectEvents();
  };
  const handleOffline = () => onStatus?.('offline');
  const handleResume = () => {
    if (document.visibilityState !== 'hidden') {
      fetchLatest();
      if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
        connectEvents();
      }
    }
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('focus', handleResume);
  window.addEventListener('pageshow', handleResume);
  document.addEventListener('visibilitychange', handleResume);

  // Lightweight fallback sync every 15s (keeps Home Screen PWAs fresh even if OS pauses SSE)
  pollTimer = setInterval(() => {
    if (!closed && document.visibilityState !== 'hidden') {
      fetchLatest();
    }
  }, 15000);

  fetchLatest();
  connectEvents();

  return () => {
    closed = true;
    manualRefreshHandler = null;
    clearTimeout(reconnectTimer);
    clearInterval(pollTimer);
    eventSource?.close();
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('focus', handleResume);
    window.removeEventListener('pageshow', handleResume);
    document.removeEventListener('visibilitychange', handleResume);
  };
}

function subscribeCloudItems(onUpdate, onStatus, onUnauthorized, onRemoteChange) {
  let closed = false;
  let channel = null;
  let supabaseRef = null;
  let currentItems = readCachedItems() || [];

  if (currentItems.length > 0) {
    onUpdate(currentItems);
  }

  async function fetchLatest() {
    if (closed) return;
    try {
      const supabase = await getSupabase();
      supabaseRef = supabase;
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session?.user) {
        onUnauthorized?.();
        return;
      }

      const { data, error } = await supabase
        .from('vault_items')
        .select('*')
        .order('updated_at', { ascending: false });

      if (error) throw error;
      if (closed) return;

      currentItems = (data || []).map(mapCloudRow);
      writeCachedItems(currentItems);
      onUpdate(currentItems);
      onStatus?.('synced');
    } catch (err) {
      if (closed) return;
      if (err?.status === 401 || err?.code === 'PGRST301') {
        onUnauthorized?.();
        return;
      }
      onStatus?.('offline');
    }
  }

  manualRefreshHandler = () => {
    onStatus?.('syncing');
    return fetchLatest();
  };

  async function setupRealtime() {
    try {
      const supabase = await getSupabase();
      supabaseRef = supabase;
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user || closed) return;

      channel = supabase
        .channel(`vault-items-${user.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'vault_items',
            filter: `user_id=eq.${user.id}`
          },
          (payload) => {
            if (closed) return;
            const eventType = payload.eventType;
            const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
            const mapped = row ? mapCloudRow(row) : null;

            if (mapped?.id) evictItemBlobs(mapped.id);

            if (eventType === 'INSERT' && mapped) {
              currentItems = [mapped, ...currentItems.filter((x) => x.id !== mapped.id)];
              writeCachedItems(currentItems);
              onUpdate(currentItems);
              if (!isRecentOwnMutation(mapped.id)) {
                onRemoteChange?.({ reason: 'file_uploaded', item: mapped });
              }
            } else if (eventType === 'UPDATE' && mapped) {
              currentItems = [mapped, ...currentItems.filter((x) => x.id !== mapped.id)]
                .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
              writeCachedItems(currentItems);
              onUpdate(currentItems);
              if (!isRecentOwnMutation(mapped.id)) {
                onRemoteChange?.({ reason: 'file_updated', item: mapped });
              }
            } else if (eventType === 'DELETE' && payload.old?.id) {
              currentItems = currentItems.filter((x) => x.id !== payload.old.id);
              writeCachedItems(currentItems);
              onUpdate(currentItems);
              if (!isRecentOwnMutation(payload.old.id)) {
                onRemoteChange?.({ reason: 'item_deleted', item: { id: payload.old.id } });
              }
            } else {
              fetchLatest();
            }
          }
        )
        .subscribe((status) => {
          if (closed) return;
          if (status === 'SUBSCRIBED') onStatus?.('synced');
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            onStatus?.(navigator.onLine ? 'syncing' : 'offline');
          }
        });
    } catch {
      onStatus?.('offline');
    }
  }

  const handleOnline = () => {
    onStatus?.('syncing');
    fetchLatest();
  };
  const handleOffline = () => onStatus?.('offline');
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') fetchLatest();
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  document.addEventListener('visibilitychange', handleVisibility);

  fetchLatest().then(() => {
    if (!closed) setupRealtime();
  });

  return () => {
    closed = true;
    manualRefreshHandler = null;
    if (channel && supabaseRef) {
      supabaseRef.removeChannel(channel);
    }
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}

/* ============================================================
 * Binary Framing Upload Helper (Local Mode)
 * ============================================================ */
function xhrSendFramed({ method, url, metaObj, file, onProgress }) {
  const metaBytes = new TextEncoder().encode(JSON.stringify(metaObj));
  const lenHeader = new ArrayBuffer(4);
  new DataView(lenHeader).setUint32(0, metaBytes.byteLength, false);
  const payload = new Blob([lenHeader, metaBytes, file]);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    xhr.withCredentials = true;
    const token = getSavedToken();
    if (token) xhr.setRequestHeader('X-Auth-Token', token);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        const pct = Math.min(98, Math.round((e.loaded / e.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        // ignore
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(data.item);
      } else {
        reject(new Error(data.error || `Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('មិនអាចផ្ទុកឯកសារឡើងបានទេ។ សូមពិនិត្យការភ្ជាប់បណ្ដាញ។'));
    xhr.send(payload);
  });
}

/* ============================================================
 * Direct XHR Upload to Supabase Storage (with Progress Bar)
 * ============================================================ */
async function uploadToCloudStorage({ storagePath, file, onProgress }) {
  const supabase = await getSupabase();
  const { data: sessionData, error } = await supabase.auth.getSession();
  if (error || !sessionData?.session?.access_token) {
    throw new Error('សូមចូលប្រើឡើងវិញជាមុនសិន។');
  }
  const accessToken = sessionData.session.access_token;
  const baseUrl = cloudConfig.supabaseUrl.trim().replace(/\/+$/, '');
  const uploadUrl = `${baseUrl}/storage/v1/object/${STORAGE_BUCKET}/${encodeStoragePath(storagePath)}`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', getSupabaseKey());
    xhr.setRequestHeader('x-upsert', 'true');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        const pct = Math.min(95, Math.round((e.loaded / e.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        let msg = `Cloud upload failed (${xhr.status})`;
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          msg = parsed.message || parsed.error || msg;
        } catch {
          // ignore
        }
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => reject(new Error('មិនអាចផ្ទុកឯកសារទៅ Cloud បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត។'));
    xhr.send(file);
  });
}

/* ============================================================
 * Folders CRUD (Admin Only)
 * ============================================================ */
export async function createFolder(name) {
  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះ Folder។');

  if (getBackendMode() === 'static-cloud') {
    const folders = [...(activeCloudMeta?.folders || readCachedFolders() || [])];
    if (folders.some((f) => f.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('មានឈ្មោះ Folder នេះរួចហើយ។');
    }
    const now = Date.now();
    const folder = { id: clientUuid(), name: cleanName, createdAt: now, updatedAt: now };
    folders.push(folder);
    const items = activeCloudMeta?.items || readCachedItems() || [];
    await commitStaticCloudManifests(items, undefined, folders);
    await triggerManualSync();
    return folder;
  }

  const res = await apiJson('/api/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: cleanName })
  });
  return res.folder;
}

export async function renameFolder(id, name) {
  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName) throw new Error('សូមបញ្ចូលឈ្មោះ Folder។');

  if (getBackendMode() === 'static-cloud') {
    const folders = [...(activeCloudMeta?.folders || readCachedFolders() || [])];
    const idx = folders.findIndex((f) => f.id === id);
    if (idx === -1) throw new Error('រកមិនឃើញ Folder នេះទេ។');
    if (folders.some((f, i) => i !== idx && f.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('មានឈ្មោះ Folder នេះរួចហើយ។');
    }
    folders[idx] = { ...folders[idx], name: cleanName, updatedAt: Date.now() };
    const items = activeCloudMeta?.items || readCachedItems() || [];
    await commitStaticCloudManifests(items, undefined, folders);
    await triggerManualSync();
    return folders[idx];
  }

  const res = await apiJson(`/api/folders/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: cleanName })
  });
  return res.folder;
}

export async function deleteFolder(id) {
  if (getBackendMode() === 'static-cloud') {
    const folders = (activeCloudMeta?.folders || readCachedFolders() || []).filter((f) => f.id !== id);
    const items = (activeCloudMeta?.items || readCachedItems() || []).map((it) =>
      it.folderId === id ? { ...it, folderId: null } : it
    );
    await commitStaticCloudManifests(items, undefined, folders);
    await triggerManualSync();
    return { ok: true };
  }

  await apiJson(`/api/folders/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  return { ok: true };
}

/* ============================================================
 * CRUD: Notes & Files (Upload + Update/Replace + Download + Delete)
 * ============================================================ */
export async function saveNote({ id = null, title, content, folderId = null }) {
  if (getBackendMode() === 'static-cloud') {
    const items = [...(activeCloudMeta?.items || readCachedItems() || [])];
    const now = Date.now();
    let savedItem;
    if (id) {
      const idx = items.findIndex((x) => x.id === id);
      if (idx === -1) throw new Error('រកមិនឃើញទិន្នន័យ។');
      savedItem = { ...items[idx], title, content, folderId: folderId || null, updatedAt: now };
      items[idx] = savedItem;
    } else {
      savedItem = { id: clientUuid(), type: 'note', title, content, folderId: folderId || null, version: 1, createdAt: now, updatedAt: now };
      items.unshift(savedItem);
    }
    await commitStaticCloudManifests(items);
    await triggerManualSync();
    return savedItem;
  }
  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) throw new Error('សូមចូលប្រើជាមុនសិន។');

    const nowIso = new Date().toISOString();
    if (id) {
      markOwnMutation(id);
      const { data, error } = await supabase
        .from('vault_items')
        .update({ title, content, updated_at: nowIso })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return mapCloudRow(data);
    }

    const newId = clientUuid();
    markOwnMutation(newId);
    const { data, error } = await supabase
      .from('vault_items')
      .insert({
        id: newId,
        user_id: user.id,
        type: 'note',
        title,
        content,
        version: 1,
        created_at: nowIso,
        updated_at: nowIso
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return mapCloudRow(data);
  }

  if (id) {
    markOwnMutation(id);
    const res = await apiJson(`/api/items/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, content, folderId: folderId || null })
    });
    return res.item;
  }
  const res = await apiJson('/api/items/note', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, content, folderId: folderId || null })
  });
  if (res.item?.id) markOwnMutation(res.item.id);
  return res.item;
}

export async function uploadFileItem({ file, title, content = '', folderId = null, onProgress }) {
  if (!file) throw new Error('សូមជ្រើសរើសឯកសារ');
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const maxMB = Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024));
    throw new Error(`ឯកសារធំពេក! ទំហំអតិបរមាគឺ ${maxMB} MB។`);
  }

  const thumbnail = file.type.startsWith('image/')
    ? await createImageThumbnail(file).catch(() => null)
    : null;

  if (getBackendMode() === 'static-cloud') {
    if (!activeCloudDataKey || activeCloudMeta?.role !== 'admin') {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិផ្ទុក File ឡើង។');
    }
    onProgress?.(20);
    const id = clientUuid();
    const encFile = `${id}_v1.enc`;
    const plainBuf = await file.arrayBuffer();
    const encBytes = await encryptFileBuffer(plainBuf, activeCloudDataKey);
    onProgress?.(55);
    await githubPutBytes(`vault/files/${encFile}`, encBytes, `Upload ${file.name}`);
    onProgress?.(85);

    const now = Date.now();
    const newItem = {
      id,
      type: 'file',
      title: (title || file.name).trim(),
      content: content.trim(),
      folderId: folderId || null,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      fileSize: file.size,
      encFile,
      thumbnail,
      version: 1,
      createdAt: now,
      updatedAt: now
    };
    const nextItems = [newItem, ...(activeCloudMeta.items || [])];
    await commitStaticCloudManifests(nextItems);
    blobCache.set(blobCacheKey(newItem), file);
    await idbPutFile({ id, sig: `1:${now}`, fileName: newItem.fileName, mimeType: newItem.mimeType, blob: file });
    onProgress?.(100);
    await triggerManualSync();
    return newItem;
  }

  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) throw new Error('សូមចូលប្រើជាមុនសិន។');

    const newId = clientUuid();
    const storagePath = `${user.id}/${newId}_v1`;
    markOwnMutation(newId);

    await uploadToCloudStorage({ storagePath, file, onProgress });

    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('vault_items')
      .insert({
        id: newId,
        user_id: user.id,
        type: 'file',
        title: (title || file.name).trim(),
        content: content.trim(),
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        file_size: file.size,
        storage_path: storagePath,
        thumbnail,
        version: 1,
        created_at: nowIso,
        updated_at: nowIso
      })
      .select()
      .single();

    if (error) {
      await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]).catch(() => {});
      throw new Error(error.message);
    }

    onProgress?.(100);
    const mapped = mapCloudRow(data);
    blobCache.set(blobCacheKey(mapped), file);
    return mapped;
  }

  const metaObj = {
    fileName: file.name,
    title: (title || file.name).trim(),
    content: content.trim(),
    folderId: folderId || null,
    mimeType: file.type || 'application/octet-stream',
    thumbnail
  };

  const item = await xhrSendFramed({
    method: 'POST',
    url: '/api/items/file',
    metaObj,
    file,
    onProgress
  });
  if (item?.id) {
    markOwnMutation(item.id);
    blobCache.set(blobCacheKey(item), file);
    idbPutFile({
      id: item.id,
      sig: `${item.version || 1}:${item.updatedAt || 0}`,
      fileName: item.fileName,
      mimeType: item.mimeType,
      blob: file
    }).catch(() => {});
  }
  return item;
}

export async function updateFileItem({ item, file = null, title, content = '', folderId = undefined, onProgress }) {
  if (!item?.id) throw new Error('រកមិនឃើញឯកសារ។');
  const nextFolderId = folderId !== undefined ? (folderId || null) : (item.folderId || null);

  // Metadata-only update (no replacement file selected)
  if (!file) {
    markOwnMutation(item.id);
    if (getBackendMode() === 'static-cloud') {
      const items = [...(activeCloudMeta?.items || readCachedItems() || [])];
      const idx = items.findIndex((x) => x.id === item.id);
      if (idx === -1) throw new Error('រកមិនឃើញឯកសារ។');
      const updated = { ...items[idx], title: title.trim(), content: content.trim(), folderId: nextFolderId, updatedAt: Date.now() };
      items[idx] = updated;
      await commitStaticCloudManifests(items);
      await triggerManualSync();
      return updated;
    }
    if (getBackendMode() === 'cloud') {
      const supabase = await getSupabase();
      const { data, error } = await supabase
        .from('vault_items')
        .update({
          title: title.trim(),
          content: content.trim(),
          updated_at: new Date().toISOString()
        })
        .eq('id', item.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return mapCloudRow(data);
    }
    const res = await apiJson(`/api/items/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title.trim(), content: content.trim(), folderId: nextFolderId })
    });
    return res.item;
  }

  // Full file replacement (Update to next version!)
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const maxMB = Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024));
    throw new Error(`ឯកសារធំពេក! ទំហំអតិបរមាគឺ ${maxMB} MB។`);
  }

  const thumbnail = file.type.startsWith('image/')
    ? await createImageThumbnail(file).catch(() => null)
    : null;

  markOwnMutation(item.id);
  evictItemBlobs(item.id);

  if (getBackendMode() === 'static-cloud') {
    if (!activeCloudDataKey || activeCloudMeta?.role !== 'admin') {
      throw new Error('មានតែ Admin ប៉ុណ្ណោះដែលមានសិទ្ធិ Update ឯកសារ។');
    }
    onProgress?.(20);
    const nextVersion = Number(item.version || 1) + 1;
    const prevEncFile = item.encFile || `${item.id}_v${item.version || 1}.enc`;
    const nextEncFile = `${item.id}_v${nextVersion}.enc`;
    const plainBuf = await file.arrayBuffer();
    const encBytes = await encryptFileBuffer(plainBuf, activeCloudDataKey);
    onProgress?.(55);
    await githubPutBytes(`vault/files/${nextEncFile}`, encBytes, `Update ${file.name} v${nextVersion}`);
    onProgress?.(80);

    const now = Date.now();
    const items = [...(activeCloudMeta.items || [])];
    const idx = items.findIndex((x) => x.id === item.id);
    const updated = {
      ...(idx !== -1 ? items[idx] : item),
      title: (title || file.name).trim(),
      content: content.trim(),
      folderId: nextFolderId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      fileSize: file.size,
      encFile: nextEncFile,
      thumbnail,
      version: nextVersion,
      updatedAt: now
    };
    if (idx !== -1) items[idx] = updated;
    else items.unshift(updated);

    await commitStaticCloudManifests(items);
    if (prevEncFile && prevEncFile !== nextEncFile) {
      githubDeleteFile(`vault/files/${prevEncFile}`, `Remove old ${prevEncFile}`).catch(() => {});
    }
    blobCache.set(blobCacheKey(updated), file);
    await idbPutFile({ id: updated.id, sig: `${nextVersion}:${now}`, fileName: updated.fileName, mimeType: updated.mimeType, blob: file });
    onProgress?.(100);
    await triggerManualSync();
    return updated;
  }

  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) throw new Error('សូមចូលប្រើជាមុនសិន។');

    const nextVersion = Number(item.version || 1) + 1;
    const nextStoragePath = `${user.id}/${item.id}_v${nextVersion}`;
    const prevStoragePath = item.storagePath || null;

    await uploadToCloudStorage({ storagePath: nextStoragePath, file, onProgress });

    const { data, error } = await supabase
      .from('vault_items')
      .update({
        title: (title || file.name).trim(),
        content: content.trim(),
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        file_size: file.size,
        storage_path: nextStoragePath,
        thumbnail,
        version: nextVersion,
        updated_at: new Date().toISOString()
      })
      .eq('id', item.id)
      .select()
      .single();

    if (error) {
      await supabase.storage.from(STORAGE_BUCKET).remove([nextStoragePath]).catch(() => {});
      throw new Error(error.message);
    }

    if (prevStoragePath && prevStoragePath !== nextStoragePath) {
      supabase.storage.from(STORAGE_BUCKET).remove([prevStoragePath]).catch(() => {});
    }

    onProgress?.(100);
    const mapped = mapCloudRow(data);
    blobCache.set(blobCacheKey(mapped), file);
    return mapped;
  }

  const metaObj = {
    fileName: file.name,
    title: (title || file.name).trim(),
    content: content.trim(),
    folderId: nextFolderId,
    mimeType: file.type || 'application/octet-stream',
    thumbnail
  };

  const updated = await xhrSendFramed({
    method: 'PUT',
    url: `/api/items/${encodeURIComponent(item.id)}/file`,
    metaObj,
    file,
    onProgress
  });
  if (updated?.id) {
    blobCache.set(blobCacheKey(updated), file);
    idbPutFile({
      id: updated.id,
      sig: `${updated.version || 1}:${updated.updatedAt || 0}`,
      fileName: updated.fileName,
      mimeType: updated.mimeType,
      blob: file
    }).catch(() => {});
  }
  return updated;
}

export async function getFileBlob(item) {
  const key = blobCacheKey(item);
  if (blobCache.has(key)) {
    return blobCache.get(key);
  }

  const expectedSig = `${item.version || 1}:${item.updatedAt || 0}`;
  const stored = await idbGetFile(item.id);
  if (stored && stored.sig === expectedSig && stored.blob) {
    blobCache.set(key, stored.blob);
    offlineSavedIds.add(item.id);
    return stored.blob;
  }

  if (getBackendMode() === 'static-cloud') {
    if (!activeCloudDataKey) {
      const pwd = getStaticCloudPassword();
      if (pwd) {
        await fetchStaticCloudManifest(pwd, 6000).catch(() => {});
      }
    }
    if (!activeCloudDataKey) {
      if (stored?.blob) return stored.blob;
      throw new Error('មិនអាចទាញយក File បានពេលគ្មានអ៊ីនធឺណិត (សូមភ្ជាប់អ៊ីនធឺណិតម្ដងសិន)។');
    }
    const encFile = item.encFile || `${item.id}_v${item.version || 1}.enc`;
    const encUrl = `./vault/files/${encodeURIComponent(encFile)}?v=${item.version || 1}&t=${item.updatedAt || 0}`;
    try {
      const res = await fetch(encUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`មិនអាចទាញ File ពី Cloud បានទេ (${res.status})`);
      const encBuf = await res.arrayBuffer();
      const blob = await decryptFileBuffer(encBuf, activeCloudDataKey, item.mimeType);
      blobCache.set(key, blob);
      await idbPutFile({ id: item.id, sig: expectedSig, fileName: item.fileName, mimeType: item.mimeType, blob });
      return blob;
    } catch (err) {
      if (stored?.blob) {
        blobCache.set(key, stored.blob);
        return stored.blob;
      }
      throw new Error('មិនអាចទាញយក File បានពេលគ្មានអ៊ីនធឺណិត (File នេះមិនទាន់បាន Sync ចូលទូរសព្ទទេ)។');
    }
  }

  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) throw new Error('សូមចូលប្រើឡើងវិញ។');
    if (!item.storagePath) throw new Error('រកមិនឃើញទីតាំងឯកសារលើ Cloud ទេ។');

    const baseUrl = cloudConfig.supabaseUrl.trim().replace(/\/+$/, '');
    const downloadUrl = `${baseUrl}/storage/v1/object/${STORAGE_BUCKET}/${encodeStoragePath(item.storagePath)}`;
    try {
      const res = await fetch(downloadUrl, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: getSupabaseKey()
        }
      });
      if (!res.ok) {
        throw new Error('មិនអាចទាញយកឯកសារពី Cloud បានទេ។');
      }
      const blob = await res.blob();
      blobCache.set(key, blob);
      await idbPutFile({ id: item.id, sig: expectedSig, fileName: item.fileName, mimeType: item.mimeType, blob });
      return blob;
    } catch (err) {
      if (stored?.blob) return stored.blob;
      throw err;
    }
  }

  const token = getSavedToken();
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  params.set('v', String(item.version || 1));
  params.set('t', String(item.updatedAt || 0));
  const url = `/api/files/${encodeURIComponent(item.id)}?${params.toString()}`;
  try {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: authHeaders()
    });
    if (!res.ok) {
      throw new Error('មិនអាចទាញយកឯកសារបានទេ។');
    }
    const blob = await res.blob();
    blobCache.set(key, blob);
    await idbPutFile({
      id: item.id,
      sig: expectedSig,
      fileName: item.fileName,
      mimeType: item.mimeType,
      blob
    });
    return blob;
  } catch (err) {
    // If Wi-Fi is OFF, fall back to saved copy in phone IndexedDB!
    if (stored?.blob) {
      blobCache.set(key, stored.blob);
      return stored.blob;
    }
    throw new Error('មិនអាចទាញយក File បានពេលគ្មាន Wi-Fi (File នេះមិនទាន់បាន Sync ចូលទូរសព្ទទេ)។');
  }
}

export async function deleteItem(item) {
  evictItemBlobs(item.id);
  await idbDeleteFile(item.id).catch(() => {});
  markOwnMutation(item.id);

  if (getBackendMode() === 'static-cloud') {
    const items = (activeCloudMeta?.items || readCachedItems() || []).filter((x) => x.id !== item.id);
    await commitStaticCloudManifests(items);
    if (item.type === 'file') {
      const encFile = item.encFile || `${item.id}_v${item.version || 1}.enc`;
      githubDeleteFile(`vault/files/${encFile}`, `Delete ${item.fileName || item.id}`).catch(() => {});
    }
    await triggerManualSync();
    return;
  }

  if (getBackendMode() === 'cloud') {
    const supabase = await getSupabase();
    const { error } = await supabase.from('vault_items').delete().eq('id', item.id);
    if (error) throw new Error(error.message);
    if (item.storagePath) {
      supabase.storage.from(STORAGE_BUCKET).remove([item.storagePath]).catch(() => {});
    }
    return;
  }

  await apiJson(`/api/items/${encodeURIComponent(item.id)}`, {
    method: 'DELETE'
  });
}

/* ============================================================
 * Image Thumbnail Helper
 * ============================================================ */
function createImageThumbnail(file, maxSize = 320) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxSize || height > maxSize) {
          if (width >= height) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          } else {
            width = Math.round((width * maxSize) / height);
            height = maxSize;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
