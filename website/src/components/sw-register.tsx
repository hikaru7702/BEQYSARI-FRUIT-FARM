"use client";

import { useEffect } from "react";

export function SwRegister() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // PWA opsional di lingkungan non-HTTPS; aplikasi tetap berfungsi.
    });
  }, []);
  return null;
}
