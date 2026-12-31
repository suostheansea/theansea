/**
 * ============================================================
 * Firebase Configuration (កំណត់រចនាសម្ព័ន្ធ Firebase)
 * ============================================================
 * សូមយកតម្លៃពី Firebase Console -> Project Settings -> Your apps (Web)
 * មកជំនួសខាងក្រោម ដើម្បីឱ្យទិន្នន័យ Sync ទៅគ្រប់ទូរសព្ទដោយស្វ័យប្រវត្តិ។
 * (មើលការណែនាំលម្អិតក្នុងឯកសារ SETUP_KH.md)
 */

export const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY_HERE",
  authDomain: "PASTE_YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT_ID",
  storageBucket: "PASTE_YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PASTE_YOUR_MESSAGING_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID"
};

/**
 * កន្លែងផ្ទុកឯកសារ (File Storage Mode):
 * - false (ណែនាំ - ឥតគិតថ្លៃ 100%): រក្សាទុកឯកសារ (រហូតដល់ 10MB/file) ក្នុង Cloud Firestore
 *   មិនចាំបាច់បញ្ចូលកាតធនាគារ (Blaze Plan) ឡើយ។
 * - true: ប្រើ Firebase Storage (សម្រាប់ឯកសារធំៗលើស 10MB ប្រសិនបើអ្នកបានបើក Firebase Storage)។
 */
export const USE_FIREBASE_STORAGE = false;

export function isFirebaseConfigured(config = firebaseConfig) {
  return Boolean(
    config &&
    config.apiKey &&
    config.projectId &&
    !String(config.apiKey).startsWith("PASTE_") &&
    !String(config.projectId).startsWith("PASTE_")
  );
}
