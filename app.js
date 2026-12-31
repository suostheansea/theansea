import {
  MAX_FILE_SIZE_BYTES,
  getBackendMode,
  getAuthStatus,
  getSavedOfflineSession,
  subscribeAuthState,
  setupPassword,
  login,
  cloudSignIn,
  cloudSignUp,
  changePassword,
  setViewerPassword,
  getCloudPublishStatus,
  triggerCloudPublish,
  saveCloudAdminToken,
  hasCloudAdminToken,
  logout,
  getNetworkInfo,
  triggerManualSync,
  subscribeItems,
  createFolder,
  renameFolder,
  deleteFolder,
  saveNote,
  uploadFileItem,
  updateFileItem,
  getFileBlob,
  deleteItem,
  getOfflineSavedIds,
  onOfflineCacheChange
} from './db.js';
import { renderQrSvg } from './qrcode.js';

const $ = (id) => document.getElementById(id);

/* ============================================================
 * Uniform Monochrome SVG Icon Library (Zero Emojis)
 * ============================================================ */
const ICONS = {
  sun: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
  moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  folder: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  folderSm: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  grid: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  inbox: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
  note: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
  download: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  upload: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
  edit: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  trash: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  copy: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  eye: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  checkCircle: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  chevronRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>'
};

/* ============================================================
 * DOM References
 * ============================================================ */
const bootSplash = $('boot-splash');
const authView = $('auth-view');
const appView = $('app-view');
const authModePill = $('auth-mode-pill');
const authHeading = $('auth-heading');
const authSubheading = $('auth-subheading');
const cloudAuthTabs = $('cloud-auth-tabs');
const cloudTabLogin = $('cloud-tab-login');
const cloudTabRegister = $('cloud-tab-register');
const authForm = $('auth-form');
const authEmailField = $('auth-email-field');
const authEmail = $('auth-email');
const authPasswordLabel = $('auth-password-label');
const authPassword = $('auth-password');
const confirmPasswordField = $('confirm-password-field');
const authPasswordConfirm = $('auth-password-confirm');
const togglePasswordBtn = $('toggle-password');
const authInfo = $('auth-info');
const authError = $('auth-error');
const authSubmitBtn = $('auth-submit-btn');
const authHint = $('auth-hint');

const headerViewTitle = $('header-view-title');
const roleBadge = $('role-badge');
const syncBadge = $('sync-badge');
const syncText = $('sync-text');

// Desktop Sidebar
const sidebarRoleBadge = $('sidebar-role-badge');
const sidebarSyncBadge = $('sidebar-sync-badge');
const sidebarSyncText = $('sidebar-sync-text');
const sidebarCtaWrap = $('sidebar-cta-wrap');
const btnSidebarAdd = $('btn-sidebar-add');
const sidebarLocationBtns = document.querySelectorAll('[data-side-filter]');
const sideCountAll = $('side-count-all');
const sideCountFile = $('side-count-file');
const sideCountNote = $('side-count-note');
const btnSidebarNewFolder = $('btn-sidebar-new-folder');
const sidebarFoldersNav = $('sidebar-folders-nav');
const btnSidebarConnect = $('btn-sidebar-connect');
const btnSidebarTheme = $('btn-sidebar-theme');
const sidebarThemeIcon = $('sidebar-theme-icon');
const sidebarThemeLabel = $('sidebar-theme-label');
const btnSidebarSettings = $('btn-sidebar-settings');

// Theme Controls
const btnThemeQuick = $('btn-theme-quick');
const btnThemeAuth = $('btn-theme-auth');
const themeAuthIcon = $('theme-auth-icon');
const themeQuickIcon = $('theme-quick-icon');
const themeQuickLock = $('theme-quick-lock');
const btnThemeLight = $('btn-theme-light');
const btnThemeDark = $('btn-theme-dark');
const toggleThemeLock = $('toggle-theme-lock');
const themeStatusBadge = $('theme-status-badge');
const themeLockDesc = $('theme-lock-desc');

// Header & Mobile Navigation
const btnManualSync = $('btn-manual-sync');
const btnInstallPwa = $('btn-install-pwa');
const btnInstallAuth = $('btn-install-auth');
const btnConnectPhones = $('btn-connect-phones');
const btnFabAdd = $('btn-fab-add');
const liveUpdateBanner = $('live-update-banner');
const liveBannerText = $('live-banner-text');
const btnDismissBanner = $('btn-dismiss-banner');

const filesViewSection = $('files-view-section');
const foldersViewSection = $('folders-view-section');
const foldersDirectoryList = $('folders-directory-list');
const btnDirNewFolder = $('btn-dir-new-folder');
const tabFiles = $('tab-files');
const tabFolders = $('tab-folders');
const tabSettings = $('tab-settings');

const searchInput = $('search-input');
const btnClearSearch = $('btn-clear-search');
const filterPills = document.querySelectorAll('.pill');
const itemCount = $('item-count');
const foldersStrip = $('folders-strip');
const btnNewFolder = $('btn-new-folder');
const activeFolderBar = $('active-folder-bar');
const activeFolderName = $('active-folder-name');
const activeFolderActions = $('active-folder-actions');
const btnRenameFolder = $('btn-rename-folder');
const btnDeleteFolder = $('btn-delete-folder');
const itemsContainer = $('items-container');
const emptyState = $('empty-state');
const emptyTitle = $('empty-title');
const emptySubtitle = $('empty-subtitle');

// Connect Modal (QR)
const qrNetworkTabs = $('qr-network-tabs');
const qrCodeBox = $('qr-code-box');
const qrUrlText = $('qr-url-text');
const btnCopyUrl = $('btn-copy-url');
const connectViewerCallout = $('connect-viewer-callout');
const connectViewerStatus = $('connect-viewer-status');
const connectViewerDesc = $('connect-viewer-desc');
const btnOpenViewerSettings = $('btn-open-viewer-settings');
const connectStepsList = $('connect-steps-list');

// Item Modal
const itemModalTitle = $('item-modal-title');
const itemTypeTabs = $('item-type-tabs');
const typeTabFile = $('type-tab-file');
const typeTabNote = $('type-tab-note');
const itemForm = $('item-form');
const currentFileInfo = $('current-file-info');
const currentFileName = $('current-file-name');
const currentFileMeta = $('current-file-meta');
const filePickerGroup = $('file-picker-group');
const filePickerLabel = $('file-picker-label');
const fileDropzone = $('file-dropzone');
const dropzoneMainText = $('dropzone-main-text');
const fileInput = $('item-file-input');
const fileDropzoneEmpty = $('file-dropzone-empty');
const fileSelectedPreview = $('file-selected-preview');
const fileSelectedThumb = $('file-selected-thumb');
const fileSelectedName = $('file-selected-name');
const fileSelectedSize = $('file-selected-size');
const fileLimitHint = $('file-limit-hint');
const itemTitleLabel = $('item-title-label');
const itemTitleInput = $('item-title');
const itemFolderSelect = $('item-folder');
const itemContentLabel = $('item-content-label');
const itemContentInput = $('item-content');
const uploadProgressWrap = $('upload-progress-wrap');
const uploadProgressText = $('upload-progress-text');
const uploadProgressPct = $('upload-progress-pct');
const uploadProgressBar = $('upload-progress-bar');
const itemFormError = $('item-form-error');
const itemSaveBtn = $('item-save-btn');

// Preview Modal
const previewTitle = $('preview-title');
const previewMeta = $('preview-meta');
const previewBody = $('preview-body');
const previewBtnCopy = $('preview-btn-copy');
const previewBtnDownload = $('preview-btn-download');
const previewBtnEdit = $('preview-btn-edit');

// Account / Settings
const settingsRoleText = $('settings-role-text');
const settingsModeText = $('settings-mode-text');
const settingsEmailRow = $('settings-email-row');
const settingsEmailText = $('settings-email-text');
const viewerSettingsSection = $('viewer-settings-section');
const viewerPwdStatus = $('viewer-pwd-status');
const viewerPasswordForm = $('viewer-password-form');
const vpNew = $('vp-new');
const vpError = $('vp-error');
const vpSubmitBtn = $('vp-submit-btn');
const vpDisableBtn = $('vp-disable-btn');
const changePasswordForm = $('change-password-form');
const cpCurrentField = $('cp-current-field');
const cpCurrent = $('cp-current');
const cpNew = $('cp-new');
const cpError = $('cp-error');
const cpSubmitBtn = $('cp-submit-btn');

// Install to Phone Screen Modal
const installNativeBox = $('install-native-box');
const btnInstallNative = $('btn-install-native');
const installInAppWarn = $('install-inapp-warn');
const installGuideIos = $('install-guide-ios');
const installGuideAndroid = $('install-guide-android');
const iosHttpsSetupBox = $('ios-https-setup-box');
const iosHttpsReadyBox = $('ios-https-ready-box');
const btnOpenLocalHttps = $('btn-open-local-https');

// Folder Modal
const folderModalTitle = $('folder-modal-title');
const folderForm = $('folder-form');
const folderNameInput = $('folder-name-input');
const folderFormError = $('folder-form-error');
const folderSaveBtn = $('folder-save-btn');

// Confirm Delete
const confirmMessage = $('confirm-message');
const btnConfirmDelete = $('btn-confirm-delete');

const toastEl = $('toast');

/* ============================================================
 * Application State
 * ============================================================ */
const backendMode = getBackendMode(); // 'cloud' | 'static-cloud' | 'local'
let isInitialized = false;
let isAuthenticatedState = false;
let currentRole = 'admin'; // 'admin' | 'viewer'
let hasViewerPassword = false;
let cloudAuthMode = 'login'; // 'login' | 'register'
let currentUserEmail = '';
let postLoginRoute = '/files';
let unsubscribeAuth = null;

const THEME_STORAGE_KEY = 'theansea_theme_v1';
const THEME_LOCK_KEY = 'theansea_theme_lock_v1';

let currentTheme = 'light';
let isThemeLocked = false;
let themeTransitionTimer = null;
let toastHideTimer = null;
const modalCloseTimers = new Map();

function replayAnim(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function loadThemeState() {
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    currentTheme = savedTheme === 'dark' ? 'dark' : 'light';
    const savedLock = localStorage.getItem(THEME_LOCK_KEY);
    isThemeLocked = savedLock === '1';
  } catch {
    currentTheme = 'light';
    isThemeLocked = false;
  }
  applyThemeUi();
}

function saveThemeState() {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
    localStorage.setItem(THEME_LOCK_KEY, isThemeLocked ? '1' : '0');
  } catch {}
}

function applyThemeUi() {
  document.documentElement.setAttribute('data-theme', currentTheme);
  const metaTheme = $('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute('content', currentTheme === 'dark' ? '#000000' : '#f5f5f7');
  }
  const iconSvg = currentTheme === 'dark' ? ICONS.moon : ICONS.sun;
  if (themeQuickIcon) themeQuickIcon.innerHTML = iconSvg;
  if (themeAuthIcon) themeAuthIcon.innerHTML = iconSvg;
  if (sidebarThemeIcon) sidebarThemeIcon.innerHTML = iconSvg;
  if (sidebarThemeLabel) {
    const label = currentTheme === 'dark' ? 'ផ្ទៃ ខ្មៅ' : 'ផ្ទៃ ស';
    sidebarThemeLabel.textContent = isThemeLocked ? `${label} (Lock)` : label;
  }
  if (themeQuickLock) {
    themeQuickLock.classList.toggle('hidden', !isThemeLocked);
  }
  if (btnThemeLight && btnThemeDark) {
    btnThemeLight.classList.toggle('active', currentTheme === 'light');
    btnThemeDark.classList.toggle('active', currentTheme === 'dark');
    btnThemeLight.disabled = isThemeLocked;
    btnThemeDark.disabled = isThemeLocked;
  }
  if (toggleThemeLock) {
    toggleThemeLock.checked = isThemeLocked;
  }
  if (themeStatusBadge) {
    const label = currentTheme === 'dark' ? 'ផ្ទៃ ខ្មៅ' : 'ផ្ទៃ ស';
    themeStatusBadge.textContent = isThemeLocked ? `${label} • Lock` : label;
  }
  if (themeLockDesc) {
    themeLockDesc.textContent = isThemeLocked
      ? 'បាន Lock — ផ្ទៃខាងក្រោយមិនប្រែចុះឡើងទេ (បិទ Lock បើចង់ប្តូរពណ៌)'
      : 'ដោះ Lock រួច — អាចចុចប្តូរ ស ឬ ខ្មៅ បាន រួចបើក Lock វិញ';
  }
}

