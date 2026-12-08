"use client";

import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { isStagingReadOnlyClient } from "@/lib/staging-guard";

/**
 * Renders a discreet top status bar on Vercel Preview / Staging builds
 * so testers know the environment runs in read-only mode against Firestore.
 */
export function StagingBanner() {
  const [isStaging, setIsStaging] = useState(false);

  useEffect(() => {
    setIsStaging(isStagingReadOnlyClient());
  }, []);

  if (!isStaging) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="staging-banner"
      className="w-full bg-amber-100 dark:bg-amber-950/90 border-b border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2 text-center z-50"
    >
      <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
      <span>
        Ambiente de Homologação (Staging) — Somente leitura: gravações no banco estão bloqueadas neste preview.
      </span>
    </div>
  );
}
