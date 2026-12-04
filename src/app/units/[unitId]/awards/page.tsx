import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAuthenticatedUserId } from "@/lib/website-admin";
import {
  archiveAwardAction,
  archiveAwardBoardAction,
  confirmAwardBoardAction,
  createAwardAction,
  createAwardBoardAction,
  createAwardCategoryAction,
  createAwardVariantAction,
  configureAwardGrantAuthoritiesAction,
  finalizeAwardBoardAction,
  permanentlyDeleteAwardAction,
  permanentlyDeleteAwardVariantAction,
  reactivateAwardAction,
  saveAwardBoardEntryAction,
  returnAwardBoardForRevisionAction,
  updateAwardAction,
  updateAwardCategoryAction,
  updateAwardVariantAction,
} from "@/modules/units/server/actions";
import {
  getAwardFamilyStatistics,
  listAwardBoards,
  listAwardCategories,
  listAwardRecipients,
  listRootAwards,
  listAwardBoardOptions,
} from "@/modules/units/server/awards";
import {
  canManageRootAwardCatalog,
  canManageAwards,
  canPrepareAwardBoards,
} from "@/modules/units/server/authorization";
import { getUnitManagementData } from "@/modules/units/server/queries";

export const dynamic = "force-dynamic";

type DashboardView = "awards" | "boards" | "recipients" | "history";