function setThemeChoice(nextTheme) {
  if (isThemeLocked) {
    showToast('ផ្ទៃខាងក្រោយត្រូវបាន Lock — សូមបិទ Lock ក្នុងការកំណត់ជាមុនសិន។');
    return;
  }
  document.documentElement.classList.add('theme-transitioning');
  clearTimeout(themeTransitionTimer);
  themeTransitionTimer = setTimeout(() => {
    document.documentElement.classList.remove('theme-transitioning');
  }, 270);

  currentTheme = nextTheme === 'dark' ? 'dark' : 'light';
  saveThemeState();
  applyThemeUi();
  replayAnim(themeQuickIcon, 'theme-icon-swap');
  replayAnim(themeAuthIcon, 'theme-icon-swap');
  replayAnim(sidebarThemeIcon, 'theme-icon-swap');
  showToast(currentTheme === 'dark' ? 'បានប្តូរទៅ ផ្ទៃ ខ្មៅ' : 'បានប្តូរទៅ ផ្ទៃ ស');
}

function isAdminUser() {
  return currentRole === 'admin';
}

let allItems = [];
let allFolders = [];
let currentFolderId = 'all'; // 'all' | '__none__' | <folderId>
let editingFolder = null;
let currentFilter = 'all';
let activeMobileTab = 'files'; // 'files' | 'folders'
let searchQuery = '';
let unsubscribeItems = null;
let offlineSavedIds = getOfflineSavedIds();
const recentlyUpdatedIds = new Map(); // id -> expire timestamp

let modalMode = 'file';
let editingItem = null;
let selectedFile = null;
let selectedFileThumbUrl = null;
let activePreviewItem = null;
let activePreviewObjectUrl = null;
let pendingDeleteItem = null;
let deferredInstallPrompt = null;
let toastTimer = null;
let activeQrUrl = '';
let connectPollTimer = null;

const PROTECTED_ROUTES = new Set(['/files', '/connect', '/settings']);
const PUBLIC_ROUTES = new Set(['/login', '/register']);

function getCurrentRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function navigateTo(route, replace = false) {
  const normalized = route.startsWith('/') ? route : `/${route}`;
  const targetHash = `#${normalized}`;
  if (window.location.hash === targetHash) {
    applyRoute(normalized);
    return;
  }
  if (replace) {
    window.history.replaceState(null, '', targetHash);
    applyRoute(normalized);
  } else {
    window.location.hash = targetHash;
  }
}

function applyRoute(route = getCurrentRoute()) {
  if (!isAuthenticatedState) {
    if (PROTECTED_ROUTES.has(route)) {
      postLoginRoute = route;
      navigateTo('/login', true);
      return;
    }
    if (route === '/register' && backendMode === 'cloud') {
      cloudAuthMode = 'register';
    } else {
      cloudAuthMode = 'login';
    }
    configureAuthView(isInitialized);
    showAuthView();
    if (!PUBLIC_ROUTES.has(route)) {
      window.history.replaceState(null, '', '#/login');
    }
    return;
  }

  if (PUBLIC_ROUTES.has(route) || route === '/') {
    navigateTo('/files', true);
    return;
  }

  if (appView.classList.contains('hidden')) {
    enterApp();
  }

  if (route === '/connect') {
    if (isAdminUser()) openConnectModal();
    else navigateTo('/files', true);
  } else if (route === '/settings') {
    openSettingsModal();
  }
}

/* ============================================================
 * Mobile Tab & View Title Helpers
 * ============================================================ */
function updateHeaderViewTitle() {
  if (!headerViewTitle) return;
  let nextTitle = 'Theansea';
  if (activeMobileTab === 'folders') {
    nextTitle = 'ថតឯកសារ';
  } else if (currentFolderId === '__none__') {
    nextTitle = 'គ្មាន Folder';
  } else if (currentFolderId !== 'all') {
    const f = allFolders.find((x) => x.id === currentFolderId);
    if (f) nextTitle = f.name;
  }
  if (headerViewTitle.textContent !== nextTitle) {
    headerViewTitle.textContent = nextTitle;
    replayAnim(headerViewTitle, 'title-swap');
  }
}

function setMobileTab(tab) {
  const nextTab = tab === 'folders' ? 'folders' : 'files';
  const changed = activeMobileTab !== nextTab;
  activeMobileTab = nextTab;
  filesViewSection?.classList.toggle('hidden', activeMobileTab !== 'files');
  foldersViewSection?.classList.toggle('hidden', activeMobileTab !== 'folders');
  tabFiles?.classList.toggle('active', activeMobileTab === 'files');
  tabFolders?.classList.toggle('active', activeMobileTab === 'folders');
  if (changed) {
    replayAnim(activeMobileTab === 'folders' ? foldersViewSection : filesViewSection, 'view-enter');
  }
  updateHeaderViewTitle();
}

function setFilterChoice(nextFilter, resetFolder = false) {
  currentFilter = nextFilter;
  if (resetFolder) currentFolderId = 'all';
  filterPills.forEach((p) => p.classList.toggle('active', p.dataset.filter === currentFilter));
  sidebarLocationBtns.forEach((b) => {
    const isActive = b.dataset.sideFilter === currentFilter && currentFolderId === 'all';
    b.classList.toggle('active', isActive);
  });
  setMobileTab('files');
  renderFolders();
  renderItems();
}

/* ============================================================
 * Bootstrap
 * ============================================================ */
async function init() {
  loadThemeState();
  registerServiceWorker();
  setupInstallPrompt();
  bindEvents();

  window.addEventListener('hashchange', () => applyRoute(getCurrentRoute()));
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 860 && activeMobileTab === 'folders') {
      setMobileTab('files');
    }
  });

  onOfflineCacheChange((ids) => {
    offlineSavedIds = ids;
    if (isAuthenticatedState && allItems.length > 0) renderItems();
  });

  unsubscribeAuth = subscribeAuthState(({ event, authenticated, email }) => {
    currentUserEmail = email || '';
    if (event === 'SIGNED_OUT' || !authenticated) {
      if (isAuthenticatedState) {
        isAuthenticatedState = false;
        leaveApp();
        navigateTo('/login', true);
      }
    } else if (authenticated && !isAuthenticatedState) {
      isAuthenticatedState = true;
      enterApp();
      navigateTo(postLoginRoute || '/files', true);
    }
  });

  const maxMB = Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024));
  fileLimitHint.textContent = `PDF, Word, Excel, ZIP, រូបភាព ។ល។ (រហូតដល់ ${maxMB}MB)`;

  await refreshAuthScreen();
}

async function refreshAuthScreen() {
  if (backendMode === 'local' || backendMode === 'static-cloud') {
    const saved = getSavedOfflineSession();
    if (saved) {
      isInitialized = true;
      isAuthenticatedState = true;
      currentRole = saved.role || 'viewer';
      hasViewerPassword = Boolean(saved.hasViewerPassword);
      enterApp();
      const cur = getCurrentRoute();
      navigateTo(PROTECTED_ROUTES.has(cur) ? cur : '/files', true);
    }
  }

  try {
    const status = await getAuthStatus();
    isInitialized = Boolean(status.initialized);
    isAuthenticatedState = Boolean(status.authenticated);
    currentRole = status.role || 'admin';
    hasViewerPassword = Boolean(status.hasViewerPassword);
    currentUserEmail = status.email || '';
    if (isAuthenticatedState) {
      if (appView.classList.contains('hidden')) {
        enterApp();
      } else {
        applyRoleUi();
      }
      const cur = getCurrentRoute();
      navigateTo(PROTECTED_ROUTES.has(cur) ? cur : '/files', true);
    } else {
      if (!appView.classList.contains('hidden')) {
        leaveApp();
      }
      applyRoute(getCurrentRoute());
    }
  } catch (err) {
    if (isAuthenticatedState && !appView.classList.contains('hidden')) {
      setSyncBadge('offline');
      return;
    }
    isAuthenticatedState = false;
    configureAuthView(true);
    showAuthView();
    showError(
      authError,
      backendMode === 'cloud'
        ? (err?.message || 'មិនអាចភ្ជាប់ទៅ Cloud បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ឬ cloud-config.js។')
        : 'មិនអាចភ្ជាប់ទៅ Server បានទេ។ សូមភ្ជាប់ Wi-Fi ដូចគ្នា ដើម្បីចូលប្រើលើកដំបូង។'
    );
  }
}

