"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

// Only needed when a key is missing
const MissingKeysDialogContent = dynamic(() =>
  import("@/components/missing-keys-dialog-content").then((mod) => mod.MissingKeysDialogContent)
);

export function MissingKeysDialog() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{
    deepresearchKeyPresent: boolean;
    mapboxKeyPresent: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Fetch environment status
        const envRes = await fetch("/api/env-status", { cache: "no-store" });
        if (!envRes.ok) throw new Error("Failed to fetch env status");
        const envData = await envRes.json();

        if (!cancelled) {
          setStatus(envData);

          const missing =
            !envData.deepresearchKeyPresent ||
            !envData.mapboxKeyPresent;

          // Only show dialog if API keys are missing
          if (missing) setOpen(true);
        }
      } catch (e) {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!status) return null;

  const missingDeepResearch = !status.deepresearchKeyPresent;
  const missingMapbox = !status.mapboxKeyPresent;

  // Don't show if no API key issues
  if (!missingDeepResearch && !missingMapbox) return null;

  return (
    <MissingKeysDialogContent
      open={open}
      onOpenChange={setOpen}
      missingDeepResearch={missingDeepResearch}
      missingMapbox={missingMapbox}
    />
  );
}
