"use client";

import { useActionState } from "react";

import { redeemStagingAccessAction, type RedeemStagingResult } from "./actions";

const initialState: RedeemStagingResult = { error: null };

export function RedeemStagingAccessForm() {
  const [state, action, pending] = useActionState(redeemStagingAccessAction, initialState);

  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-2 text-sm font-bold text-white">
        Access Code
        <input
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX"
          className="rounded-md border border-edge bg-background px-4 py-3 font-mono text-base font-bold uppercase tracking-[0.12em] text-white"
          required
        />
      </label>
      {state.error && (
        <p role="alert" className="rounded-md border border-edge bg-surface px-4 py-3 text-sm text-muted">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-gold px-4 py-3 text-sm font-bold uppercase tracking-[0.08em] text-gold-ink disabled:opacity-60"
      >
        {pending ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}
