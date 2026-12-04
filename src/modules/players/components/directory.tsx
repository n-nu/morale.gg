import Link from "next/link";
import { PlayerIdentity } from "./player-identity";
import { playerIdDescription, type PlayerIdentityPresentation } from "../identity";

export type PlayerDirectoryEntry = PlayerIdentityPresentation & {
  blacklistClassification?: "CHEATING" | "OTHER" | null;
};

export function PlayerDirectory({ players }: { players: PlayerDirectoryEntry[] }) {
  return (
    <ul className="divide-y divide-edge border-y border-edge">
      {players.map((player) => (
        <li key={player.playerId} className="py-3">
          <Link
            className={`font-semibold underline decoration-edge-strong underline-offset-4 hover:text-gold ${player.blacklistClassification ? "text-red-700" : "text-foreground"}`}
            href={`/players/${player.playerId}`}
            aria-label={player.blacklistClassification ? "Currently blacklisted by community administration" : undefined}
          >
            <PlayerIdentity identity={player} />
          </Link>
          <p className="mt-1 break-all font-mono text-sm text-muted">
            {playerIdDescription(player.playerId)}
          </p>
        </li>
      ))}
    </ul>
  );
}