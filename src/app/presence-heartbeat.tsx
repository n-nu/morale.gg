"use client";

import { useEffect } from "react";

export function PresenceHeartbeat() {
  useEffect(() => {
    const timer = window.setInterval(() => {
      fetch("/api/auth/session", { cache: "no-store" })
        .then((response) => {
          if (!response.ok) console.error("Presence heartbeat failed:", response.status);
        })
        .catch((error: unknown) => console.error("Presence heartbeat failed:", error));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
