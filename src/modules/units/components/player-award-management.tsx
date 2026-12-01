"use client";

import { useId, useState, type ReactNode } from "react";

export function PlayerAwardManagement({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = `player-award-management-${useId()}`;

  return (
    <div className="mt-4">
      <button
        type="button"
        className="units-management-button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        Manage Awards
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="units-disclosure-panel mt-3"
        role="region"
        aria-label="Manage Player Awards"
      >
        {children}
      </div>
    </div>
  );
}