function configureAuthView(initialized) {
  hideError(authError);
  hideInfo(authInfo);
  authPassword.value = '';
  authPasswordConfirm.value = '';

  if (backendMode === 'cloud') {
    authModePill.textContent = 'Cloud Sync • 4G/5G/Wi-Fi';
    authModePill.classList.add('is-cloud');
    cloudAuthTabs.classList.remove('hidden');
    authEmailField.classList.remove('hidden');
    authEmail.required = true;
    authPassword.minLength = 6;
    authPasswordConfirm.minLength = 6;

    const isReg = cloudAuthMode === 'register';
    cloudTabLogin.classList.toggle('active', !isReg);
    cloudTabRegister.classList.toggle('active', isReg);

    authHeading.textContent = isReg ? 'បង្កើតគណនី Theansea ថ្មី' : 'Theansea';
    authSubheading.textContent = 'ផ្ទុក និង Update File • ទូរសព្ទផ្សេងទាញយកបានភ្លាមៗ';
    authPasswordLabel.textContent = 'ពាក្យសម្ងាត់ (យ៉ាងតិច ៦ តួអក្សរ)';
    authPassword.placeholder = 'យ៉ាងតិច ៦ តួអក្សរ';
    authPassword.autocomplete = isReg ? 'new-password' : 'current-password';
    confirmPasswordField.classList.toggle('hidden', !isReg);
    authPasswordConfirm.required = isReg;
    authSubmitBtn.textContent = isReg ? 'បង្កើតគណនី' : 'ចូលប្រើ Cloud';
    authHint.textContent = 'ប្រើអ៊ីមែល និងពាក្យសម្ងាត់ដូចគ្នាលើទូរសព្ទផ្សេងទៀត ដើម្បីទាញយក File ដែលបាន Update។';
    return;
  }

  if (backendMode === 'static-cloud') {
    authModePill.textContent = 'Theansea Cloud • 4G/5G & Offline';
    authModePill.classList.add('is-cloud');
    cloudAuthTabs.classList.add('hidden');
    authEmailField.classList.add('hidden');
    authEmail.required = false;
    confirmPasswordField.classList.add('hidden');
    authPasswordConfirm.required = false;
    authPassword.minLength = 4;
    authHeading.textContent = 'Theansea';
    authSubheading.textContent = 'ឃ្លាំងឯកសារផ្ទាល់ខ្លួន • មើល និងទាញយកបានគ្រប់ទីកន្លែង';
    authPasswordLabel.textContent = 'ពាក្យសម្ងាត់ (Admin ឬ អ្នកទាញយក)';
    authPassword.placeholder = 'បញ្ចូលពាក្យសម្ងាត់ Admin ឬ អ្នកទាញយក';
    authPassword.autocomplete = 'current-password';
    authSubmitBtn.textContent = 'ចូលប្រើ Theansea';
    authHint.textContent = 'បញ្ចូលពាក្យសម្ងាត់ Admin ដើម្បីចូលធ្វើ Admin ឬពាក្យសម្ងាត់អ្នកទាញយក ដើម្បីមើល និងទាញយក (Offline 100%)។';
    return;
  }

  // Local Server Mode
  authModePill.textContent = 'Local Mode • Wi-Fi / PC';
  authModePill.classList.remove('is-cloud');
  cloudAuthTabs.classList.add('hidden');
  authEmailField.classList.add('hidden');
  authEmail.required = false;
  authPassword.minLength = 4;
  authPasswordConfirm.minLength = 4;

  if (!initialized) {
    authHeading.textContent = 'កំណត់ពាក្យសម្ងាត់ផ្ទាល់ខ្លួន';
    authSubheading.textContent = 'បង្កើតពាក្យសម្ងាត់ម្ដង រួចប្រើដូចគ្នាលើគ្រប់ទូរសព្ទ';
    authPasswordLabel.textContent = 'បង្កើតពាក្យសម្ងាត់ (ឬ PIN)';
    authPassword.placeholder = 'យ៉ាងតិច ៤ តួអក្សរ (ឧ. 1234)';
    authPassword.autocomplete = 'new-password';
    confirmPasswordField.classList.remove('hidden');
    authPasswordConfirm.required = true;
    authSubmitBtn.textContent = 'ចាប់ផ្ដើមប្រើប្រាស់';
    authHint.textContent = 'បង្កើតពាក្យសម្ងាត់ Admin ដើម្បីគ្រប់គ្រងឯកសារ និងថតឯកសាររបស់អ្នក។';
  } else {
    authHeading.textContent = 'Theansea';
    authSubheading.textContent = 'ផ្ទុក និង Update File • Sync ភ្លាមៗទៅទូរសព្ទផ្សេង';
    authPasswordLabel.textContent = 'ពាក្យសម្ងាត់ (Password ឬ PIN)';
    authPassword.placeholder = 'បញ្ចូលពាក្យសម្ងាត់របស់អ្នក';
    authPassword.autocomplete = 'current-password';
    confirmPasswordField.classList.add('hidden');
    authPasswordConfirm.required = false;
    authSubmitBtn.textContent = 'ចូលប្រើ';
    authHint.textContent = 'បញ្ចូលពាក្យសម្ងាត់ Admin (សិទ្ធិពេញ) ឬ ពាក្យសម្ងាត់អ្នកទាញយក (មើល & ទាញយកតែប៉ុណ្ណោះ)។';
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloaded) {
        reloaded = true;
        window.location.reload();
      }
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    });
  }
}

function isRunningStandalone() {
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function setupInstallPrompt() {
  if (isRunningStandalone()) {
    btnInstallPwa.classList.add('hidden');
    btnInstallAuth?.classList.add('hidden');
  } else {
    btnInstallPwa.classList.remove('hidden');
    btnInstallAuth?.classList.remove('hidden');
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!isRunningStandalone()) {
      btnInstallPwa.classList.remove('hidden');
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    btnInstallPwa.classList.add('hidden');
    closeModal('install-modal');
    showToast('បានដាក់កម្មវិធីលើអេក្រង់ទូរសព្ទរួចរាល់');
  });
}

function openInstallModal() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isInApp = /FBAN|FBAV|Instagram|Telegram|Line|Messenger/i.test(ua);

  installNativeBox.classList.toggle('hidden', !deferredInstallPrompt);
  installInAppWarn.classList.toggle('hidden', !isInApp);

  const isHttpsNow = window.location.protocol === 'https:';
  if (iosHttpsSetupBox && iosHttpsReadyBox) {
    iosHttpsSetupBox.classList.toggle('hidden', isHttpsNow);
    iosHttpsReadyBox.classList.toggle('hidden', !isHttpsNow);
    if (!isHttpsNow && btnOpenLocalHttps) {
      const host = window.location.hostname;
      btnOpenLocalHttps.href = `https://${host}:3443`;
    }
  }

  if (isIOS) {
    installGuideIos.classList.remove('hidden');
    installGuideAndroid.classList.add('hidden');
  } else if (isAndroid) {
    installGuideAndroid.classList.remove('hidden');
    installGuideIos.classList.add('hidden');
  } else {
    installGuideIos.classList.remove('hidden');
    installGuideAndroid.classList.remove('hidden');
  }

  openModal('install-modal');
}

function applyRoleUi() {
  const admin = isAdminUser();
  const label = admin ? 'Admin' : 'អ្នកទាញយក';

  roleBadge.classList.remove('hidden');
  roleBadge.textContent = label;
  roleBadge.classList.toggle('is-viewer', !admin);

  if (sidebarRoleBadge) {
    sidebarRoleBadge.classList.remove('hidden');
    sidebarRoleBadge.textContent = label;
    sidebarRoleBadge.classList.toggle('is-viewer', !admin);
  }

  btnFabAdd.classList.toggle('hidden', !admin);
  btnConnectPhones.classList.toggle('hidden', !admin);
  btnNewFolder?.classList.toggle('hidden', !admin);
  sidebarCtaWrap?.classList.toggle('hidden', !admin);
  btnSidebarNewFolder?.classList.toggle('hidden', !admin);
  btnSidebarConnect?.classList.toggle('hidden', !admin);
  btnDirNewFolder?.classList.toggle('hidden', !admin);

  renderFolders();
}

/* ============================================================
 * Views
 * ============================================================ */
function hideBootSplash() {
  bootSplash?.classList.add('hidden');
}

function showAuthView() {
  hideBootSplash();
  authView.classList.remove('hidden');
  appView.classList.add('hidden');
  setTimeout(() => {
    if (backendMode === 'cloud') authEmail.focus();
    else authPassword.focus();
  }, 60);
}

function enterApp() {
  hideBootSplash();
  authView.classList.add('hidden');
  appView.classList.remove('hidden');
  replayAnim(appView, 'view-enter');
  liveUpdateBanner.classList.add('hidden');
  setMobileTab('files');
  applyRoleUi();

  setSyncBadge('syncing');
  renderLoadingSkeleton();

  if (unsubscribeItems) unsubscribeItems();
  unsubscribeItems = subscribeItems(
    (items, folders) => {
      allItems = items;
      if (Array.isArray(folders)) {
        allFolders = folders;
        if (currentFolderId !== 'all' && currentFolderId !== '__none__' && !allFolders.some((f) => f.id === currentFolderId)) {
          currentFolderId = 'all';
        }
      }
      renderFolders();
      renderItems();
    },
    (state) => setSyncBadge(state),
    () => {
      leaveApp();
      refreshAuthScreen();
    },
    (remoteEvent) => handleRemoteSyncEvent(remoteEvent)
  );
}

function handleRemoteSyncEvent(event) {
  if (!event || !event.item) return;
  const { reason, item } = event;

  if (reason === 'item_deleted') {
    showToast('មានឯកសារត្រូវបានលុបពីឧបករណ៍ផ្សេង');
    return;
  }

  if (item.id) {
    recentlyUpdatedIds.set(item.id, Date.now() + 90_000);
    renderItems();
  }

  const label = item.title || item.fileName || 'ឯកសារ';
  const verText = item.version ? ` (v${item.version})` : '';
  const msg = reason === 'file_updated'
    ? `«${label}» ត្រូវបាន Update ថ្មី${verText} — អាចទាញយកបានហើយ`
    : `មាន File ថ្មី «${label}» — អាចទាញយកបានហើយ`;

  liveBannerText.textContent = msg;
  liveUpdateBanner.classList.remove('hidden');
  showToast(msg);

  if (activePreviewItem && activePreviewItem.id === item.id) {
    const latest = allItems.find((x) => x.id === item.id);
    if (latest) openPreviewModal(latest);
  }
}

function leaveApp() {
  if (unsubscribeItems) {
    unsubscribeItems();
    unsubscribeItems = null;
  }
  allItems = [];
  allFolders = [];
  currentFolderId = 'all';
  recentlyUpdatedIds.clear();
  itemsContainer.innerHTML = '';
  liveUpdateBanner.classList.add('hidden');
  closeAllModals();
  showAuthView();
}

function setSyncBadge(state) {
  const cls = 'sync-badge ' + state;
  const prefix = (backendMode === 'cloud' || backendMode === 'static-cloud') ? 'Cloud ' : '';
  let label = 'បានភ្ជាប់';
  switch (state) {
    case 'synced':
      label = `${prefix}Sync ជោគជ័យ`;
      break;
    case 'syncing':
      label = 'កំពុង Sync...';
      break;
    case 'offline':
      label = 'Offline (ក្នុងម៉ាស៊ីន)';
      break;
  }
  syncBadge.className = cls;
  syncText.textContent = label;
  if (sidebarSyncBadge) sidebarSyncBadge.className = cls;
  if (sidebarSyncText) sidebarSyncText.textContent = label;
}

/* ============================================================
 * Event Listeners
 * ============================================================ */
