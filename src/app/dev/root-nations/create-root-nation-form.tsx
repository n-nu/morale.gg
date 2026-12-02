"use client";

import Link from "next/link";
import { useActionState } from "react";

import { createRootNationAction, type CreateRootNationResult } from "./actions";

const initialState: CreateRootNationResult = { error: null, created: null };

function field(label: string, input: React.ReactNode) {
  return (
    <label className="flex flex-col gap-2 text-sm text-muted">
      {label}
      {input}
    </label>
  );
}

const inputClass = "rounded-md border border-edge bg-background px-3 py-2 text-white";

export function CreateRootNationForm() {
  const [state, action, pending] = useActionState(createRootNationAction, initialState);

  return (
    <div className="rounded-[10px] border border-edge bg-surface p-5">
      <h2 className="text-lg font-bold text-white">Create Root Nation</h2>
      <p className="mt-1 text-sm text-muted">
        Creates a new top-level Nation and assigns an existing website account as its initial
        Commander. That account can then manage and build out the Nation&apos;s hierarchy; it does
        not become a website administrator.
      </p>
      <form action={action} className="mt-4 grid gap-4 md:grid-cols-2">
        {field("Nation name", <input name="name" required maxLength={100} className={inputClass} />)}
        {field(
          "Initial administrator (website account email)",
          <input name="commanderEmail" type="email" required maxLength={254} className={inputClass} />,
        )}
        {field(
          "Description (optional)",
          <textarea name="description" maxLength={2000} rows={2} className={inputClass} />,
        )}
        {field(
          "Emblem image (site path or HTTPS URL, optional)",
          <input name="imageRef" className={inputClass} />,
        )}
        {field(
          "Discord invite (optional)",
          <input name="discordInvite" className={inputClass} />,
        )}
        {field(
          "External group link (optional)",
          <input name="groupLink" className={inputClass} />,
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-gold px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-gold-ink disabled:opacity-60 md:w-fit"
        >
          {pending ? "Creating…" : "Create Root Nation"}
        </button>
      </form>
      {state.error && <p role="alert" className="mt-4 text-sm text-red-300">{state.error}</p>}
      {state.created && (
        <p role="status" className="mt-4 rounded-md border border-gold/50 bg-background px-4 py-3 text-sm text-white">
          Root Nation <span className="font-bold">{state.created.name}</span> was created.{" "}
          <Link
            href={`/units/${encodeURIComponent(state.created.id)}`}
            className="font-bold text-gold hover:underline"
          >
            Open the new Nation
          </Link>
        </p>
      )}
    </div>
  );
}
