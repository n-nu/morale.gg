"use client";

import { useActionState, useState } from "react";

import {
  reseedDemoDataAction,
  wipeStagingDataAction,
  type ReseedDemoDataResult,
  type WipeStagingDataResult,
} from "./maintenance-actions";

const WIPE_CONFIRMATION_PHRASE = "WIPE STAGING";

const initialWipeState: WipeStagingDataResult = { error: null, summary: null };
const initialReseedState: ReseedDemoDataResult = { error: null, counts: null };

function ModalShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-[10px] border border-edge bg-surface p-6">
        <h3 className="text-lg font-bold text-white">{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function DatabaseMaintenance() {
  const [openModal, setOpenModal] = useState<"wipe" | "reseed" | null>(null);
  const [confirmationText, setConfirmationText] = useState("");
  const [wipeState, wipeAction, wipePending] = useActionState(wipeStagingDataAction, initialWipeState);
  const [reseedState, reseedAction, reseedPending] = useActionState(reseedDemoDataAction, initialReseedState);
  const pending = wipePending || reseedPending;

  const reseedTotals = reseedState.counts
    ? Object.fromEntries(Object.entries(reseedState.counts).map(([kind, entry]) => [kind, entry.created + entry.reused]))
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setConfirmationText("");
            setOpenModal("wipe");
          }}
          className="rounded-md border border-red-400/60 bg-red-950/40 px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-red-200 disabled:opacity-60"
        >
          Wipe Staging Data
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setOpenModal("reseed")}
          className="rounded-md bg-gold px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-gold-ink disabled:opacity-60"
        >
          Reseed Demo Data
        </button>
      </div>

      {wipePending && <p role="status" className="text-sm text-muted">Wiping Staging data…</p>}
      {reseedPending && <p role="status" className="text-sm text-muted">Reseeding demo data…</p>}

      {!wipePending && wipeState.summary && (
        <div role="status" className="rounded-md border border-edge bg-background px-4 py-3 text-sm">
          <p className="font-bold text-white">Staging data wiped.</p>
          <p className="mt-2 text-muted">Removed:</p>
          <ul className="mt-1 list-inside list-disc text-muted">
            <li>{wipeState.summary.removed.players} Players</li>
            <li>{wipeState.summary.removed.units} Units ({wipeState.summary.removed.rootUnits} Root Nations)</li>
            <li>{wipeState.summary.removed.events} Events</li>
            <li>{wipeState.summary.removed.audits} Audits</li>
            <li>{wipeState.summary.removed.unitMemberships} memberships</li>
          </ul>
          <p className="mt-2 text-muted">
            Preserved: Auth users ({wipeState.summary.preserved.users}), Staging access grants (
            {wipeState.summary.preserved.stagingAccessGrants}), schema, and migrations.
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => setOpenModal("reseed")}
            className="mt-3 rounded-md bg-gold px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-gold-ink disabled:opacity-60"
          >
            Reseed Demo Data Now
          </button>
        </div>
      )}
      {!wipePending && wipeState.error && (
        <p role="alert" className="text-sm text-red-300">{wipeState.error}</p>
      )}

      {!reseedPending && reseedTotals && (
        <div role="status" className="rounded-md border border-edge bg-background px-4 py-3 text-sm">
          <p className="font-bold text-white">Demo data reseeded.</p>
          <p className="mt-2 text-muted">
            Nation: {reseedTotals.nations ?? 0} · Units: {reseedTotals.units ?? 0} · Players:{" "}
            {reseedTotals.players ?? 0} · Events: {reseedTotals.events ?? 0} · Finalized Audits:{" "}
            {reseedTotals.audits ?? 0}
          </p>
          <p className="mt-1 text-muted">The reseed is idempotent; existing demo records were reused, not duplicated.</p>
        </div>
      )}
      {!reseedPending && reseedState.error && (
        <p role="alert" className="text-sm text-red-300">{reseedState.error}</p>
      )}

      {openModal === "wipe" && (
        <ModalShell title="Wipe Staging Data?">
          <p className="mt-2 text-sm text-muted">
            This permanently removes application data from the Staging environment. This cannot be
            undone. Auth users, Staging access grants, the schema, and migrations are preserved.
          </p>
          <form
            action={wipeAction}
            onSubmit={() => {
              // The server action keeps running after the modal closes; the
              // section shows pending progress, then the result.
              setOpenModal(null);
              setConfirmationText("");
            }}
            className="mt-4 flex flex-col gap-3"
          >
            <label className="flex flex-col gap-2 text-sm text-muted">
              Type <span className="font-mono font-bold text-white">{WIPE_CONFIRMATION_PHRASE}</span> to continue
              <input
                name="confirmation"
                autoComplete="off"
                value={confirmationText}
                onChange={(event) => setConfirmationText(event.target.value)}
                className="rounded-md border border-edge bg-background px-3 py-2 text-white"
              />
            </label>
            <div className="mt-1 flex justify-end gap-3">
              <button
                type="button"
                disabled={wipePending}
                onClick={() => setOpenModal(null)}
                className="rounded-md border border-edge px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={wipePending || confirmationText.trim() !== WIPE_CONFIRMATION_PHRASE}
                className="rounded-md border border-red-400/60 bg-red-950/40 px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-red-200 disabled:opacity-50"
              >
                {wipePending ? "Wiping…" : "Permanently Wipe Staging Data"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {openModal === "reseed" && (
        <ModalShell title="Reseed Demo Data?">
          <p className="mt-2 text-sm text-muted">
            This will create or restore the standard synthetic demo dataset in Staging. The seed is
            additive and idempotent; it never deletes or duplicates records.
          </p>
          <form
            action={reseedAction}
            onSubmit={() => setOpenModal(null)}
            className="mt-4 flex justify-end gap-3"
          >
            <button
              type="button"
              disabled={reseedPending}
              onClick={() => setOpenModal(null)}
              className="rounded-md border border-edge px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reseedPending}
              className="rounded-md bg-gold px-4 py-2 text-sm font-bold uppercase tracking-[0.08em] text-gold-ink disabled:opacity-60"
            >
              {reseedPending ? "Reseeding…" : "Reseed"}
            </button>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