function bindEvents() {
  cloudTabLogin.addEventListener('click', () => {
    cloudAuthMode = 'login';
    navigateTo('/login', true);
  });
  cloudTabRegister.addEventListener('click', () => {
    cloudAuthMode = 'register';
    navigateTo('/register', true);
  });

  togglePasswordBtn.addEventListener('click', () => {
    const isHidden = authPassword.type === 'password';
    authPassword.type = isHidden ? 'text' : 'password';
    authPasswordConfirm.type = isHidden ? 'text' : 'password';
  });

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError(authError);
    hideInfo(authInfo);

    const pwd = authPassword.value;

    if (backendMode === 'cloud') {
      const email = authEmail.value.trim();
      if (!email || !email.includes('@')) {
        showError(authError, 'សូមបញ្ចូលអ៊ីមែលឱ្យបានត្រឹមត្រូវ។');
        return;
      }
      if (pwd.length < 6) {
        showError(authError, 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ។');
        return;
      }
      if (cloudAuthMode === 'register' && pwd !== authPasswordConfirm.value) {
        showError(authError, 'ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។');
        return;
      }

      authSubmitBtn.disabled = true;
      authSubmitBtn.textContent = cloudAuthMode === 'register' ? 'កំពុងបង្កើតគណនី...' : 'កំពុងចូលប្រើ...';

      try {
        if (cloudAuthMode === 'register') {
          const res = await cloudSignUp(email, pwd);
          if (res.needsEmailConfirmation) {
            showInfo(authInfo, 'បង្កើតគណនីជោគជ័យ! សូមបើកអ៊ីមែលរបស់អ្នក ហើយចុចបញ្ជាក់ រួចត្រឡប់មកចូលប្រើ។');
            cloudAuthMode = 'login';
            configureAuthView(true);
            authEmail.value = email;
            return;
          }
          currentUserEmail = email;
          showToast('បង្កើតគណនី Cloud ជោគជ័យ');
        } else {
          await cloudSignIn(email, pwd);
          currentUserEmail = email;
        }
        authPassword.value = '';
        authPasswordConfirm.value = '';
        isAuthenticatedState = true;
        enterApp();
        navigateTo(postLoginRoute || '/files', true);
      } catch (err) {
        showError(authError, err?.message || 'មានបញ្ហាក្នុងការចូលប្រើ Cloud');
      } finally {
        authSubmitBtn.disabled = false;
        authSubmitBtn.textContent = cloudAuthMode === 'register' ? 'បង្កើតគណនី' : 'ចូលប្រើ Cloud';
      }
      return;
    }

    if (pwd.length < 4) {
      showError(authError, 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។');
      return;
    }
    if (!isInitialized && pwd !== authPasswordConfirm.value) {
      showError(authError, 'ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។');
      return;
    }

    authSubmitBtn.disabled = true;
    authSubmitBtn.textContent = isInitialized ? 'កំពុងចូលប្រើ...' : 'កំពុងរៀបចំ...';

    try {
      if (!isInitialized) {
        const res = await setupPassword(pwd);
        isInitialized = true;
        currentRole = res.role || 'admin';
        showToast('បង្កើតពាក្យសម្ងាត់ Admin ជោគជ័យ');
      } else {
        const res = await login(pwd);
        currentRole = res.role || 'admin';
        if (currentRole === 'viewer') {
          showToast('ចូលប្រើជា អ្នកទាញយក (មើល & ទាញយកតែប៉ុណ្ណោះ)');
        }
      }
      authPassword.value = '';
      authPasswordConfirm.value = '';
      isAuthenticatedState = true;
      enterApp();
      navigateTo(postLoginRoute || '/files', true);
    } catch (err) {
      showError(authError, err.message || 'មានបញ្ហាក្នុងការចូលប្រើ');
    } finally {
      authSubmitBtn.disabled = false;
      authSubmitBtn.textContent = isInitialized ? 'ចូលប្រើ' : 'ចាប់ផ្ដើមប្រើប្រាស់';
    }
  });

  // Theme Controls
  const handleQuickThemeToggle = () => {
    if (isThemeLocked) {
      showToast('ផ្ទៃខាងក្រោយបាន Lock — បើកការកំណត់ដើម្បីដោះ Lock');
      return;
    }
    setThemeChoice(currentTheme === 'dark' ? 'light' : 'dark');
  };
  btnThemeQuick?.addEventListener('click', handleQuickThemeToggle);
  btnThemeAuth?.addEventListener('click', handleQuickThemeToggle);
  btnSidebarTheme?.addEventListener('click', handleQuickThemeToggle);
  btnThemeLight?.addEventListener('click', () => setThemeChoice('light'));
  btnThemeDark?.addEventListener('click', () => setThemeChoice('dark'));
  toggleThemeLock?.addEventListener('change', () => {
    isThemeLocked = Boolean(toggleThemeLock.checked);
    saveThemeState();
    applyThemeUi();
    showToast(isThemeLocked ? 'បាន Lock ផ្ទៃខាងក្រោយ (លែងប្រែចុះឡើង)' : 'បានដោះ Lock — អាចប្តូរ ស ឬ ខ្មៅ បាន');
  });

  // Cloud Admin GitHub Token
  $('cloud-token-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('cloud-token-input');
    const val = String(input?.value || '').trim();
    if (!val) return;
    saveCloudAdminToken(val);
    if (input) input.value = '';
    refreshCloudTokenUi();
    showToast('បានរក្សាទុកសិទ្ធិ Admin 4G/5G លើទូរសព្ទនេះហើយ');
  });
  $('btn-clear-cloud-token')?.addEventListener('click', () => {
    saveCloudAdminToken('');
    refreshCloudTokenUi();
    showToast('បានដក GitHub Token ចេញពីទូរសព្ទនេះហើយ');
  });

  // Manual Sync Refresh
  btnManualSync.addEventListener('click', async () => {
    const svg = btnManualSync.querySelector('svg');
    svg?.classList.add('spin-once');
    try {
      await triggerManualSync();
      showToast('បានទាញទិន្នន័យចុងក្រោយបំផុត');
    } finally {
      setTimeout(() => svg?.classList.remove('spin-once'), 500);
    }
  });

  btnDismissBanner.addEventListener('click', () => {
    liveUpdateBanner.classList.add('hidden');
  });

  const btnCloudPublish = $('btn-cloud-publish');
  btnCloudPublish?.addEventListener('click', async () => {
    btnCloudPublish.disabled = true;
    btnCloudPublish.textContent = 'កំពុងបញ្ជូនឡើង Cloud...';
    try {
      const res = await triggerCloudPublish();
      if (res.ok) {
        showToast('បានបញ្ជូនឯកសារឡើង Cloud រួចរាល់ (~20 វិនាទីទូរសព្ទផ្សេងនឹងឃើញ)');
      } else {
        showToast('មិនអាចបញ្ជូនឡើង Cloud បានទេ៖ ' + (res.error || ''));
      }
    } catch (err) {
      showToast('មិនអាចបញ្ជូនឡើង Cloud បានទេ៖ ' + (err?.message || err));
    } finally {
      btnCloudPublish.disabled = false;
      btnCloudPublish.textContent = 'បញ្ជូនឡើង Cloud ឥឡូវនេះ';
    }
  });

  // Connect & Install & Settings Triggers
  btnConnectPhones.addEventListener('click', () => navigateTo('/connect'));
  btnSidebarConnect?.addEventListener('click', () => navigateTo('/connect'));
  btnCopyUrl.addEventListener('click', () => {
    if (activeQrUrl) copyToClipboard(activeQrUrl);
  });
  btnOpenViewerSettings.addEventListener('click', () => {
    closeModal('connect-modal');
    navigateTo('/settings');
  });

  btnInstallPwa.addEventListener('click', () => openInstallModal());
  btnInstallAuth?.addEventListener('click', () => openInstallModal());
  btnInstallNative.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installNativeBox.classList.add('hidden');
  });

  $('btn-account-menu').addEventListener('click', () => navigateTo('/settings'));
  btnSidebarSettings?.addEventListener('click', () => navigateTo('/settings'));

  // Mobile Bottom Tab Bar
  tabFiles?.addEventListener('click', () => setMobileTab('files'));
  tabFolders?.addEventListener('click', () => setMobileTab('folders'));
  tabSettings?.addEventListener('click', () => navigateTo('/settings'));

  // Sidebar Locations
  sidebarLocationBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setFilterChoice(btn.dataset.sideFilter, true);
    });
  });

  // Viewer Password & Change Password & Logout
  viewerPasswordForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError(vpError);
    const pwd = vpNew.value.trim();
    if (pwd.length < 4) {
      showError(vpError, 'ពាក្យសម្ងាត់អ្នកទាញយក ត្រូវមានយ៉ាងតិច ៤ តួអក្សរ។');
      return;
    }
    vpSubmitBtn.disabled = true;
    vpSubmitBtn.textContent = 'កំពុងរក្សាទុក...';
    try {
      await setViewerPassword(pwd);
      hasViewerPassword = true;
      vpNew.value = '';
      refreshViewerSettingsUi();
      showToast('បានកំណត់ពាក្យសម្ងាត់អ្នកទាញយក និងបញ្ជូនឡើង Cloud ស្វ័យប្រវត្តិ');
    } catch (err) {
      showError(vpError, err?.message || 'មិនអាចរក្សាទុកបានទេ');
    } finally {
      vpSubmitBtn.disabled = false;
      vpSubmitBtn.textContent = 'រក្សាទុក';
    }
  });

  vpDisableBtn?.addEventListener('click', async () => {
    hideError(vpError);
    vpDisableBtn.disabled = true;
    try {
      await setViewerPassword('');
      hasViewerPassword = false;
      vpNew.value = '';
      refreshViewerSettingsUi();
      showToast('បានបិទសិទ្ធិអ្នកទាញយកទាំងអស់');
    } catch (err) {
      showError(vpError, err?.message || 'មិនអាចបិទបានទេ');
    } finally {
      vpDisableBtn.disabled = false;
    }
  });

  changePasswordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideError(cpError);
    cpSubmitBtn.disabled = true;
    cpSubmitBtn.textContent = 'កំពុងប្តូរ...';
    try {
      await changePassword(cpCurrent.value, cpNew.value);
      cpCurrent.value = '';
      cpNew.value = '';
      closeModal('account-modal');
      showToast('បានប្តូរពាក្យសម្ងាត់ជោគជ័យ');
    } catch (err) {
      showError(cpError, err.message || 'មិនអាចប្តូរពាក្យសម្ងាត់បានទេ');
    } finally {
      cpSubmitBtn.disabled = false;
      cpSubmitBtn.textContent = 'ប្តូរពាក្យសម្ងាត់ Admin';
    }
  });

  $('btn-logout').addEventListener('click', async () => {
    await logout();
    isAuthenticatedState = false;
    currentUserEmail = '';
    leaveApp();
    navigateTo('/login', true);
    showToast('បានចាកចេញពីកម្មវិធី');
  });

  // Search & Filter
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim().toLowerCase();
    btnClearSearch.classList.toggle('hidden', !searchQuery);
    renderItems();
  });

  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    btnClearSearch.classList.add('hidden');
    renderItems();
    searchInput.focus();
  });

  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      setFilterChoice(pill.dataset.filter, false);
    });
  });

  // Folders CRUD events (Admin)
  btnNewFolder?.addEventListener('click', () => openFolderModal(null));
  btnSidebarNewFolder?.addEventListener('click', () => openFolderModal(null));
  btnDirNewFolder?.addEventListener('click', () => openFolderModal(null));
  btnRenameFolder?.addEventListener('click', () => {
    const folder = allFolders.find((f) => f.id === currentFolderId);
    if (folder) openFolderModal(folder);
  });
  btnDeleteFolder?.addEventListener('click', () => {
    const folder = allFolders.find((f) => f.id === currentFolderId);
    if (folder) confirmDeleteFolder(folder);
  });
  folderForm?.addEventListener('submit', handleFolderFormSubmit);

  // Add File Triggers (Admin only)
  btnFabAdd.addEventListener('click', () => {
    if (isAdminUser()) openAddModal('file');
  });
  btnSidebarAdd?.addEventListener('click', () => {
    if (isAdminUser()) openAddModal('file');
  });

  // Add/Edit Modal Type Switch
  typeTabFile.addEventListener('click', () => setItemModalType('file'));
  typeTabNote.addEventListener('click', () => setItemModalType('note'));

  // File Selection & Drag-Drop
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleFilePicked(file);
  });

  fileDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    fileDropzone.classList.add('dragover');
  });
  fileDropzone.addEventListener('dragleave', () => {
    fileDropzone.classList.remove('dragover');
  });
  fileDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    fileDropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFilePicked(file);
  });

  itemForm.addEventListener('submit', handleItemFormSubmit);

  // Preview Modal actions
  previewBtnCopy.addEventListener('click', () => {
    if (activePreviewItem?.content) {
      copyToClipboard(activePreviewItem.content);
    }
  });
  previewBtnDownload.addEventListener('click', () => {
    if (activePreviewItem) triggerFileDownload(activePreviewItem);
  });
  previewBtnEdit.addEventListener('click', () => {
    const item = activePreviewItem;
    closeModal('preview-modal');
    if (item) openEditModal(item);
  });

  // Confirm Delete
  btnConfirmDelete.addEventListener('click', async () => {
    if (!pendingDeleteItem) return;
    btnConfirmDelete.disabled = true;
    btnConfirmDelete.textContent = 'កំពុងលុប...';
    try {
      await deleteItem(pendingDeleteItem);
      closeModal('confirm-modal');
      showToast('បានលុបទិន្នន័យពីគ្រប់ទូរសព្ទ');
    } catch (err) {
      showToast('មិនអាចលុបបានទេ៖ ' + (err?.message || err));
    } finally {
      btnConfirmDelete.disabled = false;
      btnConfirmDelete.textContent = 'លុបចេញ';
      pendingDeleteItem = null;
    }
  });

  // Generic Modal Close
  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
  });
}

