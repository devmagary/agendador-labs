import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const DEFAULT_AUTH_DOMAIN =
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "demo.firebaseapp.com";

const PROXY_AUTH_DOMAINS = (
  process.env.NEXT_PUBLIC_FIREBASE_PROXY_DOMAINS || "agendador-labs.vercel.app"
)
  .split(",")
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);

/**
 * Resolves the Firebase authDomain so production proxy hosts use their own
 * domain (backed by /__/auth/* and /__/firebase/* rewrites) instead of *.firebaseapp.com.
 */
export function resolveFirebaseAuthDomain(
  hostname?: string,
  host?: string
): string {
  const currentHostname =
    hostname ?? (typeof window !== "undefined" ? window.location.hostname : "");
  const currentHost =
    host ?? (typeof window !== "undefined" ? window.location.host : currentHostname);

  if (
    currentHostname &&
    PROXY_AUTH_DOMAINS.includes(currentHostname.toLowerCase())
  ) {
    return currentHost;
  }

  return DEFAULT_AUTH_DOMAIN;
}

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo",
  authDomain: resolveFirebaseAuthDomain(),
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "demo-project",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "demo.appspot.com",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "12345",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:12345:web:12345",
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
