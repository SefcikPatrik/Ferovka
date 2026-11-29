"use client";

import { useEffect, useState, type ReactNode } from "react";
import { allFree } from "@/lib/account";
import access from "@/data/access.json";

/** Renders children only while analyses are locked (no allFreeUntil promo running). Hidden during SSR/first paint. */
export default function WhenLocked({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    setLocked(!allFree());
    const until = Date.parse((access as { allFreeUntil?: string }).allFreeUntil ?? "");
    const ms = until - Date.now();
    if (ms > 0 && ms < 2 ** 31 - 1) {
      const t = setTimeout(() => setLocked(true), ms + 1000);
      return () => clearTimeout(t);
    }
  }, []);
  return locked ? <>{children}</> : null;
}