/* ============================================================
 * Connect Other Phones (QR Modal)
 * ============================================================ */
async function openConnectModal() {
  if (!isAdminUser()) return;
  openModal('connect-modal');
  clearTimeout(connectPollTimer);
  qrNetworkTabs.innerHTML = '';
  qrNetworkTabs.classList.add('hidden');
  qrCodeBox.innerHTML = '<div class="preview-loading">កំពុងរៀបចំ QR &amp; Online Link...</div>';
  qrUrlText.textContent = '...';

  if (backendMode === 'local') {
    connectViewerCallout?.classList.remove('hidden');
    if (hasViewerPassword) {
      connectViewerStatus.textContent = 'បានបើក';
      connectViewerStatus.className = 'role-badge is-viewer';
      connectViewerDesc.textContent = 'ឱ្យ «ពាក្យសម្ងាត់អ្នកទាញយក» ទៅទូរសព្ទផ្សេង — ពួកគេអាចមើល និងទាញយក File ប៉ុន្តែគ្មានសិទ្ធិលុបឡើយ។';
    } else {
      connectViewerStatus.textContent = 'មិនទាន់កំណត់';
      connectViewerStatus.className = 'role-badge is-warn';
      connectViewerDesc.textContent = 'សូមកំណត់ «ពាក្យសម្ងាត់អ្នកទាញយក» ដើម្បីឱ្យអ្នកដទៃទាញយក File បានតែគ្មានសិទ្ធិលុប (ទុកពាក្យសម្ងាត់ Admin ឱ្យតែអ្នកម្នាក់)។';
    }
  } else {
    connectViewerCallout?.classList.add('hidden');
  }

  await loadConnectQrInfo();
}

async function loadConnectQrInfo() {
  const modal = $('connect-modal');
  if (!modal || modal.classList.contains('hidden')) return;

  try {
    const info = await getNetworkInfo();
    const urls = info.urls && info.urls.length > 0
      ? [...info.urls]
      : [{ name: 'Current URL', url: window.location.origin }];

    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1' && !urls.some((u) => u.url === window.location.origin)) {
      urls.unshift({ name: 'Online Link (4G/5G)', url: window.location.origin, isOnline: true });
    }

    const hasOnline = backendMode === 'cloud' || Boolean(info.publicUrl) || urls.some((u) => u.isOnline);
    const hasLocalHttps = urls.some((u) => u.isLocalHttps);

    if (backendMode === 'cloud') {
      connectStepsList.innerHTML = `
        <li>យកទូរសព្ទផ្សេង <strong>Scan QR Code</strong> ឬផ្ញើ Link ខាងលើតាម Telegram/Messenger (ប្រើបានទាំង <strong>4G/5G/Wi-Fi</strong>)។</li>
        <li>ចូលប្រើដោយប្រើ <strong>អ៊ីមែល និងពាក្យសម្ងាត់ដូចគ្នា</strong>។</li>
        <li>ចុច <strong>Add to Home Screen</strong> ដើម្បីដាក់ដូច App — ពេលអ្នក Update File ទូរសព្ទផ្សេងនឹងឃើញ និងទាញយកបានភ្លាមៗ។</li>
      `;
    } else if (hasOnline) {
      connectStepsList.innerHTML = `
        <li>យកទូរសព្ទផ្សេង <strong>Scan QR Code</strong> ឬចុច <strong>ចម្លង</strong> ផ្ញើ Link ខាងលើ (ប្រើបានទាំង <strong>4G/5G និង Wi-Fi គ្រប់ទីកន្លែង</strong>)។</li>
        <li>បញ្ចូល <strong>ពាក្យសម្ងាត់អ្នកទាញយក</strong> ឬពាក្យសម្ងាត់ Admin ដើម្បីចូលប្រើ។</li>
        <li>ពេលអ្នក Upload ឬ <strong>Update File</strong> លើទូរសព្ទមួយ ទូរសព្ទផ្សេងនឹងឃើញ និងចុច <strong>ទាញយក</strong> បានភ្លាមៗ។</li>
      `;
    } else if (info.tunnelStatus === 'starting') {
      connectStepsList.innerHTML = `
        <li><strong>កំពុងបង្កើត Online Link (4G/5G)...</strong> សូមរង់ចាំ ២–៥ វិនាទី។</li>
        <li>ឬអ្នកអាចប្រើ Link Wi-Fi ខាងលើជាមុនសិនបាន។</li>
      `;
    } else if (hasLocalHttps) {
      connectStepsList.innerHTML = `
        <li><strong>លើកដំបូងលើ iPhone</strong>៖ ជ្រើស Tab <strong>Wi-Fi / LAN</strong> (<code>http://...:3000</code>) → បើកក្នុង <strong>Safari</strong> → ដំឡើង Certificate តែ ១ ដង។</li>
        <li><strong>បន្ទាប់មក</strong>៖ បើក Tab <strong>iPhone Offline HTTPS</strong> (<code>https://...:3443</code>) → ចូលប្រើ → <strong>Share → Add to Home Screen</strong> ដើម្បីប្រើ Offline ១០០%។</li>
      `;
    } else {
      connectStepsList.innerHTML = `
        <li>ភ្ជាប់ទូរសព្ទទៅ <strong>Wi-Fi ដូចគ្នា</strong> រួច <strong>Scan QR Code</strong> ខាងលើ។</li>
        <li>បញ្ចូល <strong>ពាក្យសម្ងាត់អ្នកទាញយក</strong> (មើល &amp; ទាញយក — មិនអាចលុបបាន) ឬពាក្យសម្ងាត់ Admin។</li>
        <li>ចុច <strong>Add to Home Screen</strong> ដើម្បីដាក់ Icon លើអេក្រង់ទូរសព្ទ។</li>
      `;
    }

    qrNetworkTabs.innerHTML = '';
    if (urls.length > 1) {
      qrNetworkTabs.classList.remove('hidden');
      urls.forEach((entry, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill' + (index === 0 ? ' active' : '');
        btn.textContent = entry.name;
        btn.addEventListener('click', () => {
          qrNetworkTabs.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
          btn.classList.add('active');
          showQrForUrl(entry.url);
        });
        qrNetworkTabs.appendChild(btn);
      });
    } else {
      qrNetworkTabs.classList.add('hidden');
    }

    showQrForUrl(urls[0].url);

    if (info.tunnelStatus === 'starting') {
      clearTimeout(connectPollTimer);
      connectPollTimer = setTimeout(loadConnectQrInfo, 1500);
    }
  } catch {
    showQrForUrl(window.location.origin);
  }
}

function showQrForUrl(url) {
  activeQrUrl = url;
  qrUrlText.textContent = url;
  try {
    qrCodeBox.innerHTML = renderQrSvg(url, 200);
  } catch {
    qrCodeBox.innerHTML = `<p class="hint-text">${escapeHtml(url)}</p>`;
  }
}

/* ============================================================
 * Folders & Sidebar & Directory Rendering
 * ============================================================ */
function renderLoadingSkeleton() {
  itemsContainer.innerHTML = `
    <div class="skeleton-row"></div>
    <div class="skeleton-row"></div>
    <div class="skeleton-row"></div>
    <div class="skeleton-row"></div>
  `;
  emptyState.classList.add('hidden');
}

function getFolderNameById(folderId) {
  if (!folderId) return '';
  const f = allFolders.find((x) => x.id === folderId);
  return f ? f.name : '';
}

function populateFolderSelect(selectedId = '') {
  if (!itemFolderSelect) return;
  itemFolderSelect.innerHTML = '<option value="">គ្មាន Folder (ទូទៅ)</option>';
  for (const folder of allFolders) {
    const opt = document.createElement('option');
    opt.value = folder.id;
    opt.textContent = folder.name;
    itemFolderSelect.appendChild(opt);
  }
  itemFolderSelect.value = selectedId && allFolders.some((f) => f.id === selectedId) ? selectedId : '';
}

function selectFolder(id, switchToFiles = false) {
  currentFolderId = id;
  if (switchToFiles) setMobileTab('files');
  sidebarLocationBtns.forEach((b) => {
    const isActive = b.dataset.sideFilter === currentFilter && currentFolderId === 'all';
    b.classList.toggle('active', isActive);
  });
  renderFolders();
  renderItems();
}

async function confirmDeleteFolder(folder) {
  if (!folder || !isAdminUser()) return;
  const ok = window.confirm(`តើអ្នកចង់លុប Folder "${folder.name}" មែនទេ?\n(ឯកសារខាងក្នុងមិនត្រូវបានលុបទេ វានឹងនៅក្នុង "ទាំងអស់" វិញ)`);
  if (!ok) return;
  try {
    await deleteFolder(folder.id);
    if (currentFolderId === folder.id) currentFolderId = 'all';
    showToast(`បានលុប Folder "${folder.name}" រួចរាល់`);
  } catch (err) {
    showToast('មិនអាចលុប Folder បានទេ៖ ' + (err?.message || err));
  }
}

