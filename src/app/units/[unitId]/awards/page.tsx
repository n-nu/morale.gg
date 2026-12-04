import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAuthenticatedUserId } from "@/lib/website-admin";
import {
  archiveAwardAction,
  confirmAwardBoardAction,
  createAwardBoardAction,
  createAwardCategoryAction,
  createAwardVariantAction,
  deleteAwardCategoryAction,
  configureAwardGrantAuthoritiesAction,
  finalizeAwardBoardAction,
  permanentlyDeleteAwardAction,
  permanentlyDeleteAwardVariantAction,
  reactivateAwardAction,
  saveAwardBoardEntryAction,
  updateAwardCategoryAction,
  updateAwardVariantAction,
  moveAwardToCategoryAction,
} from "@/modules/units/server/actions";
import {
  getAwardFamilyStatistics,
  listAwardBoards,
  listAwardCategories,
  listAwardRecipients,
  listRootAwards,
} from "@/modules/units/server/awards";
import { canManageRootAwardCatalog, canGrantAwards } from "@/modules/units/server/authorization";
import { getUnitManagementData } from "@/modules/units/server/queries";

export const dynamic = "force-dynamic";

export default async function AwardsDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{ family?: string; awardPage?: string; registrySearch?: string }>;
}) {
  const [{ unitId }, query, userId] = await Promise.all([
    params,
    searchParams,
    getAuthenticatedUserId(),
  ]);
  if (!userId) notFound();
  const unit = await getUnitManagementData(unitId);
  if (!unit?.rootUnitId) notFound();
  const rootUnitId = unit.rootUnitId;
  const [canCreate, canGrant] = await Promise.all([
    canManageRootAwardCatalog(userId, rootUnitId),
    canGrantAwards(userId, unitId),
  ]);
  if (!canCreate && !canGrant) notFound();

  const [categories, playerAwards, unitAwards, boards] = await Promise.all([
    canCreate ? listAwardCategories(rootUnitId) : Promise.resolve([]),
    canCreate ? listRootAwards(rootUnitId, "PLAYER") : Promise.resolve([]),
    canCreate ? listRootAwards(rootUnitId, "UNIT") : Promise.resolve([]),
    canGrant ? listAwardBoards(rootUnitId) : Promise.resolve([]),
  ]);
  const families = [...playerAwards, ...unitAwards];
  const selectedFamilyId = query.family && families.some((family) => family.id === query.family)
    ? query.family
    : families[0]?.id;
  const familyStats = selectedFamilyId
    ? await getAwardFamilyStatistics(selectedFamilyId)
    : null;
  const registryPage = Math.max(1, Number.parseInt(query.awardPage ?? "1", 10) || 1);
  const registry = await listAwardRecipients({
    awardId: selectedFamilyId,
    search: query.registrySearch,
    page: registryPage,
    pageSize: 25,
  });

  return (
    <main className="units-management-shell">
      <nav aria-label="Breadcrumb" className="units-back">
        <Link href={`/units/${encodeURIComponent(unitId)}/manage`}>Unit management</Link>
        <span aria-hidden="true"> / </span>
        <span>Awards</span>
      </nav>
      <header className="units-management-header">
        <div className="units-management-heading">
          <div>
            <p className="units-eyebrow">Award administration</p>
            <h1>Awards Dashboard</h1>
            <p className="units-management-subtitle">{unit.name}</p>
          </div>
        </div>
      </header>

      <nav className="units-management-nav" aria-label="Award dashboard sections">
        <ul>
          <li><a href="#award-library">Award Library</a></li>
          <li><a href="#award-boards">Award Boards</a></li>
          <li><a href="#award-statistics">Award Statistics</a></li>
          <li><a href="#award-registry">Award Registry</a></li>
        </ul>
      </nav>

      {canCreate ? (
        <section id="award-library" className="units-management-section">
          <div className="units-section-title"><h2>Award Library</h2></div>

          <div className="units-management-stack">
            <form action={createAwardCategoryAction} className="units-management-inline-form">
              <input type="hidden" name="unitId" value={rootUnitId} />
              <label className="units-management-label">Category name
                <input className="units-management-input" name="name" required maxLength={128} />
              </label>
              <label className="units-management-label">Order
                <input className="units-management-input" name="sortOrder" type="number" defaultValue={categories.length + 1} required />
              </label>
              <button className="units-management-button" type="submit">Add category</button>
            </form>

            <ol aria-label="Award categories" className="units-catalog-list">
              {categories.map((category) => (
                <li key={category.id} className="units-award-row">
                  <form action={deleteAwardCategoryAction} className="units-management-inline-form">
                    <input type="hidden" name="unitId" value={rootUnitId} />
                    <input type="hidden" name="categoryId" value={category.id} />
                    <button className="units-management-danger-button" type="submit">Delete category; move Awards to Uncategorized</button>
                  </form>
                  <form action={updateAwardCategoryAction} className="units-management-inline-form">
                    <input type="hidden" name="unitId" value={rootUnitId} />
                    <input type="hidden" name="categoryId" value={category.id} />
                    <label className="units-management-label">Name
                      <input className="units-management-input" name="name" defaultValue={category.name} required />
                    </label>
                    <label className="units-management-label">Order
                      <input className="units-management-input" name="sortOrder" type="number" defaultValue={category.sortOrder} required />
                    </label>
                    <button className="units-management-button" type="submit">Save</button>
                  </form>
                  <form action={moveAwardToCategoryAction} className="units-management-inline-form">
                    <input type="hidden" name="unitId" value={rootUnitId} />
                    <label className="units-management-label">Move award
                      <select className="units-management-input" name="awardId" required defaultValue="">
                        <option value="" disabled>Select Award</option>
                        {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                      </select>
                    </label>
                    <input type="hidden" name="categoryId" value={category.id} />
                    <button className="units-management-button" type="submit">Move into category</button>
                  </form>
                  <form action={createAwardVariantAction} className="units-management-inline-form">
                    <input type="hidden" name="rootUnitId" value={rootUnitId} />
                    <label className="units-management-label">Award
                      <select className="units-management-input" name="awardId" required defaultValue="">
                        <option value="" disabled>Select Award</option>
                        {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                      </select>
                    </label>
                    <label className="units-management-label">Variant
                      <input className="units-management-input" name="name" required />
                    </label>
                    <input type="hidden" name="sortOrder" value={0} />
                    <button className="units-management-button" type="submit">Add variant</button>
                  </form>
                </li>
              ))}
            </ol>

            {families.map((family) => (
              <article key={family.id} className="units-management-catalog">
                <div className="units-catalog-heading">
                  <h3>{family.name}</h3>
                  <span className="units-muted">{family.quantityAwarded} granted</span>
                </div>
                {family.imageRef ? <Image src={family.imageRef} alt="" width={64} height={64} unoptimized /> : null}
                <form action={configureAwardGrantAuthoritiesAction} className="units-management-form">
                  <input type="hidden" name="rootUnitId" value={rootUnitId} />
                  <input type="hidden" name="awardId" value={family.id} />
                  <label className="units-management-label">Granting policy
                    <select className="units-management-input" name="grantPolicy" defaultValue="DELEGATED">
                      <option value="DELEGATED">Delegated</option>
                      <option value="ISSUER_CONTROLLED">Issuer controlled</option>
                      <option value="CUSTOM_AUTHORITIES">Custom authorities</option>
                    </select>
                  </label>
                  <label className="units-management-label">Custom authority Unit IDs
                    <input className="units-management-input" name="authorityUnitId" placeholder="Persistent Unit ID" />
                  </label>
                  <button className="units-management-button" type="submit">Save policy</button>
                </form>
                <div className="units-management-inline-form">
                  <form action={archiveAwardAction}>
                    <input type="hidden" name="rootUnitId" value={rootUnitId} />
                    <input type="hidden" name="awardId" value={family.id} />
                    <button className="units-management-button" type="submit">Archive</button>
                  </form>
                  <form action={reactivateAwardAction}>
                    <input type="hidden" name="rootUnitId" value={rootUnitId} />
                    <input type="hidden" name="awardId" value={family.id} />
                    <button className="units-management-button" type="submit">Reactivate</button>
                  </form>
                  <form action={permanentlyDeleteAwardAction}>
                    <input type="hidden" name="rootUnitId" value={rootUnitId} />
                    <input type="hidden" name="awardId" value={family.id} />
                    <button className="units-management-danger-button" type="submit">Permanently delete</button>
                  </form>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {canGrant ? (
        <section id="award-boards" className="units-management-section">
          <div className="units-section-title"><h2>Award Boards</h2></div>
          <form action={createAwardBoardAction} className="units-management-inline-form">
            <input type="hidden" name="unitId" value={unitId} />
            <label className="units-management-label">Board name
              <input className="units-management-input" name="name" required maxLength={128} />
            </label>
            <button className="units-management-button" type="submit">Create draft</button>
          </form>
          {boards.map((board) => (
            <article key={board.id} className="units-management-catalog">
              <h3>{board.name} <span className="units-muted">{board.status}</span></h3>
              {board.entries.map((entry) => (
                <p key={entry.id}>{entry.quantity} × {entry.award.name} — {entry.variant.name}</p>
              ))}
              {board.status !== "FINALIZED" ? (
                <div className="units-management-stack">
                  {board.status === "DRAFT" ? (
                  <form action={saveAwardBoardEntryAction} className="units-management-form">
                    <input type="hidden" name="unitId" value={unitId} />
                    <input type="hidden" name="boardId" value={board.id} />
                    <label className="units-management-label">Award
                      <select className="units-management-input" name="awardId" required defaultValue="">
                        <option value="" disabled>Select Award</option>
                        {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                      </select>
                    </label>
                    <label className="units-management-label">Variant ID
                      <input className="units-management-input" name="variantId" required />
                    </label>
                    <label className="units-management-label">Recipient Player ID
                      <input className="units-management-input" name="playerId" />
                    </label>
                    <label className="units-management-label">Recipient Unit ID
                      <input className="units-management-input" name="recipientUnitId" />
                    </label>
                    <label className="units-management-label">Quantity
                      <input className="units-management-input" name="quantity" type="number" min={1} max={100} defaultValue={1} required />
                    </label>
                    <label className="units-management-label">
                      <input type="checkbox" name="exclusiveReplacement" value="true" /> Exclusive variant replacement
                    </label>
                    <button className="units-management-button" type="submit">Save entry</button>
                  </form>
                  ) : null}
                  {board.status === "DRAFT" ? (
                    <form action={confirmAwardBoardAction}>
                      <input type="hidden" name="unitId" value={unitId} />
                      <input type="hidden" name="boardId" value={board.id} />
                      <button className="units-management-button" type="submit">Confirm draft</button>
                    </form>
                  ) : null}
                  {board.status === "CONFIRMED" ? (
                  <form action={finalizeAwardBoardAction}>
                    <input type="hidden" name="unitId" value={unitId} />
                    <input type="hidden" name="boardId" value={board.id} />
                    <button className="units-management-danger-button" type="submit">Confirm and finalize distribution</button>
                  </form>
                  ) : null}
                </div>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}

      <section id="award-statistics" className="units-management-section">
        <div className="units-section-title"><h2>Award Statistics</h2></div>
        {families.map((family) => (
          <Link key={family.id} href={`?family=${encodeURIComponent(family.id)}#award-statistics`} className="units-management-link">
            {family.name}
          </Link>
        ))}
        {familyStats ? (
          <>
            <dl className="units-management-summary">
              <div><dt>Unique active recipients</dt><dd>{familyStats.uniqueActiveRecipients}</dd></div>
              <div><dt>Active instances</dt><dd>{familyStats.activeAwardedInstances}</dd></div>
              <div><dt>Lifetime grants</dt><dd>{familyStats.lifetimeGrantedInstances}</dd></div>
              <div><dt>Revoked</dt><dd>{familyStats.revokedInstances}</dd></div>
              <div><dt>Superseded</dt><dd>{familyStats.supersededInstances}</dd></div>
              <div><dt>Variants</dt><dd>{familyStats.variantCount}</dd></div>
            </dl>
            <table className="units-management-table">
              <thead><tr><th>Variant</th><th>Active recipients</th><th>Active instances</th><th>Variant controls</th></tr></thead>
              <tbody>
                {familyStats.variantDistribution.map((variant) => (
                  <tr key={variant.id}>
                    <td>{variant.name}</td>
                    <td>{variant.uniqueActiveRecipients}</td>
                    <td>{variant.activeInstances}</td>
                    <td>
                      <form action={updateAwardVariantAction} className="units-management-inline-form">
                        <input type="hidden" name="rootUnitId" value={rootUnitId} />
                        <input type="hidden" name="variantId" value={variant.id} />
                        <input className="units-management-input" name="name" defaultValue={variant.name} maxLength={128} required />
                        <input className="units-management-input" name="sortOrder" type="number" defaultValue={variant.sortOrder} required />
                        <input type="hidden" name="imageRef" value={variant.imageRef ?? ""} />
                        <input type="hidden" name="description" value={variant.description ?? ""} />
                        <button className="units-management-button" type="submit">Save variant</button>
                      </form>
                      <form action={permanentlyDeleteAwardVariantAction}>
                        <input type="hidden" name="rootUnitId" value={rootUnitId} />
                        <input type="hidden" name="variantId" value={variant.id} />
                        <button className="units-management-danger-button" type="submit">Permanently delete variant</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : <p className="units-management-empty">No Award selected.</p>}
      </section>

      <section id="award-registry" className="units-management-section">
        <div className="units-section-title"><h2>Award Registry</h2></div>
        <form method="get" className="units-management-inline-form">
          {selectedFamilyId ? <input type="hidden" name="family" value={selectedFamilyId} /> : null}
          <label className="units-management-label">Search recipients
            <input className="units-management-input" name="registrySearch" defaultValue={query.registrySearch ?? ""} />
          </label>
          <button className="units-management-button" type="submit">Search</button>
        </form>
        <table className="units-management-table">
          <thead><tr><th>Recipient</th><th>Type</th><th>Quantity</th><th>Latest grant</th></tr></thead>
          <tbody>
            {registry.items.map((recipient) => (
              <tr key={recipient.key}>
                <td>
                  {recipient.recipientType === "PLAYER"
                    ? <Link href={`/players/${encodeURIComponent(recipient.recipientId ?? "")}`}>{recipient.name}</Link>
                    : <Link href={`/units/${encodeURIComponent(recipient.recipientId ?? "")}`}>{recipient.name}</Link>}
                </td>
                <td>{recipient.recipientType}</td>
                <td>{recipient.quantity}</td>
                <td>{recipient.latestGrantedAt.toISOString().slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {registry.totalPages > 1 ? (
          <nav aria-label="Award registry pages" className="units-management-inline-form">
            {Array.from({ length: registry.totalPages }, (_, index) => index + 1).map((page) => (
              <Link key={page} href={`?family=${encodeURIComponent(selectedFamilyId ?? "")}&awardPage=${page}&registrySearch=${encodeURIComponent(query.registrySearch ?? "")}#award-registry`}>
                {page}
              </Link>
            ))}
          </nav>
        ) : null}
      </section>
    </main>
  );
}