export default async function AwardsDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{
    view?: string;
    family?: string;
    awardPage?: string;
    registrySearch?: string;
    awardSearch?: string;
    archived?: string;
  }>;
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
  const [canCreate, canGrant, canBoard] = await Promise.all([
    canManageRootAwardCatalog(userId, rootUnitId),
    canManageAwards(userId, unitId),
    canPrepareAwardBoards(userId, unitId),
  ]);
  if (!canCreate && !canGrant && !canBoard) notFound();

  const [categories, playerAwards, unitAwards, boardOptions, boards] = await Promise.all([
    canCreate ? listAwardCategories(rootUnitId) : Promise.resolve([]),
    canCreate ? listRootAwards(rootUnitId, "PLAYER") : Promise.resolve([]),
    canCreate ? listRootAwards(rootUnitId, "UNIT") : Promise.resolve([]),
    canGrant || canBoard ? listAwardBoardOptions(unitId) : Promise.resolve([]),
    canGrant || canBoard ? listAwardBoards(unitId) : Promise.resolve([]),
  ]);
  const families = canCreate
    ? [...playerAwards, ...unitAwards]
    : boardOptions;
  const selectedFamilyId =
    query.family && families.some((family) => family.id === query.family)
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

  const view: DashboardView =
    query.view === "boards" || query.view === "recipients" || query.view === "history"
      ? query.view
      : "awards";

  const awardSearch = (query.awardSearch ?? "").trim().toLowerCase();
  const showArchived = query.archived === "true";
  const visibleFamilies = families.filter((family) => {
    if (!showArchived && family.archivedAt) return false;
    if (!awardSearch) return true;
    return family.name.toLowerCase().includes(awardSearch)
      || family.description?.toLowerCase().includes(awardSearch);
  });
  const playerFamilies = visibleFamilies.filter((family) => family.category === "PLAYER");
  const unitFamilies = visibleFamilies.filter((family) => family.category === "UNIT");
  const finalizedBoards = boards.filter((board) => board.status === "FINALIZED");
  const draftBoards = boards.filter((board) => board.status === "DRAFT" || board.status === "CONFIRMED");
  const submittedBoards = boards.filter((board) => board.status === "SUBMITTED");

  return (
    <main className="units-management-shell award-dashboard">
      <nav aria-label="Breadcrumb" className="units-back">
        <Link href={`/units/${encodeURIComponent(unitId)}/manage`}>Unit management</Link>
        <span aria-hidden="true"> / </span>
        <span>Awards</span>
      </nav>

      <header className="units-management-header award-dashboard-header">
        <div>
          <p className="units-eyebrow">Award administration</p>
          <h1>Awards Dashboard</h1>
          <p className="units-management-subtitle">{unit.name}</p>
        </div>
        {unit.parent ? (
          <Link
            className="award-context-link"
            href={`/units/${encodeURIComponent(unit.parent.id)}/awards`}
          >
            Parent Unit: {unit.parent.name}
          </Link>
        ) : null}
      </header>

      <nav className="units-management-nav award-dashboard-nav" aria-label="Award dashboard sections">
        <ul>
          {canCreate ? (
            <li><Link href={`?view=awards`} aria-current={view === "awards" ? "page" : undefined}>Manage Awards</Link></li>
          ) : null}
          {canGrant || canBoard ? (
            <li><Link href={`?view=boards`} aria-current={view === "boards" ? "page" : undefined}>Award Boards</Link></li>
          ) : null}
          {(canCreate || canGrant) ? (
            <li><Link href={`?view=recipients`} aria-current={view === "recipients" ? "page" : undefined}>Recipients</Link></li>
          ) : null}
          {(canCreate || canGrant) ? (
            <li><Link href={`?view=history`} aria-current={view === "history" ? "page" : undefined}>History</Link></li>
          ) : null}
        </ul>
      </nav>

      {view === "awards" && canCreate ? (
        <section className="award-dashboard-section" aria-labelledby="manage-awards-heading">
          <div className="award-section-heading">
            <div>
              <p className="units-eyebrow">Award library</p>
              <h2 id="manage-awards-heading">Manage Awards</h2>
            </div>
            <details className="award-create-panel">
              <summary className="units-management-button">Create Award</summary>
              <form action={createAwardAction} className="award-create-form">
                <input type="hidden" name="rootUnitId" value={rootUnitId} />
                <input type="hidden" name="sortOrder" value={families.length + 1} />
                <label className="units-management-label">Award name
                  <input className="units-management-input" name="name" required maxLength={100} />
                </label>
                <label className="units-management-label">Recipient type
                  <select className="units-management-input" name="category" required>
                    <option value="PLAYER">Player</option>
                    <option value="UNIT">Unit</option>
                  </select>
                </label>
                <label className="units-management-label">Description
                  <textarea className="units-management-input" name="description" rows={3} maxLength={2000} />
                </label>
                <label className="units-management-label">Image URL or path
                  <input className="units-management-input" name="imageRef" placeholder="/maps/..." />
                </label>
                <label className="units-management-label">Award rules
                  <select className="units-management-input" name="possessionPolicy" defaultValue="COLLECTIBLE">
                    <option value="COLLECTIBLE">Unique: hold only one of this Award</option>
                    <option value="EXCLUSIVE">Exclusive: only one variant at a time</option>
                    <option value="REPEATABLE">Repeatable: hold multiple copies</option>
                  </select>
                </label>
                <label className="units-management-label">Issuing Unit
                  <select className="units-management-input" name="issuingUnitId" defaultValue={unitId}>
                    <option value={unitId}>{unit.name}</option>
                  </select>
                </label>
                <button className="units-management-button" type="submit">Create Award</button>
              </form>
            </details>
          </div>

          <form method="get" className="award-filter-bar">
            <input type="hidden" name="view" value="awards" />
            <label className="units-management-label">Search Awards
              <input className="units-management-input" name="awardSearch" defaultValue={query.awardSearch ?? ""} />
            </label>
            <label className="award-check">
              <input type="checkbox" name="archived" value="true" defaultChecked={showArchived} />
              Show archived Awards
            </label>
            <button className="units-management-button" type="submit">Apply</button>
          </form>

          <details className="award-precedence">
            <summary>Edit Categories and Precedence</summary>
            <div className="award-precedence-grid">
              <form action={createAwardCategoryAction} className="award-precedence-form">
                <input type="hidden" name="unitId" value={rootUnitId} />
                <label className="units-management-label">Category name
                  <input className="units-management-input" name="name" required maxLength={128} />
                </label>
                <input type="hidden" name="sortOrder" value={categories.length + 1} />
                <button className="units-management-button" type="submit">Create category</button>
              </form>
              {categories.map((category) => (
                <form key={category.id} action={updateAwardCategoryAction} className="award-precedence-form">
                  <input type="hidden" name="unitId" value={rootUnitId} />
                  <input type="hidden" name="categoryId" value={category.id} />
                  <label className="units-management-label">Category
                    <input className="units-management-input" name="name" defaultValue={category.name} required />
                  </label>
                  <label className="units-management-label">Display order
                    <input className="units-management-input" name="sortOrder" type="number" defaultValue={category.sortOrder} required />
                  </label>
                  <button className="units-management-button" type="submit">Save</button>
                </form>
              ))}
            </div>
          </details>

          {[
            { title: "Unit Awards", items: unitFamilies },
            { title: "Player Awards", items: playerFamilies },
          ].map((section) => (
            <details key={section.title} open className="award-library-section">
              <summary>
                <span>{section.title}</span>
                <span className="award-count">{section.items.length}</span>
              </summary>
              {section.items.length === 0 ? (
                <p className="units-management-empty">No Awards match this view.</p>
              ) : (
                <div className="award-medal-list">
                  {section.items.map((family) => (
                    <article key={family.id} className="award-medal-row">
                      <div className="award-medal-image">
                        {family.imageRef ? (
                          <Image src={family.imageRef} alt="" width={72} height={72} unoptimized />
                        ) : (
                          <span aria-label="No Award image">—</span>
                        )}
                      </div>
                      <div className="award-medal-main">
                        <div className="award-medal-title">
                          <h3>{family.name}</h3>
                          {family.archivedAt ? <span className="award-status archived">Archived</span> : null}
                        </div>
                        <p>
                          {family.issuingUnit?.name ? `Issued by ${family.issuingUnit.name}` : `Managed by ${unit.name}`}
                        </p>
                        <div className="award-medal-meta">
                          <span>{family.variants.length} {family.variants.length === 1 ? "variant" : "variants"}</span>
                          <span>{family.possessionPolicy === "COLLECTIBLE" ? "Unique award" : family.possessionPolicy === "EXCLUSIVE" ? "Exclusive variants" : "Repeatable"}</span>
                          <span>{family.quantityAwarded} active recipients</span>
                        </div>
                      </div>
                      <details className="award-medal-actions">
                        <summary>Edit Award</summary>
                        <div className="award-edit-grid">
                          <form action={updateAwardAction} className="award-edit-form">
                            <input type="hidden" name="rootUnitId" value={rootUnitId} />
                            <input type="hidden" name="awardId" value={family.id} />
                            <input type="hidden" name="category" value={family.category} />
                            <label className="units-management-label">Award name
                              <input className="units-management-input" name="name" defaultValue={family.name} required maxLength={100} />
                            </label>
                            <label className="units-management-label">Description
                              <textarea className="units-management-input" name="description" rows={3} defaultValue={family.description ?? ""} maxLength={2000} />
                            </label>
                            <label className="units-management-label">Image URL or path
                              <input className="units-management-input" name="imageRef" defaultValue={family.imageRef ?? ""} />
                            </label>
                            <label className="units-management-label">Award rules
                              <select className="units-management-input" name="possessionPolicy" defaultValue={family.possessionPolicy}>
                                <option value="COLLECTIBLE">Unique: hold only one of this Award</option>
                                <option value="EXCLUSIVE">Exclusive: only one variant at a time</option>
                                <option value="REPEATABLE">Repeatable: hold multiple copies</option>
                              </select>
                            </label>
                            <label className="units-management-label">Display order
                              <input className="units-management-input" name="sortOrder" type="number" defaultValue={family.sortOrder} required />
                            </label>
                            <button className="units-management-button" type="submit">Save changes</button>
                          </form>

                          <form action={configureAwardGrantAuthoritiesAction} className="award-edit-form">
                            <input type="hidden" name="rootUnitId" value={rootUnitId} />
                            <input type="hidden" name="awardId" value={family.id} />
                            <label className="units-management-label">Granting authority
                              <select className="units-management-input" name="grantPolicy" defaultValue="DELEGATED">
                                <option value="DELEGATED">Delegated granting</option>
                                <option value="ISSUER_CONTROLLED">Issuing authority only</option>
                                <option value="CUSTOM_AUTHORITIES">Selected authorities</option>
                              </select>
                            </label>
                            <label className="units-management-label">Selected authority Unit IDs
                              <input className="units-management-input" name="authorityUnitId" placeholder="Unit ID" />
                            </label>
                            <button className="units-management-button" type="submit">Save authority</button>
                          </form>

                          <div className="award-variant-editor">
                            <h4>Variants</h4>
                            {family.variants.map((variant) => (
                              <div key={variant.id} className="award-variant-row">
                                <form action={updateAwardVariantAction}>
                                  <input type="hidden" name="rootUnitId" value={rootUnitId} />
                                  <input type="hidden" name="variantId" value={variant.id} />
                                  <input type="hidden" name="imageRef" value={variant.imageRef ?? ""} />
                                  <input type="hidden" name="description" value="" />
                                  <input className="units-management-input" name="name" defaultValue={variant.name} required />
                                  <input className="units-management-input" name="sortOrder" type="number" defaultValue={variant.sortOrder} required aria-label="Variant display order" />
                                  <button className="units-management-button" type="submit">Save</button>
                                </form>
                                <form action={permanentlyDeleteAwardVariantAction}>
                                  <input type="hidden" name="rootUnitId" value={rootUnitId} />
                                  <input type="hidden" name="variantId" value={variant.id} />
                                  <button className="units-management-danger-button" type="submit">Delete</button>
                                </form>
                              </div>
                            ))}
                            <form action={createAwardVariantAction} className="award-variant-row">
                              <input type="hidden" name="rootUnitId" value={rootUnitId} />
                              <input type="hidden" name="awardId" value={family.id} />
                              <input type="hidden" name="sortOrder" value={family.variants.length + 1} />
                              <input className="units-management-input" name="name" placeholder="Variant name" required />
                              <input className="units-management-input" name="imageRef" placeholder="Variant image path" />
                              <button className="units-management-button" type="submit">Add variant</button>
                            </form>
                          </div>

                          <div className="award-destructive-actions">
                            {family.archivedAt ? (
                              <form action={reactivateAwardAction}>
                                <input type="hidden" name="rootUnitId" value={rootUnitId} />
                                <input type="hidden" name="awardId" value={family.id} />
                                <button className="units-management-button" type="submit">Reactivate Award</button>
                              </form>
                            ) : (
                              <form action={archiveAwardAction}>
                                <input type="hidden" name="rootUnitId" value={rootUnitId} />
                                <input type="hidden" name="awardId" value={family.id} />
                                <button className="units-management-button" type="submit">Archive Award</button>
                              </form>
                            )}
                            <form action={permanentlyDeleteAwardAction}>
                              <input type="hidden" name="rootUnitId" value={rootUnitId} />
                              <input type="hidden" name="awardId" value={family.id} />
                              <button className="units-management-danger-button" type="submit">Permanently Delete Award</button>
                            </form>
                          </div>
                        </div>
                      </details>
                    </article>
                  ))}
                </div>
              )}
            </details>
          ))}
        </section>
      ) : null}

      {view === "boards" && (canGrant || canBoard) ? (
        <section className="award-dashboard-section" aria-labelledby="grant-awards-heading">
          <div className="award-section-heading">
            <div>
              <p className="units-eyebrow">Distribution workflow</p>
              <h2 id="grant-awards-heading">Award Boards</h2>
            </div>
            <form action={createAwardBoardAction} className="award-new-board">
              <input type="hidden" name="unitId" value={unitId} />
              <label>
                <span className="sr-only">New board name</span>
                <input className="units-management-input" name="name" placeholder="Board name" required maxLength={128} />
              </label>
              <button className="units-management-button" type="submit">New Award Board</button>
            </form>
          </div>

          {submittedBoards.length > 0 ? (
            <div className="award-board-list" aria-label="Submitted Award Boards">
              {submittedBoards.map((board) => (
                <article key={board.id} className="award-board-card">
                  <div className="award-board-heading">
                    <div>
                      <h3>{board.name}</h3>
                      <p>{board.entries.length} proposed awards · Submitted for consideration</p>
                    </div>
                    <span className="award-status confirmed">Submitted</span>
                  </div>
                  {board.entries.length ? (
                    <table className="award-table">
                      <thead><tr><th>Recipient</th><th>Award</th><th>Variant</th><th>Quantity</th></tr></thead>
                      <tbody>
                        {board.entries.map((entry) => (
                          <tr key={entry.id}>
                            <td>{entry.player?.name ?? entry.recipientUnit?.name ?? "Recipient"}</td>
                            <td>{entry.award.name}</td>
                            <td>{entry.variant.name}</td>
                            <td>{entry.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}
                  {canGrant ? (
                    <div className="award-board-actions">
                      <form action={archiveAwardBoardAction}>
                        <input type="hidden" name="unitId" value={unitId} />
                        <input type="hidden" name="boardId" value={board.id} />
                        <button className="units-management-button" type="submit">Archive Board</button>
                      </form>
                      <form action={returnAwardBoardForRevisionAction}>
                        <input type="hidden" name="unitId" value={unitId} />
                        <input type="hidden" name="boardId" value={board.id} />
                        <label>
                          <span className="sr-only">Revision reason</span>
                          <input className="units-management-input" name="reason" placeholder="Revision reason" />
                        </label>
                        <button className="units-management-button" type="submit">Return for Revision</button>
                      </form>
                      <form action={finalizeAwardBoardAction}>
                        <input type="hidden" name="unitId" value={unitId} />
                        <input type="hidden" name="boardId" value={board.id} />
                        <button className="units-management-danger-button" type="submit">Award Medals</button>
                      </form>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : null}

          {draftBoards.length === 0 ? (
            <p className="units-management-empty">No draft boards. Create a board to start assigning Awards.</p>
          ) : (
            <div className="award-board-list">
              {draftBoards.map((board) => (
                <article key={board.id} className="award-board-card">
                  <div className="award-board-heading">
                    <div>
                      <h3>{board.name}</h3>
                      <p>{board.entries.length} proposed awards · {board.entries.length === 0 ? "No recipients" : `${new Set(board.entries.map((entry) => entry.playerId ?? entry.unitId)).size} recipients`}</p>
                    </div>
                    <span className={`award-status ${board.status.toLowerCase()}`}>{board.status === "CONFIRMED" ? "Ready to award" : "Draft"}</span>
                  </div>

                  {board.status === "DRAFT" ? (
                    <form action={saveAwardBoardEntryAction} className="award-board-entry-form">
                      <input type="hidden" name="unitId" value={unitId} />
                      <input type="hidden" name="boardId" value={board.id} />
                      <label className="units-management-label">Award
                        <select className="units-management-input" name="awardId" required defaultValue="">
                          <option value="" disabled>Select Award</option>
                          {families.filter((family) => !family.archivedAt).map((family) =>
                            <option key={family.id} value={family.id}>{family.name}</option>
                          )}
                        </select>
                      </label>
                      <label className="units-management-label">Variant
                        <input className="units-management-input" name="variantId" required placeholder="Variant ID" />
                      </label>
                      <label className="units-management-label">Player recipient
                        <input className="units-management-input" name="playerId" placeholder="Player ID" />
                      </label>
                      <label className="units-management-label">Unit recipient
                        <input className="units-management-input" name="recipientUnitId" placeholder="Unit ID" />
                      </label>
                      <label className="units-management-label">Quantity
                        <input className="units-management-input" name="quantity" type="number" min={1} max={100} defaultValue={1} required />
                      </label>
                      <label className="award-check">
                        <input type="checkbox" name="exclusiveReplacement" value="true" />
                        Replace an existing variant
                      </label>
                      <label className="units-management-label">Recommendation citation
                        <input className="units-management-input" name="recommendationCitation" />
                      </label>
                      <button className="units-management-button" type="submit">Add to board</button>
                    </form>
                  ) : null}

                  {board.entries.length ? (
                    <table className="award-table">
                      <thead><tr><th>Recipient</th><th>Award</th><th>Variant</th><th>Quantity</th></tr></thead>
                      <tbody>
                        {board.entries.map((entry) => (
                          <tr key={entry.id}>
                            <td>{entry.player?.name ?? entry.recipientUnit?.name ?? "Recipient"}</td>
                            <td>{entry.award.name}</td>
                            <td>{entry.variant.name}</td>
                            <td>{entry.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}

                  <div className="award-board-actions">
                    {board.status === "DRAFT" ? (
                      <>
                        <form action={confirmAwardBoardAction}>
                          <input type="hidden" name="unitId" value={unitId} />
                          <input type="hidden" name="boardId" value={board.id} />
                          <button className="units-management-button" type="submit">Submit for Review</button>
                        </form>
                        {canGrant ? (
                          <form action={finalizeAwardBoardAction}>
                            <input type="hidden" name="unitId" value={unitId} />
                            <input type="hidden" name="boardId" value={board.id} />
                            <button className="units-management-danger-button" type="submit">Award Medals</button>
                          </form>
                        ) : null}
                      </>
                    ) : null}
                    {board.status === "CONFIRMED" ? (
                      <form action={finalizeAwardBoardAction}>
                        <input type="hidden" name="unitId" value={unitId} />
                        <input type="hidden" name="boardId" value={board.id} />
                        <button className="units-management-danger-button" type="submit">
                          Grant Awards
                        </button>
                      </form>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {view === "recipients" && (canCreate || canGrant) ? (
        <section className="award-dashboard-section" aria-labelledby="recipients-heading">
          <div className="award-section-heading">
            <div>
              <p className="units-eyebrow">Distribution overview</p>
              <h2 id="recipients-heading">Recipients</h2>
            </div>
          </div>
          {familyStats ? (
            <>
              <form method="get" className="award-filter-bar">
                <input type="hidden" name="view" value="recipients" />
                <label className="units-management-label">Award
                  <select className="units-management-input" name="family" defaultValue={selectedFamilyId}>
                    {families.map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}
                  </select>
                </label>
                <button className="units-management-button" type="submit">Show Award</button>
              </form>
              <dl className="award-metrics">
                <div><dt>Unique recipients</dt><dd>{familyStats.uniqueActiveRecipients}</dd></div>
                <div><dt>Active awards</dt><dd>{familyStats.activeAwardedInstances}</dd></div>
                <div><dt>Available Awards</dt><dd>{families.filter((family) => !family.archivedAt).length}</dd></div>
              </dl>
              <div className="award-variant-distribution">
                {familyStats.variantDistribution.map((variant) => (
                  <div key={variant.id}>
                    <span>{variant.name}</span>
                    <strong>{variant.activeInstances}</strong>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          <form method="get" className="award-filter-bar">
            <input type="hidden" name="view" value="recipients" />
            {selectedFamilyId ? <input type="hidden" name="family" value={selectedFamilyId} /> : null}
            <label className="units-management-label">Search recipients
              <input className="units-management-input" name="registrySearch" defaultValue={query.registrySearch ?? ""} />
            </label>
            <button className="units-management-button" type="submit">Search</button>
          </form>

          <table className="award-table">
            <thead><tr><th>Recipient</th><th>Type</th><th>Quantity</th><th>Latest grant</th></tr></thead>
            <tbody>
              {registry.items.map((recipient) => (
                <tr key={recipient.key}>
                  <td>
                    {recipient.recipientType === "PLAYER"
                      ? <Link href={`/players/${encodeURIComponent(recipient.recipientId ?? "")}`}>{recipient.name}</Link>
                      : <Link href={`/units/${encodeURIComponent(recipient.recipientId ?? "")}`}>{recipient.name}</Link>}
                  </td>
                  <td>{recipient.recipientType === "PLAYER" ? "Player" : "Unit"}</td>
                  <td>{recipient.quantity}</td>
                  <td>{recipient.latestGrantedAt.toISOString().slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {registry.items.length === 0 ? <p className="units-management-empty">No recipients found.</p> : null}
          {registry.totalPages > 1 ? (
            <nav aria-label="Award registry pages" className="award-pagination">
              {Array.from({ length: registry.totalPages }, (_, index) => index + 1).map((page) => (
                <Link key={page} href={`?view=recipients&family=${encodeURIComponent(selectedFamilyId ?? "")}&awardPage=${page}&registrySearch=${encodeURIComponent(query.registrySearch ?? "")}`}>
                  {page}
                </Link>
              ))}
            </nav>
          ) : null}
        </section>
      ) : null}

      {view === "history" && (canCreate || canGrant) ? (
        <section className="award-dashboard-section" aria-labelledby="history-heading">
          <div className="award-section-heading">
            <div>
              <p className="units-eyebrow">Administrative record</p>
              <h2 id="history-heading">History</h2>
            </div>
          </div>
          {finalizedBoards.length === 0 ? (
            <p className="units-management-empty">No finalized boards are recorded.</p>
          ) : (
            <div className="award-history-list">
              {finalizedBoards.map((board) => (
                <article key={board.id}>
                  <div>
                    <strong>Board finalized</strong>
                    <h3>{board.name}</h3>
                  </div>
                  <span>{board.entries.reduce((sum, entry) => sum + entry.quantity, 0)} award instances</span>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </main>
  );
}