function renderFolders() {
  const counts = new Map();
  let unfiledCount = 0;
  let fileCount = 0;
  let noteCount = 0;

  for (const it of allItems) {
    if (it.type === 'file') fileCount++;
    else noteCount++;

    if (it.folderId && allFolders.some((f) => f.id === it.folderId)) {
      counts.set(it.folderId, (counts.get(it.folderId) || 0) + 1);
    } else {
      unfiledCount++;
    }
  }

  // Update sidebar location counts & active state
  if (sideCountAll) sideCountAll.textContent = String(allItems.length);
  if (sideCountFile) sideCountFile.textContent = String(fileCount);
  if (sideCountNote) sideCountNote.textContent = String(noteCount);
  sidebarLocationBtns.forEach((b) => {
    b.classList.toggle('active', b.dataset.sideFilter === currentFilter && currentFolderId === 'all');
  });

  // 1. Mobile quick horizontal pills
  if (foldersStrip) {
    foldersStrip.innerHTML = '';
    const makePill = (id, label, count, iconSvg = ICONS.folderSm) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'folder-pill' + (currentFolderId === id ? ' active' : '');
      btn.innerHTML = `${iconSvg}<span>${escapeHtml(label)}</span><span class="folder-cnt">${count}</span>`;
      btn.addEventListener('click', () => selectFolder(id, false));
      return btn;
    };

    foldersStrip.appendChild(makePill('all', 'ទាំងអស់', allItems.length, ICONS.grid));
    for (const folder of allFolders) {
      foldersStrip.appendChild(makePill(folder.id, folder.name, counts.get(folder.id) || 0));
    }
    if (allFolders.length > 0 && unfiledCount > 0) {
      foldersStrip.appendChild(makePill('__none__', 'គ្មាន Folder', unfiledCount, ICONS.inbox));
    }
  }

  // 2. Desktop left sidebar folders list
  if (sidebarFoldersNav) {
    sidebarFoldersNav.innerHTML = '';
    const makeSideBtn = (id, label, count, iconSvg = ICONS.folder) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sidebar-item' + (currentFolderId === id ? ' active' : '');
      btn.innerHTML = `${iconSvg}<span class="sidebar-item-label">${escapeHtml(label)}</span><span class="sidebar-item-count">${count}</span>`;
      btn.addEventListener('click', () => selectFolder(id, true));
      return btn;
    };

    if (allFolders.length === 0) {
      const emptyNote = document.createElement('div');
      emptyNote.className = 'hint-text';
      emptyNote.style.padding = '4px 10px';
      emptyNote.textContent = 'មិនទាន់មាន Folder ទេ';
      sidebarFoldersNav.appendChild(emptyNote);
    } else {
      for (const folder of allFolders) {
        sidebarFoldersNav.appendChild(makeSideBtn(folder.id, folder.name, counts.get(folder.id) || 0));
      }
      if (unfiledCount > 0) {
        sidebarFoldersNav.appendChild(makeSideBtn('__none__', 'គ្មាន Folder', unfiledCount, ICONS.inbox));
      }
    }
  }

  // 3. Mobile Tab 2: Inset Grouped Folders Directory
  if (foldersDirectoryList) {
    foldersDirectoryList.innerHTML = '';
    const admin = isAdminUser();

    const makeDirRow = ({ id, name, count, iconSvg, folderObj = null, idx = 0 }) => {
      const row = document.createElement('div');
      row.className = 'folder-dir-row';
      row.style.setProperty('--stagger-i', String(Math.min(idx, 10)));
      row.addEventListener('click', () => selectFolder(id, true));

      const iconWrap = document.createElement('div');
      iconWrap.className = 'folder-dir-icon';
      iconWrap.innerHTML = iconSvg;

      const meta = document.createElement('div');
      meta.className = 'folder-dir-meta';
      meta.innerHTML = `<strong>${escapeHtml(name)}</strong><span>${count} ធាតុ</span>`;

      row.appendChild(iconWrap);
      row.appendChild(meta);

      if (folderObj && admin) {
        const acts = document.createElement('div');
        acts.className = 'item-actions';

        const editBtn = makeRowIconBtn(ICONS.edit, 'ប្តូរឈ្មោះ', () => openFolderModal(folderObj));
        const delBtn = makeRowIconBtn(ICONS.trash, 'លុប Folder', () => confirmDeleteFolder(folderObj), 'danger');
        acts.appendChild(editBtn);
        acts.appendChild(delBtn);
        row.appendChild(acts);
      } else {
        const chev = document.createElement('span');
        chev.style.color = 'var(--text-tertiary)';
        chev.style.display = 'inline-flex';
        chev.innerHTML = ICONS.chevronRight;
        row.appendChild(chev);
      }

      return row;
    };

    let dirIdx = 0;
    foldersDirectoryList.appendChild(
      makeDirRow({ id: 'all', name: 'ឯកសារទាំងអស់', count: allItems.length, iconSvg: ICONS.grid, idx: dirIdx++ })
    );
    for (const folder of allFolders) {
      foldersDirectoryList.appendChild(
        makeDirRow({ id: folder.id, name: folder.name, count: counts.get(folder.id) || 0, iconSvg: ICONS.folder, folderObj: folder, idx: dirIdx++ })
      );
    }
    if (allFolders.length > 0 && unfiledCount > 0) {
      foldersDirectoryList.appendChild(
        makeDirRow({ id: '__none__', name: 'គ្មាន Folder (ទូទៅ)', count: unfiledCount, iconSvg: ICONS.inbox, idx: dirIdx++ })
      );
    }
  }

  // Active folder action banner
  const activeFolder = allFolders.find((f) => f.id === currentFolderId);
  if (activeFolder) {
    activeFolderBar?.classList.remove('hidden');
    if (activeFolderName) activeFolderName.textContent = activeFolder.name;
    activeFolderActions?.classList.toggle('hidden', !isAdminUser());
  } else {
    activeFolderBar?.classList.add('hidden');
  }

  updateHeaderViewTitle();
}

function openFolderModal(folder = null) {
  if (!isAdminUser()) return;
  editingFolder = folder;
  hideError(folderFormError);
  folderModalTitle.textContent = folder ? 'ប្តូរឈ្មោះ Folder' : 'បង្កើត Folder ថ្មី';
  folderNameInput.value = folder ? folder.name : '';
  folderSaveBtn.disabled = false;
  folderSaveBtn.textContent = folder ? 'រក្សាទុកឈ្មោះថ្មី' : 'បង្កើត Folder';
  openModal('folder-modal');
  setTimeout(() => folderNameInput.focus(), 80);
}

async function handleFolderFormSubmit(e) {
  e.preventDefault();
  hideError(folderFormError);
  const name = folderNameInput.value.trim();
  if (!name) {
    showError(folderFormError, 'សូមបញ្ចូលឈ្មោះ Folder។');
    return;
  }
  folderSaveBtn.disabled = true;
  folderSaveBtn.textContent = 'កំពុងរក្សាទុក...';
  try {
    if (editingFolder) {
      await renameFolder(editingFolder.id, name);
      closeModal('folder-modal');
      showToast(`បានប្តូរឈ្មោះ Folder ទៅ "${name}"`);
    } else {
      const created = await createFolder(name);
      if (created?.id) currentFolderId = created.id;
      closeModal('folder-modal');
      showToast(`បានបង្កើត Folder "${name}" រួចរាល់`);
    }
  } catch (err) {
    showError(folderFormError, err?.message || 'មិនអាចរក្សាទុក Folder បានទេ');
  } finally {
    folderSaveBtn.disabled = false;
    folderSaveBtn.textContent = editingFolder ? 'រក្សាទុកឈ្មោះថ្មី' : 'បង្កើត Folder';
  }
}

/* ============================================================
 * Structured Apple Files List Rendering
 * ============================================================ */
function getFilteredItems() {
  return allItems.filter((item) => {
    if (currentFilter !== 'all' && item.type !== currentFilter) return false;
    if (currentFolderId === '__none__') {
      if (item.folderId && allFolders.some((f) => f.id === item.folderId)) return false;
    } else if (currentFolderId !== 'all') {
      if (item.folderId !== currentFolderId) return false;
    }
    if (!searchQuery) return true;
    const haystack = [
      item.title || '',
      item.content || '',
      item.fileName || '',
      getFolderNameById(item.folderId)
    ].join(' ').toLowerCase();
    return haystack.includes(searchQuery);
  });
}

function isJustUpdated(id) {
  const exp = recentlyUpdatedIds.get(id);
  if (!exp) return false;
  if (Date.now() > exp) {
    recentlyUpdatedIds.delete(id);
    return false;
  }
  return true;
}

function renderItems() {
  const filtered = getFilteredItems();
  itemCount.textContent = `${filtered.length} ធាតុ`;

  if (filtered.length === 0) {
    itemsContainer.innerHTML = '';
    emptyState.classList.remove('hidden');
    if (allItems.length > 0 && (searchQuery || currentFilter !== 'all' || currentFolderId !== 'all')) {
      emptyTitle.textContent = 'មិនមានឯកសារក្នុងទីតាំងនេះទេ';
      emptySubtitle.textContent = 'សូមសាកល្បងពាក្យស្វែងរកផ្សេង ឬប្តូរទៅ «ទាំងអស់»។';
    } else {
      emptyTitle.textContent = 'មិនទាន់មានឯកសារនៅឡើយទេ';
      emptySubtitle.innerHTML = isAdminUser()
        ? 'ចុចប៊ូតុង <strong>បន្ថែម File</strong> ដើម្បីផ្ទុកឯកសារឡើង ហើយទូរសព្ទផ្សេងអាចទាញយកបានភ្លាមៗ។'
        : 'ពេល Admin ផ្ទុកឯកសារថ្មីឡើង វានឹងបង្ហាញនៅទីនេះដោយស្វ័យប្រវត្តិ ដើម្បីឱ្យអ្នកទាញយក។';
    }
    return;
  }

  emptyState.classList.add('hidden');
  itemsContainer.innerHTML = '';

  const fragment = document.createDocumentFragment();
  filtered.forEach((item, index) => fragment.appendChild(createItemRow(item, index)));
  itemsContainer.appendChild(fragment);
}

function createItemRow(item, index = 0) {
  const updatedHighlight = isJustUpdated(item.id);
  const row = document.createElement('article');
  row.className = updatedHighlight ? 'item-row just-updated' : 'item-row';
  row.style.setProperty('--stagger-i', String(Math.min(index, 10)));
  row.addEventListener('click', () => {
    recentlyUpdatedIds.delete(item.id);
    row.classList.remove('just-updated');
    openPreviewModal(item);
  });

  // Left 40x40 thumbnail / file-type tile
  const thumbBox = document.createElement('div');
  if (item.type === 'file') {
    const badgeInfo = getFileBadgeInfo(item.fileName, item.mimeType);
    thumbBox.className = 'file-thumb-box';
    if (item.thumbnail) {
      const img = document.createElement('img');
      img.src = item.thumbnail;
      img.alt = item.title || item.fileName || 'រូបភាព';
      img.loading = 'lazy';
      thumbBox.appendChild(img);
    } else {
      thumbBox.textContent = badgeInfo.label;
    }
  } else {
    thumbBox.className = 'file-thumb-box is-note';
    thumbBox.innerHTML = ICONS.note;
  }
  row.appendChild(thumbBox);

  // Center 2-line crisp hierarchy
  const main = document.createElement('div');
  main.className = 'item-main';

  const titleRow = document.createElement('div');
  titleRow.className = 'item-title-row';

  const titleEl = document.createElement('h3');
  titleEl.className = 'item-title';
  titleEl.textContent = item.title || item.fileName || '(គ្មានចំណងជើង)';
  titleRow.appendChild(titleEl);

  if (item.type === 'file') {
    const verEl = document.createElement('span');
    verEl.className = 'version-pill';
    verEl.textContent = `v${item.version || 1}`;
    titleRow.appendChild(verEl);

    if (offlineSavedIds.has(item.id)) {
      const offDot = document.createElement('span');
      offDot.className = 'offline-dot';
      offDot.title = 'បានរក្សាទុកក្នុងទូរសព្ទ (Offline)';
      offDot.innerHTML = ICONS.checkCircle;
      titleRow.appendChild(offDot);
    }
  }

  if (updatedHighlight) {
    const freshEl = document.createElement('span');
    freshEl.className = 'new-update-pill';
    freshEl.textContent = 'ថ្មី';
    titleRow.appendChild(freshEl);
  }

  if (currentFolderId === 'all' && item.folderId) {
    const fName = getFolderNameById(item.folderId);
    if (fName) {
      const fTag = document.createElement('span');
      fTag.className = 'folder-tag';
      fTag.innerHTML = `${ICONS.folderSm}<span>${escapeHtml(fName)}</span>`;
      titleRow.appendChild(fTag);
    }
  }

  main.appendChild(titleRow);

  const subline = document.createElement('div');
  subline.className = 'item-subline';
  if (item.type === 'file') {
    const parts = [];
    if (item.fileName && item.fileName !== item.title) parts.push(item.fileName);
    parts.push(formatFileSize(item.fileSize || 0));
    const dt = formatDate(item.updatedAt);
    if (dt) parts.push(dt);
    subline.textContent = parts.join(' • ');
  } else {
    const parts = [];
    if (item.content) parts.push(item.content.replace(/\s+/g, ' ').trim());
    else parts.push('កំណត់ចំណាំ');
    const dt = formatDate(item.updatedAt);
    if (dt) parts.push(dt);
    subline.textContent = parts.join(' • ');
  }
  main.appendChild(subline);
  row.appendChild(main);

  // Right inline quiet icon actions
  const actions = document.createElement('div');
  actions.className = 'item-actions';

  const admin = isAdminUser();
  if (item.type === 'file') {
    actions.appendChild(
      makeRowIconBtn(ICONS.download, 'ទាញយក', () => {
        recentlyUpdatedIds.delete(item.id);
        row.classList.remove('just-updated');
        triggerFileDownload(item);
      }, 'primary')
    );
    if (admin) {
      actions.appendChild(makeRowIconBtn(ICONS.upload, 'Update File', () => openEditModal(item)));
      actions.appendChild(makeRowIconBtn(ICONS.trash, 'លុប', () => openDeleteConfirm(item), 'danger'));
    } else {
      actions.appendChild(makeRowIconBtn(ICONS.eye, 'មើល', () => openPreviewModal(item)));
    }
  } else {
    actions.appendChild(
      makeRowIconBtn(ICONS.copy, 'ចម្លង', () => copyToClipboard(item.content || item.title || ''), 'primary')
    );
    if (admin) {
      actions.appendChild(makeRowIconBtn(ICONS.edit, 'កែសម្រួល', () => openEditModal(item)));
      actions.appendChild(makeRowIconBtn(ICONS.trash, 'លុប', () => openDeleteConfirm(item), 'danger'));
    }
  }

  row.appendChild(actions);
  return row;
}

