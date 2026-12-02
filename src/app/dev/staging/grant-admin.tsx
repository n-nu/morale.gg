"use client";

import { useActionState, useRef } from "react";

import {
  createStagingGrantAction,
  deleteStagingGrantAction,
  revokeStagingGrantAction,
  type CreateStagingGrantResult,
} from "./actions";

const initialState: CreateStagingGrantResult = { error: null, plaintextCode: null };

export function CreateStagingGrantForm() {
  const [state, action, pending] = useActionState(createStagingGrantAction, initialState);

  return (
    <div className="rounded-[10px] border border-edge bg-surface p-5">
      <h2 className="text-lg font-bold text-white">Create access grant</h2>
      <form action={action} className="mt-4 grid gap-4 md:grid-cols-3">
        <label className="flex flex-col gap-2 text-sm text-muted">
          Label / purpose
          <input name="label" required className="rounded-md border border-edge bg-background px-3 py-2 text-white" />
        </label>
        <label className="flex flex-col gap-2 text-sm text-muted">
          Expires in (days)
          <input name="expirationDays" type="number" min="1" max="30" defaultValue="7" required className="rounded-md border border-edge bg-background px-3 py-2 text-white" />
        </label>
        <label className="flex flex-col gap-2 text-sm text-muted">
          Maximum redemptions
          <input name="maximumRedemptions" type="number" min="1" placeholder="Unlimited" className="rounded-md border border-edge bg-background px-3 py-2 text-white" />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-gold px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-gold-ink disabled:opacity-60 md:w-fit"
        >
          {pending ? "Creating…" : "Create grant"}
        </button>
      </form>
      {state.error && <p role="alert" className="mt-4 text-sm text-red-300">{state.error}</p>}
      {state.plaintextCode && (
        <div className="mt-4 rounded-md border border-gold/50 bg-background px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-gold">Access code — copy it now</p>
          <p className="mt-1 select-all font-mono text-xl font-bold tracking-[0.14em] text-white">
            {state.plaintextCode}
          </p>
          <p className="mt-1 text-xs text-muted">This code cannot be recovered later.</p>
        </div>
      )}
    </div>
  );
}

export function RevokeStagingGrantForm({ grantId }: { grantId: string }) {
  return (
    <form action={revokeStagingGrantAction}>
      <input type="hidden" name="grantId" value={grantId} />
      <button type="submit" className="rounded-md border border-edge px-3 py-2 text-xs font-bold text-white">
        Revoke
      </button>
    </form>
  );
}

export function DeleteStagingGrantForm({ grantId }: { grantId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="rounded-md border border-edge px-3 py-2 text-xs font-bold text-white">
        Delete
      </button>
      <dialog ref={dialog} aria-labelledby={`delete-title-${grantId}`} className="m-auto rounded-[10px] border border-edge bg-surface p-6 text-white backdrop:bg-black/70">
        <h2 id={`delete-title-${grantId}`} className="text-lg font-bold">Delete revoked access code?</h2>
        <p className="mt-2 text-sm text-muted">This permanently removes the revoked grant from the Staging access-code list.</p>
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" onClick={() => dialog.current?.close()} className="rounded-md border border-edge px-4 py-2 text-sm font-bold">Cancel</button>
          <form action={deleteStagingGrantAction}>
            <input type="hidden" name="grantId" value={grantId} />
            <button type="submit" className="rounded-md bg-red-800 px-4 py-2 text-sm font-bold">Delete</button>
          </form>
        </div>
      </dialog>
    </>
  );
}
