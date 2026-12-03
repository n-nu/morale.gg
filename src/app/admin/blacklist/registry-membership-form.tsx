"use client";

import { useActionState } from "react";

import { changeRegistryMembershipAction } from "@/modules/moderation/server/registry-actions";

export function RegistryMembershipForm({
  playerId, operation, disabled = false,
}: {
  playerId: string;
  operation: "add" | "archive" | "restore";
  disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(changeRegistryMembershipAction, { error: null });
  const label = operation === "add" ? "Add to registry" : operation === "archive" ? "Archive entry" : "Restore entry";
  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="playerId" value={playerId} />
      <input type="hidden" name="operation" value={operation} />
      <label className="flex items-start gap-2 text-xs text-muted">
        <input type="checkbox" name="confirmed" value="yes" required disabled={disabled || pending} />
        {operation === "add" ? "Confirm registration only. No blacklist or performance changes."
          : operation === "archive" ? "Confirm archive. Notes, history, and statistical eligibility stay unchanged."
          : "Confirm restoration to active registry management. Moderation status stays unchanged."}
      </label>
      <button disabled={disabled || pending} className="rounded border border-edge-strong px-3 py-2 text-xs font-bold disabled:opacity-50">
        {pending ? "Saving..." : label}
      </button>
      {disabled && <p className="text-xs text-muted">Unblacklist this Player before archiving.</p>}
      {state.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
    </form>
  );
}