function makeRowIconBtn(svgMarkup, label, onClick, variant = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = variant ? `row-icon-btn ${variant}` : 'row-icon-btn';
  btn.setAttribute('aria-label', label);
  btn.title = label;
  btn.innerHTML = svgMarkup;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

/* ============================================================
 * Add / Update File Modal
 * ============================================================ */
function openAddModal(defaultType = 'file') {
  if (!isAdminUser()) return;
  editingItem = null;
  resetFilePicker();
  hideError(itemFormError);
  uploadProgressWrap.classList.add('hidden');
  currentFileInfo.classList.add('hidden');

  itemModalTitle.textContent = 'បន្ថែមឯកសារថ្មី';
  itemTypeTabs.classList.remove('hidden');
  itemTitleInput.value = '';
  itemContentInput.value = '';
  populateFolderSelect(currentFolderId !== 'all' && currentFolderId !== '__none__' ? currentFolderId : '');
  itemSaveBtn.disabled = false;
  itemSaveBtn.textContent = 'ផ្ទុកឡើង & Sync';

  setItemModalType(defaultType);
  openModal('item-modal');
  if (defaultType === 'note') {
    setTimeout(() => itemTitleInput.focus(), 80);
  }
}

function openEditModal(item) {
  if (!isAdminUser()) return;
  editingItem = item;
  resetFilePicker();
  hideError(itemFormError);
  uploadProgressWrap.classList.add('hidden');
  itemTypeTabs.classList.add('hidden');

  modalMode = item.type;

  if (item.type === 'file') {
    itemModalTitle.textContent = 'Update ឯកសារ (ជំនួស File ថ្មី)';
    currentFileInfo.classList.remove('hidden');
    currentFileName.textContent = `${item.fileName || 'File'} (${formatFileSize(item.fileSize || 0)})`;
    currentFileMeta.textContent = `v${item.version || 1}`;

    filePickerGroup.classList.remove('hidden');
    filePickerLabel.textContent = 'ជ្រើសរើស File ថ្មី ដើម្បី Update ជំនួស File ចាស់ (មិនបង្ខំ បើគ្រាន់តែកែឈ្មោះ)';
    dropzoneMainText.textContent = 'ចុចជ្រើសរើស File ថ្មី ដើម្បីជំនួស File ចាស់';

    itemTitleLabel.textContent = 'ចំណងជើង';
    itemTitleInput.required = true;
    itemContentLabel.textContent = 'កំណត់ចំណាំអំពីការ Update (មិនបង្ខំ)';
    itemContentInput.rows = 3;
    itemContentInput.placeholder = 'ឧ. បានកែតួលេខថ្មី, ជំនាន់ទី ២...';
    itemSaveBtn.textContent = 'រក្សាទុកការកែប្រែ';
  } else {
    itemModalTitle.textContent = 'កែសម្រួលព័ត៌មាន';
    currentFileInfo.classList.add('hidden');
    filePickerGroup.classList.add('hidden');
    itemTitleLabel.textContent = 'ចំណងជើង';
    itemTitleInput.required = true;
    itemContentLabel.textContent = 'ព័ត៌មាន / កំណត់ចំណាំ';
    itemContentInput.rows = 7;
    itemSaveBtn.textContent = 'រក្សាទុកការកែប្រែ';
  }

  itemTitleInput.value = item.title || '';
  itemContentInput.value = item.content || '';
  populateFolderSelect(item.folderId || '');
  itemSaveBtn.disabled = false;

  openModal('item-modal');
}

function setItemModalType(type) {
  modalMode = type;
  hideError(itemFormError);
  typeTabFile.classList.toggle('active', type === 'file');
  typeTabNote.classList.toggle('active', type === 'note');

  if (type === 'file') {
    filePickerGroup.classList.remove('hidden');
    filePickerLabel.textContent = 'ជ្រើសរើសឯកសារ ឬរូបភាព';
    dropzoneMainText.textContent = 'ចុចដើម្បីជ្រើសរើស File ឬ រូបភាព';
    itemTitleLabel.textContent = 'ចំណងជើង (ទុកទទេដើម្បីប្រើឈ្មោះ File)';
    itemTitleInput.required = false;
    itemContentLabel.textContent = 'កំណត់ចំណាំបន្ថែម (មិនបង្ខំ)';
    itemContentInput.rows = 3;
    itemContentInput.placeholder = 'ឧ. ឯកសារច្បាប់ដើម ឬកំណត់ចំណាំ...';
    itemSaveBtn.textContent = 'ផ្ទុកឡើង & Sync';
  } else {
    filePickerGroup.classList.add('hidden');
    itemTitleLabel.textContent = 'ចំណងជើង';
    itemTitleInput.required = true;
    itemContentLabel.textContent = 'ព័ត៌មាន / កំណត់ចំណាំ';
    itemContentInput.rows = 6;
    itemContentInput.placeholder = 'សរសេរព័ត៌មានដែលអ្នកចង់រក្សាទុក...';
    itemSaveBtn.textContent = 'រក្សាទុក';
  }
}

function handleFilePicked(file) {
  hideError(itemFormError);
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const maxMB = Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024));
    showError(itemFormError, `ឯកសារនេះធំជាង ${maxMB}MB (${formatFileSize(file.size)})។`);
    return;
  }

  selectedFile = file;
  fileDropzoneEmpty.classList.add('hidden');
  fileSelectedPreview.classList.remove('hidden');
  fileSelectedName.textContent = file.name;
  fileSelectedSize.textContent = formatFileSize(file.size);

  if (selectedFileThumbUrl) {
    URL.revokeObjectURL(selectedFileThumbUrl);
    selectedFileThumbUrl = null;
  }

  if (file.type.startsWith('image/')) {
    selectedFileThumbUrl = URL.createObjectURL(file);
    fileSelectedThumb.src = selectedFileThumbUrl;
    fileSelectedThumb.classList.remove('hidden');
  } else {
    fileSelectedThumb.classList.add('hidden');
  }

  if (editingItem && editingItem.type === 'file') {
    const nextVer = Number(editingItem.version || 1) + 1;
    itemSaveBtn.textContent = `Update ជា v${nextVer} & Sync`;
  } else if (!itemTitleInput.value.trim()) {
    itemTitleInput.value = file.name.replace(/\.[^/.]+$/, '');
  }
}

function resetFilePicker() {
  selectedFile = null;
  fileInput.value = '';
  fileDropzoneEmpty.classList.remove('hidden');
  fileSelectedPreview.classList.add('hidden');
  fileSelectedThumb.classList.add('hidden');
  if (selectedFileThumbUrl) {
    URL.revokeObjectURL(selectedFileThumbUrl);
    selectedFileThumbUrl = null;
  }
}

async function handleItemFormSubmit(e) {
  e.preventDefault();
  hideError(itemFormError);

  const title = itemTitleInput.value.trim();
  const content = itemContentInput.value.trim();
  const folderId = itemFolderSelect ? (itemFolderSelect.value || null) : null;

  if (editingItem) {
    if (!title) {
      showError(itemFormError, 'សូមបញ្ចូលចំណងជើង។');
      return;
    }

    if (editingItem.type === 'note') {
      setSavingState(true, 'កំពុងរក្សាទុក...');
      try {
        await saveNote({ id: editingItem.id, title, content, folderId });
        closeModal('item-modal');
        showToast('បានកែប្រែ និង Sync ទៅគ្រប់ទូរសព្ទ');
      } catch (err) {
        showError(itemFormError, err?.message || 'មិនអាចរក្សាទុកបានទេ');
      } finally {
        setSavingState(false, 'រក្សាទុកការកែប្រែ');
      }
      return;
    }

    const isReplacing = Boolean(selectedFile);
    setSavingState(true, isReplacing ? 'កំពុង Update File...' : 'កំពុងរក្សាទុក...');
    if (isReplacing) {
      uploadProgressWrap.classList.remove('hidden');
      updateProgress(5);
    }

    try {
      const updated = await updateFileItem({
        item: editingItem,
        file: selectedFile,
        title,
        content,
        folderId,
        onProgress: (pct) => updateProgress(pct)
      });
      closeModal('item-modal');
      showToast(
        isReplacing
          ? `បាន Update ជា v${updated?.version || Number(editingItem.version || 1) + 1} — ទូរសព្ទផ្សេងអាចទាញយកបានភ្លាមៗ`
          : 'បានកែប្រែព័ត៌មាន និង Sync'
      );
    } catch (err) {
      showError(itemFormError, err?.message || 'មិនអាច Update ឯកសារបានទេ');
    } finally {
      setSavingState(false, 'រក្សាទុកការកែប្រែ');
      uploadProgressWrap.classList.add('hidden');
    }
    return;
  }

  if (modalMode === 'note') {
    if (!title) {
      showError(itemFormError, 'សូមបញ្ចូលចំណងជើង។');
      return;
    }
    setSavingState(true, 'កំពុងរក្សាទុក...');
    try {
      await saveNote({ title, content, folderId });
      closeModal('item-modal');
      showToast('បានរក្សាទុក និង Sync');
    } catch (err) {
      showError(itemFormError, err?.message || 'មិនអាចរក្សាទុកបានទេ');
    } finally {
      setSavingState(false, 'រក្សាទុក');
    }
  } else {
    if (!selectedFile) {
      showError(itemFormError, 'សូមជ្រើសរើសឯកសារ ឬរូបភាពជាមុនសិន។');
      return;
    }
    setSavingState(true, 'កំពុងផ្ទុកឡើង...');
    uploadProgressWrap.classList.remove('hidden');
    updateProgress(5);

    try {
      await uploadFileItem({
        file: selectedFile,
        title: title || selectedFile.name,
        content,
        folderId,
        onProgress: (pct) => updateProgress(pct)
      });
      closeModal('item-modal');
      showToast('បានផ្ទុកឯកសារឡើង — ទូរសព្ទផ្សេងអាចទាញយកបានហើយ');
    } catch (err) {
      showError(itemFormError, err?.message || 'មិនអាចផ្ទុកឯកសារឡើងបានទេ');
    } finally {
      setSavingState(false, 'ផ្ទុកឡើង & Sync');
      uploadProgressWrap.classList.add('hidden');
    }
  }
}

function setSavingState(disabled, label) {
  itemSaveBtn.disabled = disabled;
  itemSaveBtn.textContent = label;
}

function updateProgress(pct) {
  const safePct = Math.max(0, Math.min(100, pct));
  uploadProgressPct.textContent = `${safePct}%`;
  uploadProgressBar.style.width = `${safePct}%`;
  uploadProgressText.textContent = safePct >= 95 ? 'កំពុងបញ្ចប់ការ Sync...' : 'កំពុងផ្ទុកឡើង...';
}

/* ============================================================
 * Preview & Download
 * ============================================================ */
