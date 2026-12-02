"use client";

import { useActionState } from "react";

import type { GameVersionActionState } from "./actions";

type Action = (previous: GameVersionActionState, data: FormData) => Promise<GameVersionActionState>;

export function GameVersionEditor({
  version,
  previewAction,
  updateAction,
}: {
  version: {
    id: string;
    name: string;
    shortLabel: string | null;
    effectiveAt: Date;
    description: string | null;
  };
  previewAction: Action;
  updateAction: Action;
}) {
  const initial: GameVersionActionState = { ok: false, message: "" };
  const [previewState, runPreview] = useActionState(previewAction, initial);
  const [updateState, runUpdate] = useActionState(updateAction, initial);

  return (
    <form action={runUpdate} className="mt-3 grid gap-3 rounded border border-edge p-4 sm:grid-cols-2">
      <input type="hidden" name="versionId" value={version.id} />
      <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">
        Name
        <input name="name" required defaultValue={version.name} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">
        Short label
        <input name="shortLabel" defaultValue={version.shortLabel ?? ""} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">
        Effective date
        <input
          name="effectiveAt"
          required
          type="date"
          defaultValue={version.effectiveAt.toISOString().slice(0, 10)}
          className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted sm:col-span-2">
        Notes
        <textarea name="description" rows={2} defaultValue={version.description ?? ""} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" />
      </label>
      <label className="flex items-center gap-2 text-sm text-muted sm:col-span-2">
        <input type="checkbox" name="confirmed" value="true" />
        I confirm this consequential effective-date change
      </label>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" formAction={runPreview} className="rounded border border-edge-strong px-3 py-2 text-sm font-bold">
          Preview impact
        </button>
        <button type="submit" className="rounded bg-gold px-3 py-2 text-sm font-bold text-gold-ink">
          Save
        </button>
      </div>
      {previewState.message ? <p role="status" className="text-sm text-muted sm:col-span-2">{previewState.message}</p> : null}
      {updateState.message ? <p role="status" className="text-sm text-muted sm:col-span-2">{updateState.message}</p> : null}
    </form>
  );
}
