"use client";

import { LockIcon } from "@/components/LockedReport";
import { useAllFree } from "@/lib/account";

/** "Zadarmo" / "Prémiová" chip of an analysis; during the allFreeUntil promo every analysis is free. */
export default function AccessChip({ free }: { free: boolean }) {
  const promo = useAllFree();
  return free || promo ? (
    <span className="chip-stat">Zadarmo</span>
  ) : (
    <span className="chip-stat">
      <LockIcon /> Prémiová
    </span>
  );
}