async function openPreviewModal(item) {
  activePreviewItem = item;
  clearPreviewObjectUrl();

  previewTitle.textContent = item.title || item.fileName || 'ព័ត៌មាន';
  previewMeta.textContent = item.type === 'file'
    ? `v${item.version || 1} • ${item.fileName || ''} • ${formatFileSize(item.fileSize || 0)} • ${formatDate(item.updatedAt)}`
    : `កែចុងក្រោយ៖ ${formatDate(item.updatedAt)}`;

  previewBody.innerHTML = '';

  if (item.type === 'note') {
    previewBtnCopy.classList.remove('hidden');
    previewBtnDownload.classList.add('hidden');
    previewBtnEdit.classList.toggle('hidden', !isAdminUser());
    previewBtnEdit.textContent = 'កែសម្រួល';

    const pre = document.createElement('div');
    pre.className = 'preview-note-text';
    pre.textContent = item.content || '(គ្មានខ្លឹមសារ)';
    previewBody.appendChild(pre);

    openModal('preview-modal');
    return;
  }

  previewBtnCopy.classList.add('hidden');
  previewBtnDownload.classList.remove('hidden');
  previewBtnEdit.classList.toggle('hidden', !isAdminUser());
  previewBtnEdit.textContent = 'Update File';

  previewBody.innerHTML = '<div class="preview-loading">កំពុងទាញឯកសារ...</div>';
  openModal('preview-modal');

  try {
    const blob = await getFileBlob(item);
    if (activePreviewItem?.id !== item.id) return;

    const mime = item.mimeType || blob.type || '';
    previewBody.innerHTML = '';

    if (mime.startsWith('image/')) {
      activePreviewObjectUrl = URL.createObjectURL(blob);
      const img = document.createElement('img');
      img.src = activePreviewObjectUrl;
      img.alt = item.title || item.fileName;
      img.className = 'preview-image';
      previewBody.appendChild(img);
    } else if (mime === 'application/pdf') {
      activePreviewObjectUrl = URL.createObjectURL(blob);
      const iframe = document.createElement('iframe');
      iframe.src = activePreviewObjectUrl;
      iframe.className = 'preview-pdf';
      iframe.title = item.fileName || 'PDF Preview';
      previewBody.appendChild(iframe);
    } else if (mime.startsWith('video/')) {
      activePreviewObjectUrl = URL.createObjectURL(blob);
      const video = document.createElement('video');
      video.src = activePreviewObjectUrl;
      video.controls = true;
      video.className = 'preview-media';
      previewBody.appendChild(video);
    } else if (mime.startsWith('audio/')) {
      activePreviewObjectUrl = URL.createObjectURL(blob);
      const audio = document.createElement('audio');
      audio.src = activePreviewObjectUrl;
      audio.controls = true;
      audio.style.width = '100%';
      previewBody.appendChild(audio);
    } else if (mime.startsWith('text/') || mime === 'application/json') {
      const text = await blob.text();
      const pre = document.createElement('div');
      pre.className = 'preview-note-text';
      pre.textContent = text;
      previewBody.appendChild(pre);
    } else {
      const box = document.createElement('div');
      box.className = 'preview-file-box';
      const badge = getFileBadgeInfo(item.fileName, mime);
      box.innerHTML = `
        <div class="file-thumb-box" style="margin:0 auto;width:58px;height:58px;font-size:0.88rem;">${escapeHtml(badge.label)}</div>
        <strong>${escapeHtml(item.fileName || 'File')}</strong>
        <span>v${item.version || 1} • ${formatFileSize(item.fileSize || blob.size)} • ចុច «ទាញយក File» ដើម្បីបើកលើឧបករណ៍</span>
      `;
      previewBody.appendChild(box);
    }

    if (item.content) {
      const cap = document.createElement('div');
      cap.className = 'preview-caption';
      cap.textContent = item.content;
      previewBody.appendChild(cap);
    }
  } catch (err) {
    previewBody.innerHTML = `<p class="error-box">${escapeHtml(err?.message || 'មិនអាចបើកឯកសារបានទេ')}</p>`;
  }
}

async function triggerFileDownload(item) {
  showToast(`កំពុងទាញយក ${item.fileName || 'File'} (v${item.version || 1})...`);
  try {
    const blob = await getFileBlob(item);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.fileName || item.title || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(`បានទាញយក ${item.fileName || 'File'} រួចរាល់`);
  } catch (err) {
    showToast('មិនអាចទាញយកបានទេ៖ ' + (err?.message || err));
  }
}

function clearPreviewObjectUrl() {
  if (activePreviewObjectUrl) {
    URL.revokeObjectURL(activePreviewObjectUrl);
    activePreviewObjectUrl = null;
  }
}

/* ============================================================
 * Delete Confirm & Settings & Helpers
 * ============================================================ */
function openDeleteConfirm(item) {
  if (!isAdminUser()) return;
  pendingDeleteItem = item;
  const name = item.title || item.fileName || 'ឯកសារនេះ';
  confirmMessage.textContent = `តើអ្នកពិតជាចង់លុប "${name}" មែនទេ? ទិន្នន័យនឹងត្រូវលុបចេញពីគ្រប់ទូរសព្ទទាំងអស់។`;
  openModal('confirm-modal');
}

function openModal(id) {
  const el = $(id);
  if (!el) return;
  const pending = modalCloseTimers.get(id);
  if (pending) {
    clearTimeout(pending);
    modalCloseTimers.delete(id);
  }
  el.classList.remove('hidden');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.classList.add('is-open');
    });
  });
  document.body.style.overflow = 'hidden';
}

function refreshViewerSettingsUi() {
  if (!viewerPwdStatus || !vpDisableBtn) return;
  if (hasViewerPassword) {
    viewerPwdStatus.textContent = 'បានបើក';
    viewerPwdStatus.className = 'role-badge is-viewer';
    vpDisableBtn.classList.remove('hidden');
  } else {
    viewerPwdStatus.textContent = 'មិនទាន់កំណត់';
    viewerPwdStatus.className = 'role-badge is-warn';
    vpDisableBtn.classList.add('hidden');
  }
}

function refreshCloudTokenUi() {
  const statusEl = $('cloud-token-status');
  const clearBtn = $('btn-clear-cloud-token');
  const connected = hasCloudAdminToken();
  if (statusEl) {
    statusEl.textContent = connected ? 'បានភ្ជាប់' : 'មិនទាន់ភ្ជាប់';
    statusEl.className = connected ? 'role-badge is-viewer' : 'role-badge is-warn';
  }
  clearBtn?.classList.toggle('hidden', !connected);
}

function openSettingsModal() {
  hideError(cpError);
  if (vpError) hideError(vpError);
  cpCurrent.value = '';
  cpNew.value = '';
  if (vpNew) vpNew.value = '';
  applyThemeUi();

  const admin = isAdminUser();
  settingsRoleText.textContent = admin
    ? 'Admin (សិទ្ធិពេញ)'
    : 'អ្នកទាញយក (មើល & ទាញយក)';

  if (backendMode === 'static-cloud') {
    settingsModeText.textContent = 'Theansea Cloud (4G/5G & Offline)';
    settingsEmailRow.classList.add('hidden');
    $('cloud-admin-token-section')?.classList.toggle('hidden', !admin);
    viewerSettingsSection?.classList.toggle('hidden', !admin);
    changePasswordForm.classList.add('hidden');
    $('cloud-publish-section')?.classList.add('hidden');
    if (admin) {
      refreshCloudTokenUi();
      refreshViewerSettingsUi();
    }
  } else if (backendMode === 'cloud') {
    settingsModeText.textContent = 'Cloud Sync (4G/5G/Wi-Fi)';
    settingsEmailRow.classList.remove('hidden');
    settingsEmailText.textContent = currentUserEmail || 'Cloud User';
    $('cloud-admin-token-section')?.classList.add('hidden');
    viewerSettingsSection?.classList.add('hidden');
    $('cloud-publish-section')?.classList.add('hidden');
    changePasswordForm.classList.toggle('hidden', !admin);
    cpCurrentField.classList.add('hidden');
    cpCurrent.required = false;
    cpNew.minLength = 6;
    cpNew.placeholder = 'យ៉ាងតិច ៦ តួអក្សរ';
  } else {
    settingsModeText.textContent = 'Admin PC → Auto-Sync Cloud';
    settingsEmailRow.classList.add('hidden');
    $('cloud-admin-token-section')?.classList.add('hidden');
    viewerSettingsSection?.classList.toggle('hidden', !admin);
    changePasswordForm.classList.toggle('hidden', !admin);
    const cloudSec = $('cloud-publish-section');
    if (cloudSec) cloudSec.classList.toggle('hidden', !admin);
    if (admin) {
      refreshViewerSettingsUi();
      getCloudPublishStatus()
        .then((st) => {
          const urlEl = $('cloud-publish-url');
          if (urlEl) urlEl.textContent = st.publicUrl || 'មិនទាន់កំណត់';
        })
        .catch(() => {});
    }
    cpCurrentField.classList.remove('hidden');
    cpCurrent.required = true;
    cpNew.minLength = 4;
    cpNew.placeholder = 'យ៉ាងតិច ៤ តួអក្សរ';
  }

  openModal('account-modal');
}

function closeModal(id) {
  const el = $(id);
  if (!el || el.classList.contains('hidden')) return;
  el.classList.remove('is-open');

  if (id === 'connect-modal') {
    clearTimeout(connectPollTimer);
  }
  if ((id === 'connect-modal' || id === 'account-modal') && isAuthenticatedState) {
    if (getCurrentRoute() !== '/files') {
      window.history.replaceState(null, '', '#/files');
    }
  }

  const prev = modalCloseTimers.get(id);
  if (prev) clearTimeout(prev);
  const timer = setTimeout(() => {
    modalCloseTimers.delete(id);
    el.classList.add('hidden');
    if (id === 'preview-modal') {
      clearPreviewObjectUrl();
      activePreviewItem = null;
    }
    const anyOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some(
      (m) => !m.classList.contains('hidden')
    );
    if (!anyOpen) {
      document.body.style.overflow = '';
    }
  }, 250);
  modalCloseTimers.set(id, timer);
}

function closeAllModals() {
  document.querySelectorAll('.modal-backdrop').forEach((el) => {
    if (!el.classList.contains('hidden')) closeModal(el.id);
  });
}

function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError(el) {
  el.textContent = '';
  el.classList.add('hidden');
}

function showInfo(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideInfo(el) {
  el.textContent = '';
  el.classList.add('hidden');
}

function showToast(message) {
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      toastEl.classList.add('is-visible');
    });
  });
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('is-visible');
    toastHideTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 220);
  }, 2800);
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('បានចម្លងទុករួចរាល់');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('បានចម្លងទុករួចរាល់');
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getFileBadgeInfo(fileName = '', mimeType = '') {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (mimeType === 'application/pdf' || ext === 'pdf') return { label: 'PDF' };
  if (['doc', 'docx', 'txt', 'rtf'].includes(ext)) return { label: ext.toUpperCase() };
  if (['xls', 'xlsx', 'csv'].includes(ext)) return { label: ext.toUpperCase() };
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return { label: ext.toUpperCase() };
  if (mimeType.startsWith('video/') || mimeType.startsWith('audio/') || ['mp4', 'mov', 'mp3', 'wav'].includes(ext)) {
    return { label: (ext || 'MEDIA').slice(0, 4).toUpperCase() };
  }
  if (mimeType.startsWith('image/')) return { label: 'IMG' };
  return { label: (ext || 'FILE').slice(0, 4).toUpperCase() };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

init();
