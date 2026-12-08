import type { NextConfig } from "next";

function resolveFirebaseHostingOrigin(): string | null {
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    process.env.FIREBASE_ADMIN_PROJECT_ID?.trim();

  if (projectId && projectId !== "demo-project") {
    return `https://${projectId}.firebaseapp.com`;
  }

  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  if (
    authDomain &&
    authDomain !== "demo.firebaseapp.com" &&
    authDomain.endsWith(".firebaseapp.com")
  ) {
    return `https://${authDomain}`;
  }

  return null;
}

const firebaseHostingOrigin = resolveFirebaseHostingOrigin();
const isPreviewBuild = process.env.VERCEL_ENV === "preview";

const nextConfig: NextConfig = {
  serverExternalPackages: ["firebase-admin"],
  env: {
    NEXT_PUBLIC_STAGING_READ_ONLY:
      process.env.NEXT_PUBLIC_STAGING_READ_ONLY ||
      (isPreviewBuild ? "true" : "false"),
  },
  async rewrites() {
    if (!firebaseHostingOrigin) {
      return [];
    }

    return [
      {
        source: "/__/auth/:path*",
        destination: `${firebaseHostingOrigin}/__/auth/:path*`,
      },
      {
        source: "/__/firebase/:path*",
        destination: `${firebaseHostingOrigin}/__/firebase/:path*`,
      },
    ];
  },
};

export default nextConfig;
