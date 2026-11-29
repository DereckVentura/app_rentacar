declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    AUTH_SECRET: string;
    UPLOAD_SECRET: string;
    GOOGLE_CLIENT_ID?: string;
    AUTORENT_VAPID_PUBLIC?: string;
    AUTORENT_VAPID_PRIVATE?: string;
    AUTORENT_VAPID_SUBJECT?: string;
    AUTORENT_FIREBASE_CONFIG?: string;
    AUTORENT_FIREBASE_IOS_CONFIG?: string;
    AUTORENT_FCM_CREDENTIALS?: string;
    ADMIN_BOOTSTRAP_EMAIL?: string;
    ADMIN_BOOTSTRAP_PASSWORD_HASH?: string;
  }
}
