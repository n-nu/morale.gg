import "server-only";

import { Prisma, type AwardGrantPolicy, type PrismaClient } from "@prisma/client";

import { getAuthenticatedUserId } from "@/lib/website-admin";
import { getCurrentUnitIdsForPlayer } from "@/modules/players/server/queries";
import { prisma } from "@/lib/prisma";

import {
  canManageAwards,
  canManageRootAwardCatalog,
  canPrepareAwardBoards,
  canRevokeAwards,
} from "./authorization";
import {
  UnitManagementError,
  requiredText,
  validateAward,
  validateAwardCategory,
} from "../validation";

type AwardDatabase = Pick<
  Prisma.TransactionClient,
  | "user"
  | "unit"
  | "rootUnit"
  | "player"
  | "permissionGrant"
  | "authorizedUserMembership"
  | "awardDefinition"
  | "awardOrganizationCategory"
  | "awardVariant"
  | "awardGrantAuthority"
  | "awardGrantInstance"
  | "awardBoard"
  | "awardBoardEntry"
  | "playerAwardGrant"
  | "unitAwardGrant"
  | "unitMembership"
>;

type PlayerMembershipDatabase = Pick<Prisma.TransactionClient, "unitMembership">;

type AwardDependencies = {
  db?: PrismaClient;
  getUserId?: () => Promise<string | null>;
  getCurrentUnitIdsForPlayer?: (
    playerId: string,
    db?: PlayerMembershipDatabase,
  ) => Promise<string[]>;
};

function duplicateName(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function requireUser(
  getUserId: () => Promise<string | null>,
): Promise<string> {
  const userId = await getUserId();
  if (!userId?.trim()) throw new UnitManagementError("Sign in to manage Awards.");
  return userId;
}

async function requireRootCatalogAccess(
  userId: string,
  rootUnitId: string,
  database: AwardDatabase,
) {
  if (!(await canManageRootAwardCatalog(userId, rootUnitId, database))) {
    throw new UnitManagementError("Manage Awards at this RootUnit to edit its Award definitions.");
  }
}

export async function listAwardBoardOptions(
    unitIdValue: unknown,
    dependencies: AwardDependencies = {},
  ) {
    const db = dependencies.db ?? prisma;
    const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
    const unitId = requiredText(unitIdValue, "Unit");
    const userId = await requireUser(getUserId);
    if (!(await canPrepareAwardBoards(userId, unitId, db))
      && !(await canManageAwards(userId, unitId, db))) {
      throw new UnitManagementError("AWARD_BOARD or MANAGE_AWARDS permission is required.");
    }
    const unit = await db.unit.findUnique({
      where: { id: unitId },
      select: { rootUnitId: true },
    });
    if (!unit?.rootUnitId) throw new UnitManagementError("Unit not found.");
    return db.awardDefinition.findMany({
      where: {
        rootUnitId: unit.rootUnitId,
        archivedAt: null,
        inactiveAt: null,
      },
      select: {
        id: true,
        category: true,
        name: true,
        description: true,
        imageRef: true,
        possessionPolicy: true,
        sortOrder: true,
        archivedAt: true,
        issuingUnit: { select: { id: true, name: true } },
        variants: {
          where: { archivedAt: null },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          select: { id: true, name: true, imageRef: true, sortOrder: true },
        },
        _count: { select: { playerGrants: true, unitGrants: true } },
      },
      orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }).then((awards) => awards.map(({ _count, category, ...award }) => ({
      ...award,
      category,
      quantityAwarded: category === "PLAYER" ? _count.playerGrants : _count.unitGrants,
    })));
  }

export async function listAwardCategories(
  unitIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(unitIdValue, "Unit");
  const userId = await requireUser(getUserId);
  await requireRootCatalogAccess(userId, unitId, db);
  return db.awardOrganizationCategory.findMany({
    where: { unitId },
    include: { _count: { select: { awards: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
  });
}

export async function createAwardCategory(
  input: { unitId: unknown; name: unknown; sortOrder: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(input.unitId, "Unit");
  const name = requiredText(input.name, "Category name");
  const sortOrder = typeof input.sortOrder === "number"
    ? input.sortOrder
    : Number.parseInt(typeof input.sortOrder === "string" ? input.sortOrder : "", 10);
  if (!Number.isFinite(sortOrder)) throw new UnitManagementError("Category order must be a number.");
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      await requireRootCatalogAccess(userId, unitId, tx);
      return tx.awardOrganizationCategory.create({ data: { unitId, name, sortOrder } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("Award category name is already used.");
    throw error;
  }
}

export async function updateAwardCategory(
  input: { unitId: unknown; categoryId: unknown; name: unknown; sortOrder: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(input.unitId, "Unit");
  const categoryId = requiredText(input.categoryId, "Category");
  const name = requiredText(input.name, "Category name");
  const sortOrder = typeof input.sortOrder === "number"
    ? input.sortOrder
    : Number.parseInt(typeof input.sortOrder === "string" ? input.sortOrder : "", 10);
  if (!Number.isFinite(sortOrder)) throw new UnitManagementError("Category order must be a number.");
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      await requireRootCatalogAccess(userId, unitId, tx);
      const category = await tx.awardOrganizationCategory.findFirst({
        where: { id: categoryId, unitId },
      });
      if (!category) throw new UnitManagementError("Award category not found.");
      return tx.awardOrganizationCategory.update({
        where: { id: categoryId },
        data: { name, sortOrder },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("Award category name is already used.");
    throw error;
  }
}

export async function deleteAwardCategory(
  unitIdValue: unknown,
  categoryIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(unitIdValue, "Unit");
  const categoryId = requiredText(categoryIdValue, "Category");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    await requireRootCatalogAccess(userId, unitId, tx);
    const category = await tx.awardOrganizationCategory.findFirst({
      where: { id: categoryId, unitId },
    });
    if (!category) throw new UnitManagementError("Award category not found.");
    await tx.awardDefinition.updateMany({
      where: { organizationCategoryId: categoryId },
      data: { organizationCategoryId: null },
    });
    await tx.awardOrganizationCategory.delete({ where: { id: categoryId } });
    return { id: categoryId, unitId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function moveAwardToCategory(
  input: { unitId: unknown; awardId: unknown; categoryId: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(input.unitId, "Unit");
  const awardId = requiredText(input.awardId, "Award");
  const categoryId = typeof input.categoryId === "string" && input.categoryId.trim()
    ? input.categoryId.trim()
    : null;
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    await requireRootCatalogAccess(userId, unitId, tx);
    const award = await tx.awardDefinition.findFirst({
      where: { id: awardId, OR: [{ rootUnitId: unitId }, { issuingUnitId: unitId }] },
    });
    if (!award) throw new UnitManagementError("Award not found in this Unit.");
    if (categoryId) {
      const category = await tx.awardOrganizationCategory.findFirst({
        where: { id: categoryId, unitId },
      });
      if (!category) throw new UnitManagementError("Award category not found in this Unit.");
    }
    await tx.awardDefinition.update({
      where: { id: awardId },
      data: { organizationCategoryId: categoryId },
    });
    return { id: awardId, categoryId, unitId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function createAwardVariant(
  input: { awardId: unknown; name: unknown; imageRef: unknown; description: unknown; sortOrder: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const awardId = requiredText(input.awardId, "Award");
  const name = requiredText(input.name, "Variant name");
  const sortOrder = typeof input.sortOrder === "number"
    ? input.sortOrder
    : Number.parseInt(typeof input.sortOrder === "string" ? input.sortOrder : "", 10);
  if (!Number.isFinite(sortOrder)) throw new UnitManagementError("Variant order must be a number.");
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      const award = await tx.awardDefinition.findUnique({
        where: { id: awardId },
        select: { rootUnitId: true, issuingUnitId: true },
      });
      if (!award) throw new UnitManagementError("Award not found.");
      const unitId = award.issuingUnitId ?? award.rootUnitId;
      await requireRootCatalogAccess(userId, unitId, tx);
      return tx.awardVariant.create({
        data: {
          awardId,
          name,
          imageRef: typeof input.imageRef === "string" && input.imageRef.trim() ? input.imageRef.trim() : null,
          description: typeof input.description === "string" && input.description.trim() ? input.description.trim() : null,
          sortOrder,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("Variant name is already used in this Award.");
    throw error;
  }
}

export async function updateAwardVariant(
  input: { variantId: unknown; name: unknown; imageRef: unknown; description: unknown; sortOrder: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const variantId = requiredText(input.variantId, "Variant");
  const name = requiredText(input.name, "Variant name");
  const sortOrder = typeof input.sortOrder === "number"
    ? input.sortOrder
    : Number.parseInt(typeof input.sortOrder === "string" ? input.sortOrder : "", 10);
  if (!Number.isFinite(sortOrder)) throw new UnitManagementError("Variant order must be a number.");
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      const variant = await tx.awardVariant.findUnique({
        where: { id: variantId },
        select: { award: { select: { rootUnitId: true, issuingUnitId: true } } },
      });
      if (!variant) throw new UnitManagementError("Award variant not found.");
      const unitId = variant.award.issuingUnitId ?? variant.award.rootUnitId;
      await requireRootCatalogAccess(userId, unitId, tx);
      return tx.awardVariant.update({
        where: { id: variantId },
        data: {
          name,
          imageRef: typeof input.imageRef === "string" && input.imageRef.trim() ? input.imageRef.trim() : null,
          description: typeof input.description === "string" && input.description.trim() ? input.description.trim() : null,
          sortOrder,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("Variant name is already used in this Award.");
    throw error;
  }
}

export async function configureAwardGrantAuthorities(
  input: { awardId: unknown; grantPolicy: unknown; authorityUnitIds: unknown[] },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const awardId = requiredText(input.awardId, "Award");
  const policy = typeof input.grantPolicy === "string" ? input.grantPolicy : "";
  if (!["DELEGATED", "ISSUER_CONTROLLED", "CUSTOM_AUTHORITIES"].includes(policy)) {
    throw new UnitManagementError("Select a valid award granting policy.");
  }
  const authorityUnitIds = [...new Set(
    input.authorityUnitIds
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim())
      .filter(Boolean),
  )];
  if (policy === "CUSTOM_AUTHORITIES" && authorityUnitIds.length === 0) {
    throw new UnitManagementError("CUSTOM_AUTHORITIES requires at least one designated Unit.");
  }
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const award = await tx.awardDefinition.findUnique({
      where: { id: awardId },
      select: { rootUnitId: true, issuingUnitId: true },
    });
    if (!award) throw new UnitManagementError("Award not found.");
    const issuingUnitId = award.issuingUnitId ?? award.rootUnitId;
    await requireRootCatalogAccess(userId, issuingUnitId, tx);

    if (policy === "CUSTOM_AUTHORITIES") {
      const issuing = await tx.unit.findUnique({
        where: { id: issuingUnitId },
        select: { id: true, rootUnitId: true },
      });
      if (!issuing?.rootUnitId) throw new UnitManagementError("Issuing Unit is not in a Nation.");
      const designated = await tx.unit.findMany({
        where: { id: { in: authorityUnitIds } },
        select: { id: true, rootUnitId: true, parentId: true },
      });
      if (designated.length !== authorityUnitIds.length) {
        throw new UnitManagementError("One or more designated authority Units are invalid.");
      }
      for (const unit of designated) {
        if (unit.rootUnitId !== issuing.rootUnitId) {
          throw new UnitManagementError("Authority Units must remain in the issuing Nation.");
        }
        let currentId: string | null = unit.id;
        const visited = new Set<string>();
        let descendant = false;
        while (currentId) {
          if (visited.has(currentId)) throw new UnitManagementError("Invalid Unit hierarchy.");
          visited.add(currentId);
          if (currentId === issuingUnitId) {
            descendant = true;
            break;
          }
          const current: { parentId: string | null } | null = await tx.unit.findUnique({
            where: { id: currentId },
            select: { parentId: true },
          });
          currentId = current?.parentId ?? null;
        }
        if (!descendant) throw new UnitManagementError("Authority Units must be the issuing Unit or descendants.");
      }
    }

    await tx.awardGrantAuthority.deleteMany({ where: { awardId } });
    if (policy === "CUSTOM_AUTHORITIES") {
      await tx.awardGrantAuthority.createMany({
        data: authorityUnitIds.map((unitId) => ({ awardId, unitId })),
      });
    }
    return tx.awardDefinition.update({
      where: { id: awardId },
      data: { grantPolicy: policy as AwardGrantPolicy },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function listRootAwards(
  rootUnitIdValue: unknown,
  categoryValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const rootUnitId = requiredText(rootUnitIdValue, "RootUnit");
  const category = validateAwardCategory(categoryValue);
  const userId = await requireUser(getUserId);
  await requireRootCatalogAccess(userId, rootUnitId, db);

  const awards = await db.awardDefinition.findMany({
    where: { rootUnitId, category },
    select: {
      id: true,
      category: true,
      name: true,
      description: true,
      possessionPolicy: true,
      imageRef: true,
      sortOrder: true,
      archivedAt: true,
      issuingUnit: { select: { id: true, name: true } },
      variants: {
        where: { archivedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        select: { id: true, name: true, imageRef: true, sortOrder: true },
      },
      _count: { select: { playerGrants: true, unitGrants: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
  });
  return awards.map(({ _count, ...award }) => ({
    ...award,
    quantityAwarded: category === "PLAYER" ? _count.playerGrants : _count.unitGrants,
  }));
}

export async function createRootAward(
  input: {
    rootUnitId: unknown;
    category: unknown;
    name: unknown;
    description: unknown;
    imageRef: unknown;
    sortOrder: unknown;
    possessionPolicy?: unknown;
  },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const rootUnitId = requiredText(input.rootUnitId, "RootUnit");
  const award = validateAward(input);
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      await requireRootCatalogAccess(userId, rootUnitId, tx);
      if (!(await tx.rootUnit.findUnique({ where: { unitId: rootUnitId }, select: { unitId: true } }))) {
        throw new UnitManagementError("RootUnit not found.");
      }
      return tx.awardDefinition.create({ data: { rootUnitId, ...award } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("Award name is already used in this category.");
    throw error;
  }
}

export async function updateRootAward(
  input: {
    rootUnitId: unknown;
    awardId: unknown;
    category: unknown;
    name: unknown;
    description: unknown;
    imageRef: unknown;
    sortOrder: unknown;
    possessionPolicy?: unknown;
  },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const rootUnitId = requiredText(input.rootUnitId, "RootUnit");
  const awardId = requiredText(input.awardId, "Award");
  const award = validateAward(input);
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      await requireRootCatalogAccess(userId, rootUnitId, tx);
      const current = await tx.awardDefinition.findFirst({
        where: { id: awardId, rootUnitId },
        select: { category: true },
      });
      if (!current) throw new UnitManagementError("Award not found in this RootUnit.");
      if (current.category !== award.category) {
        throw new UnitManagementError("An Award cannot be moved between categories.");
      }
      await tx.awardDefinition.update({
        where: { id: awardId },
        data: {
          name: award.name,
          description: award.description,
          imageRef: award.imageRef,
          sortOrder: award.sortOrder,
          possessionPolicy: award.possessionPolicy,
        },
      });
      return tx.awardDefinition.findUniqueOrThrow({ where: { id: awardId } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("Award name is already used in this category.");
    throw error;
  }
}

export async function deleteRootAward(
  rootUnitIdValue: unknown,
  awardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const rootUnitId = requiredText(rootUnitIdValue, "RootUnit");
  const awardId = requiredText(awardIdValue, "Award");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    await requireRootCatalogAccess(userId, rootUnitId, tx);
    const award = await tx.awardDefinition.findFirst({
      where: { id: awardId, rootUnitId },
      select: {
        id: true,
        _count: { select: { playerGrants: true, unitGrants: true } },
      },
    });
    if (!award) throw new UnitManagementError("Award not found in this RootUnit.");
    if (award._count.playerGrants > 0 || award._count.unitGrants > 0) {
      throw new UnitManagementError("Remove this Award from all Players and Units before deleting its definition.");
    }
    await tx.awardDefinition.delete({ where: { id: awardId } });
    return { id: awardId, rootUnitId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function getAwardFamilyStatistics(
  awardIdValue: unknown,
  database: AwardDatabase = prisma,
) {
  const awardId = requiredText(awardIdValue, "Award");
  const [award, activeInstances, revokedCount, supersededCount] = await Promise.all([
    database.awardDefinition.findUnique({
      where: { id: awardId },
      include: {
        variants: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }] },
        issuingUnit: { select: { id: true, name: true } },
      },
    }),
    database.awardGrantInstance.findMany({
      where: { awardId, status: "ACTIVE" },
      select: {
        id: true,
        playerId: true,
        unitId: true,
        recipientUnitId: true,
        variantId: true,
        grantedAt: true,
      },
    }),
    database.awardGrantInstance.count({ where: { awardId, status: "REVOKED" } }),
    database.awardGrantInstance.count({ where: { awardId, status: "SUPERSEDED" } }),
  ]);
  if (!award) throw new UnitManagementError("Award family not found.");
  const recipients = new Set(
    activeInstances.map((instance) => instance.playerId ?? instance.unitId).filter(Boolean),
  );
  const organizationDistribution = new Map<string, number>();
  for (const instance of activeInstances) {
    if (instance.recipientUnitId) {
      organizationDistribution.set(
        instance.recipientUnitId,
        (organizationDistribution.get(instance.recipientUnitId) ?? 0) + 1,
      );
    }
  }
  const variantDistribution = award.variants.map((variant) => ({
    ...variant,
    activeInstances: activeInstances.filter((instance) => instance.variantId === variant.id).length,
    uniqueActiveRecipients: new Set(
      activeInstances
        .filter((instance) => instance.variantId === variant.id)
        .map((instance) => instance.playerId ?? instance.unitId)
        .filter(Boolean),
    ).size,
  }));
  return {
    award,
    uniqueActiveRecipients: recipients.size,
    activeAwardedInstances: activeInstances.length,
    lifetimeGrantedInstances: activeInstances.length + revokedCount + supersededCount,
    revokedInstances: revokedCount,
    supersededInstances: supersededCount,
    variantCount: award.variants.length,
    organizationDistribution: [...organizationDistribution.entries()].map(([unitId, quantity]) => ({
      unitId,
      quantity,
    })),
    variantDistribution,
  };
}

export async function getAwardVariantStatistics(
  variantIdValue: unknown,
  database: AwardDatabase = prisma,
) {
  const variantId = requiredText(variantIdValue, "Variant");
  const [variant, activeInstances, revokedCount, supersededCount] = await Promise.all([
    database.awardVariant.findUnique({
      where: { id: variantId },
      include: { award: { select: { id: true, name: true, rootUnitId: true } } },
    }),
    database.awardGrantInstance.findMany({
      where: { variantId, status: "ACTIVE" },
      select: { id: true, playerId: true, unitId: true, recipientUnitId: true },
    }),
    database.awardGrantInstance.count({ where: { variantId, status: "REVOKED" } }),
    database.awardGrantInstance.count({ where: { variantId, status: "SUPERSEDED" } }),
  ]);
  if (!variant) throw new UnitManagementError("Award variant not found.");
  const recipients = new Set(
    activeInstances.map((instance) => instance.playerId ?? instance.unitId).filter(Boolean),
  );
  const organizationDistribution = new Map<string, number>();
  for (const instance of activeInstances) {
    if (instance.recipientUnitId) {
      organizationDistribution.set(
        instance.recipientUnitId,
        (organizationDistribution.get(instance.recipientUnitId) ?? 0) + 1,
      );
    }
  }
  return {
    variant,
    uniqueActiveRecipients: recipients.size,
    activeAwardedInstances: activeInstances.length,
    lifetimeGrantedInstances: activeInstances.length + revokedCount + supersededCount,
    revokedInstances: revokedCount,
    supersededInstances: supersededCount,
    organizationDistribution: [...organizationDistribution.entries()].map(([unitId, quantity]) => ({
      unitId,
      quantity,
    })),
  };
}

export async function listAwardRecipients(
  input: {
    awardId?: unknown;
    familyId?: unknown;
    variantId?: unknown;
    unitId?: unknown;
    search?: unknown;
    from?: unknown;
    to?: unknown;
    sort?: unknown;
    page?: unknown;
    pageSize?: unknown;
  },
  database: AwardDatabase = prisma,
) {
  const awardIdValue = input.awardId ?? input.familyId;
  const awardId = typeof awardIdValue === "string" && awardIdValue.trim() ? awardIdValue.trim() : null;
  const variantId = typeof input.variantId === "string" && input.variantId.trim()
    ? input.variantId.trim()
    : null;
  const recipientUnitId = typeof input.unitId === "string" && input.unitId.trim()
    ? input.unitId.trim()
    : null;
  const search = typeof input.search === "string" ? input.search.trim().toLowerCase() : "";
  const page = Math.max(1, typeof input.page === "number" ? input.page : 1);
  const pageSize = Math.min(100, Math.max(1, typeof input.pageSize === "number" ? input.pageSize : 25));
  const where: {
    awardId?: string;
    variantId?: string;
    recipientUnitId?: string;
    status: "ACTIVE";
  } = { status: "ACTIVE" };
  if (awardId) where.awardId = awardId;
  if (variantId) where.variantId = variantId;
  if (recipientUnitId) where.recipientUnitId = recipientUnitId;

  const instances = await database.awardGrantInstance.findMany({
    where,
    include: {
      variant: { select: { id: true, name: true, imageRef: true, sortOrder: true } },
      player: { select: { playerId: true, name: true, robloxUsername: true } },
      unit: { select: { id: true, name: true } },
      issuingUnit: { select: { id: true, name: true } },
      recipientUnit: { select: { id: true, name: true } },
    },
  });
  const grouped = new Map<string, typeof instances>();
  for (const instance of instances) {
    const key = instance.playerId ? `player:${instance.playerId}` : `unit:${instance.unitId}`;
    grouped.set(key, [...(grouped.get(key) ?? []), instance]);
  }
  let recipients = [...grouped.entries()].map(([key, rows]) => {
    const first = rows[0];
    const name = first.player?.name?.trim()
      || first.player?.robloxUsername?.trim()
      || first.unit?.name?.trim()
      || key;
    return {
      key,
      recipientId: first.playerId ?? first.unitId,
      recipientType: first.playerId ? "PLAYER" : "UNIT",
      name,
      quantity: rows.length,
      variants: rows.map((row) => row.variant),
      latestGrantedAt: new Date(Math.max(...rows.map((row) => row.grantedAt.getTime()))),
      recipientUnit: first.recipientUnit,
      issuingUnit: first.issuingUnit,
      grantIds: rows.map((row) => row.id),
    };
  });
  if (search) recipients = recipients.filter((recipient) => recipient.name.toLowerCase().includes(search));
  const sort = typeof input.sort === "string" ? input.sort : "name";
  if (sort === "quantity") recipients.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
  else if (sort === "date") recipients.sort((a, b) => b.latestGrantedAt.getTime() - a.latestGrantedAt.getTime());
  else recipients.sort((a, b) => a.name.localeCompare(b.name));
  const total = recipients.length;
  const items = recipients.slice((page - 1) * pageSize, page * pageSize);
  return { items, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

export async function getUnitAwards(unitIdValue: unknown, database: AwardDatabase = prisma) {
  const unitId = requiredText(unitIdValue, "Unit");
  const grants = await database.unitAwardGrant.findMany({
    where: { unitId, award: { is: { category: "UNIT" } } },
    select: {
      award: {
        select: {
          id: true,
          rootUnitId: true,
          name: true,
          description: true,
          imageRef: true,
          sortOrder: true,
        },
      },
    },
    orderBy: [
      { award: { sortOrder: "asc" } },
      { award: { name: "asc" } },
      { awardId: "asc" },
    ],
  });
  return grants.map(({ award }) => award);
}

export async function getPlayerAwards(playerIdValue: unknown, database: AwardDatabase = prisma) {
  const playerId = requiredText(playerIdValue, "Player");
  const grants = await database.playerAwardGrant.findMany({
    where: { playerId, award: { is: { category: "PLAYER" } } },
    select: {
      award: {
        select: {
          id: true,
          rootUnitId: true,
          name: true,
          description: true,
          imageRef: true,
          sortOrder: true,
        },
      },
    },
    orderBy: [
      { award: { rootUnitId: "asc" } },
      { award: { sortOrder: "asc" } },
      { award: { name: "asc" } },
      { awardId: "asc" },
    ],
  });
  return grants.map(({ award }) => award);
}

export async function getUnitAwardManagementData(
  unitIdValue: unknown,
  database: AwardDatabase = prisma,
) {
  const unitId = requiredText(unitIdValue, "Unit");
  const unit = await database.unit.findUnique({
    where: { id: unitId },
    select: { id: true, rootUnitId: true },
  });
  if (!unit?.rootUnitId) return null;

  const [awards, assigned] = await Promise.all([
    database.awardDefinition.findMany({
      where: { rootUnitId: unit.rootUnitId, category: "UNIT" },
      select: { id: true, name: true, description: true, imageRef: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    }),
    getUnitAwards(unitId, database),
  ]);
  const assignedIds = new Set(assigned.map(({ id }) => id));
  return {
    assigned,
    available: awards.filter(({ id }) => !assignedIds.has(id)),
  };
}

export async function getPlayerAwardManagementData(
  userIdValue: unknown,
  playerIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getPlayerUnitIds = dependencies.getCurrentUnitIdsForPlayer ?? getCurrentUnitIdsForPlayer;
  const userId = typeof userIdValue === "string" ? userIdValue.trim() : "";
  const playerId = requiredText(playerIdValue, "Player");
  const awards = await getPlayerAwards(playerId, db);
  if (!userId) return { awards, available: [], manageableAwardIds: [] };

  const unitIds = await getPlayerUnitIds(playerId, db);
  const memberships = unitIds.length === 0
    ? []
    : await db.unit.findMany({
      where: { id: { in: unitIds }, rootUnitId: { not: null } },
      select: { id: true, rootUnitId: true },
    });
  const authorizedMemberships = await Promise.all(
    memberships.map(async (membership) => ({
      ...membership,
      allowed: await canManageAwards(userId, membership.id, db),
    })),
  );
  const rootUnitIds = [...new Set(
    authorizedMemberships.filter(({ allowed }) => allowed)
      .map(({ rootUnitId }) => rootUnitId)
      .filter((rootUnitId): rootUnitId is string => rootUnitId !== null),
  )];

  const availableAwards = rootUnitIds.length === 0
    ? []
    : await db.awardDefinition.findMany({
      where: { rootUnitId: { in: rootUnitIds }, category: "PLAYER" },
      select: { id: true, rootUnitId: true, name: true, description: true, imageRef: true, sortOrder: true },
      orderBy: [{ rootUnitId: "asc" }, { sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
    });
  const rootsWithAssignedAwards = [...new Set(awards.map(({ rootUnitId }) => rootUnitId))];
  const cleanupRootUnitIds = (await Promise.all(
    rootsWithAssignedAwards.map(async (rootUnitId) => ({
      rootUnitId,
      allowed: await canManageRootAwardCatalog(userId, rootUnitId, db),
    })),
  )).filter(({ allowed }) => allowed).map(({ rootUnitId }) => rootUnitId);
  const assignedIds = new Set(awards.map(({ id }) => id));
  const manageableAvailable = availableAwards.filter(({ id, rootUnitId }) =>
    !assignedIds.has(id) && rootUnitIds.includes(rootUnitId));
  const manageableAssigned = awards
    .filter(({ rootUnitId }) => (
      rootUnitIds.includes(rootUnitId)
      || (!memberships.some((membership) => membership.rootUnitId === rootUnitId)
        && cleanupRootUnitIds.includes(rootUnitId))
    ))
    .map(({ id }) => id);
  return {
    awards,
    available: availableAwards.filter(({ id }) => !assignedIds.has(id)),
    manageableAwardIds: [...manageableAssigned, ...manageableAvailable.map(({ id }) => id)],
  };
}

async function requireUnitAwardAccess(
  userId: string,
  unitId: string,
  database: AwardDatabase,
) {
  if (!(await canManageAwards(userId, unitId, database))) {
    throw new UnitManagementError("You are not authorized to manage Awards for this Unit.");
  }
  const unit = await database.unit.findUnique({
    where: { id: unitId },
    select: { id: true, rootUnitId: true },
  });
  if (!unit?.rootUnitId) throw new UnitManagementError("Unit not found in a RootUnit.");
  return { id: unit.id, rootUnitId: unit.rootUnitId };
}

async function requireAwardGrantPolicyAccess(
  userId: string,
  award: {
    id: string;
    rootUnitId: string;
    issuingUnitId: string | null;
    grantPolicy: AwardGrantPolicy;
  },
  recipientUnitId: string,
  database: AwardDatabase,
) {
  const issuingUnitId = award.issuingUnitId ?? award.rootUnitId;

  if (award.grantPolicy === "DELEGATED") return;

  if (award.grantPolicy === "ISSUER_CONTROLLED") {
    if (!(await canManageAwards(userId, issuingUnitId, database))) {
      throw new UnitManagementError("Issuer-controlled Awards require MANAGE_AWARDS authority for the issuing Unit.");
    }
    return;
  }

  const authorities = await database.awardGrantAuthority.findMany({
    where: { awardId: award.id },
    select: { unitId: true },
  });
  if (authorities.length === 0) {
    throw new UnitManagementError("This Award has no valid custom granting authorities.");
  }
  const allowed = await Promise.all(
    authorities.map(async ({ unitId }) =>
      await canManageAwards(userId, unitId, database)),
  );
  if (!allowed.some(Boolean)) {
    throw new UnitManagementError("Manage Awards for a designated authority Unit.");
  }

  const issuing = await database.unit.findUnique({
    where: { id: issuingUnitId },
    select: { id: true, rootUnitId: true, inactiveAt: true, dissolvedAt: true },
  });
  if (!issuing?.rootUnitId || issuing.inactiveAt || issuing.dissolvedAt) {
    throw new UnitManagementError("The issuing Unit is inactive or dissolved.");
  }
  const recipient = await database.unit.findUnique({
    where: { id: recipientUnitId },
    select: { id: true, rootUnitId: true, parentId: true },
  });
  if (!recipient || recipient.rootUnitId !== issuing.rootUnitId) {
    throw new UnitManagementError("Cross-Nation Award grants are not allowed.");
  }
}

async function requirePlayerAwardAccess(
  userId: string,
  playerId: string,
  rootUnitId: string,
  database: AwardDatabase,
  getPlayerUnitIds: (playerId: string, database?: PlayerMembershipDatabase) => Promise<string[]>,
) {
  const unitIds = await getPlayerUnitIds(playerId, database);
  if (unitIds.length === 0) {
    throw new UnitManagementError("The Player needs an active Unit membership in this RootUnit.");
  }
  const memberships = await database.unit.findMany({
    where: { id: { in: unitIds }, rootUnitId },
    select: { id: true },
  });
  if (memberships.length === 0) {
    throw new UnitManagementError("The Player has no active Unit membership in this Award's RootUnit.");
  }
  const authorized = await Promise.all(
    memberships.map(async ({ id }) =>
      await canManageAwards(userId, id, database)),
  );
  if (!authorized.some(Boolean)) {
    throw new UnitManagementError("Manage Awards for a Unit this Player currently belongs to.");
  }
  return memberships[0]?.id;
}

async function requirePlayerAwardRemovalAccess(
  userId: string,
  playerId: string,
  rootUnitId: string,
  database: AwardDatabase,
  getPlayerUnitIds: (playerId: string, database?: PlayerMembershipDatabase) => Promise<string[]>,
) {
  const unitIds = await getPlayerUnitIds(playerId, database);
  const memberships = unitIds.length === 0
    ? []
    : await database.unit.findMany({
      where: { id: { in: unitIds }, rootUnitId },
      select: { id: true },
    });
  if (memberships.length === 0) {
    if (await canManageRootAwardCatalog(userId, rootUnitId, database)) return;
    throw new UnitManagementError(
      "Only the RootUnit owner or a full-root Award manager can remove an orphaned Player Award.",
    );
  }
  const authorized = await Promise.all(
    memberships.map(async ({ id }) =>
      await canManageAwards(userId, id, database)),
  );
  if (!authorized.some(Boolean)) {
    throw new UnitManagementError("Manage Awards for a Unit this Player currently belongs to.");
  }
}

export async function grantUnitAward(
  input: { unitId: unknown; awardId: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(input.unitId, "Unit");
  const awardId = requiredText(input.awardId, "Award");
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      const unit = await requireUnitAwardAccess(userId, unitId, tx);
      const award = await tx.awardDefinition.findFirst({
        where: { id: awardId, category: "UNIT", rootUnitId: unit.rootUnitId },
        select: {
          id: true,
          rootUnitId: true,
          issuingUnitId: true,
          grantPolicy: true,
          possessionPolicy: true,
          archivedAt: true,
          inactiveAt: true,
          name: true,
          imageRef: true,
          description: true,
        },
      });
      if (!award) throw new UnitManagementError("Select a Unit Award from this RootUnit.");
      if (award.archivedAt || award.inactiveAt) {
        throw new UnitManagementError("This Award is archived or inactive.");
      }
      await requireAwardGrantPolicyAccess(userId, award, unitId, tx);
      const variant = await tx.awardVariant.findFirst({
        where: { awardId, archivedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      const availableVariant = variant ?? await tx.awardVariant.create({
        data: {
          awardId,
          name: award.name,
          imageRef: award.imageRef,
          description: award.description,
          sortOrder: 0,
        },
        select: { id: true },
      });
      if (award.possessionPolicy === "COLLECTIBLE") {
        const existing = await tx.awardGrantInstance.findFirst({
          where: { awardId, unitId, status: "ACTIVE" },
          select: { id: true },
        });
        if (existing) throw new UnitManagementError("This Unit already holds that Award.");
      }
      if (award.possessionPolicy === "EXCLUSIVE") {
        await tx.awardGrantInstance.updateMany({
          where: { awardId, unitId, status: "ACTIVE" },
          data: { status: "SUPERSEDED", supersededAt: new Date() },
        });
        await tx.unitAwardGrant.deleteMany({ where: { unitId, awardId } });
      }
      await tx.unitAwardGrant.create({ data: { unitId, awardId } });
      await tx.awardGrantInstance.create({
        data: {
          awardId,
          variantId: availableVariant.id,
          unitId,
          issuingUnitId: award.issuingUnitId ?? award.rootUnitId,
          recipientUnitId: unitId,
        },
      });
      return { unitId, rootUnitId: unit.rootUnitId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("This Unit already holds that Award.");
    throw error;
  }
}

export async function removeUnitAward(
  input: { unitId: unknown; awardId: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(input.unitId, "Unit");
  const awardId = requiredText(input.awardId, "Award");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const unit = await requireUnitAwardAccess(userId, unitId, tx);
    const award = await tx.awardDefinition.findFirst({
      where: { id: awardId, category: "UNIT", rootUnitId: unit.rootUnitId },
      select: { id: true, rootUnitId: true, issuingUnitId: true },
    });
    if (!award) throw new UnitManagementError("Unit Award not found.");
    const issuingUnitId = award.issuingUnitId ?? award.rootUnitId;
    if (!(await canManageAwards(userId, issuingUnitId, tx))) {
      throw new UnitManagementError("Only issuing-authority MANAGE_AWARDS may revoke this Unit Award.");
    }
    const result = await tx.unitAwardGrant.deleteMany({
      where: {
        unitId,
        awardId,
        award: { is: { rootUnitId: unit.rootUnitId, category: "UNIT" } },
      },
    });
    if (result.count !== 1) throw new UnitManagementError("This Unit does not currently hold that Award.");
    await tx.awardGrantInstance.updateMany({
      where: { awardId, unitId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date(), revokedByUserId: userId },
    });
    return { unitId, rootUnitId: unit.rootUnitId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function grantPlayerAward(
  input: { playerId: unknown; awardId: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const getPlayerUnitIds = dependencies.getCurrentUnitIdsForPlayer ?? getCurrentUnitIdsForPlayer;
  const playerId = requiredText(input.playerId, "Player");
  const awardId = requiredText(input.awardId, "Award");
  try {
    return await db.$transaction(async (tx) => {
      const userId = await requireUser(getUserId);
      if (!(await tx.player.findUnique({ where: { playerId }, select: { playerId: true } }))) {
        throw new UnitManagementError("Player not found.");
      }
      const award = await tx.awardDefinition.findFirst({
        where: { id: awardId, category: "PLAYER" },
        select: {
          id: true,
          rootUnitId: true,
          issuingUnitId: true,
          grantPolicy: true,
          possessionPolicy: true,
          archivedAt: true,
          inactiveAt: true,
          name: true,
          imageRef: true,
          description: true,
        },
      });
      if (!award) throw new UnitManagementError("Select a Player Award.");
      if (award.archivedAt || award.inactiveAt) {
        throw new UnitManagementError("This Award is archived or inactive.");
      }
      const qualifyingUnitId = await requirePlayerAwardAccess(
        userId,
        playerId,
        award.rootUnitId,
        tx,
        getPlayerUnitIds,
      );
      if (!qualifyingUnitId) throw new UnitManagementError("The Player has no qualifying Unit.");
      await requireAwardGrantPolicyAccess(userId, award, qualifyingUnitId, tx);
      const variant = await tx.awardVariant.findFirst({
        where: { awardId, archivedAt: null },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      const availableVariant = variant ?? await tx.awardVariant.create({
        data: {
          awardId,
          name: award.name,
          imageRef: award.imageRef,
          description: award.description,
          sortOrder: 0,
        },
        select: { id: true },
      });
      if (award.possessionPolicy === "COLLECTIBLE") {
        const existing = await tx.awardGrantInstance.findFirst({
          where: { awardId, playerId, status: "ACTIVE" },
          select: { id: true },
        });
        if (existing) throw new UnitManagementError("This Player already holds that Award.");
      }
      if (award.possessionPolicy === "EXCLUSIVE") {
        await tx.awardGrantInstance.updateMany({
          where: { awardId, playerId, status: "ACTIVE" },
          data: { status: "SUPERSEDED", supersededAt: new Date() },
        });
        await tx.playerAwardGrant.deleteMany({ where: { playerId, awardId } });
      }
      await tx.playerAwardGrant.create({ data: { playerId, awardId } });
      await tx.awardGrantInstance.create({
        data: {
          awardId,
          variantId: availableVariant.id,
          playerId,
          issuingUnitId: award.issuingUnitId ?? award.rootUnitId,
          recipientUnitId: qualifyingUnitId,
        },
      });
      return { playerId, rootUnitId: award.rootUnitId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (duplicateName(error)) throw new UnitManagementError("This Player already holds that Award.");
    throw error;
  }
}

export async function removePlayerAward(
  input: { playerId: unknown; awardId: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const getPlayerUnitIds = dependencies.getCurrentUnitIdsForPlayer ?? getCurrentUnitIdsForPlayer;
  const playerId = requiredText(input.playerId, "Player");
  const awardId = requiredText(input.awardId, "Award");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const award = await tx.awardDefinition.findFirst({
      where: { id: awardId, category: "PLAYER" },
      select: { id: true, rootUnitId: true, issuingUnitId: true },
    });
    if (!award) throw new UnitManagementError("Player Award not found.");
    const issuingUnitId = award.issuingUnitId ?? award.rootUnitId;
    if (!(await canManageAwards(userId, issuingUnitId, tx))) {
      throw new UnitManagementError("Only issuing-authority MANAGE_AWARDS may revoke this Player Award.");
    }
    await requirePlayerAwardRemovalAccess(userId, playerId, award.rootUnitId, tx, getPlayerUnitIds);
    const result = await tx.playerAwardGrant.deleteMany({
      where: { playerId, awardId },
    });
    if (result.count !== 1) throw new UnitManagementError("This Player does not currently hold that Award.");
    await tx.awardGrantInstance.updateMany({
      where: { awardId, playerId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date(), revokedByUserId: userId },
    });
    return { playerId, rootUnitId: award.rootUnitId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function listAwardBoards(
  unitIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(unitIdValue, "Unit");
  const userId = await requireUser(getUserId);
  if (!(await canPrepareAwardBoards(userId, unitId, db))
    && !(await canManageAwards(userId, unitId, db))) {
    throw new UnitManagementError("AWARD_BOARD or MANAGE_AWARDS permission is required to manage Award Boards.");
  }
  return db.awardBoard.findMany({
    where: { unitId },
    include: {
      entries: {
        include: {
          award: { select: { id: true, name: true, possessionPolicy: true } },
          variant: { select: { id: true, name: true } },
          player: { select: { playerId: true, name: true, robloxUsername: true } },
          recipientUnit: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
  });
}

export async function createAwardBoard(
  input: { unitId: unknown; name: unknown },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const unitId = requiredText(input.unitId, "Unit");
  const name = requiredText(input.name, "Board name", 128);
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    if (!(await canPrepareAwardBoards(userId, unitId, tx))
      && !(await canManageAwards(userId, unitId, tx))) {
      throw new UnitManagementError("AWARD_BOARD or MANAGE_AWARDS permission is required to create Award Boards.");
    }
    return tx.awardBoard.create({
      data: { unitId, name, createdByUserId: userId, status: "DRAFT" },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function saveAwardBoardEntry(
  input: {
    boardId: unknown;
    playerId?: unknown;
    unitId?: unknown;
    awardId: unknown;
    variantId: unknown;
    quantity: unknown;
    exclusiveReplacement?: unknown;
    recommendationCitation?: unknown;
  },
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const boardId = requiredText(input.boardId, "Board");
  const awardId = requiredText(input.awardId, "Award");
  const variantId = requiredText(input.variantId, "Variant");
  const quantity = typeof input.quantity === "number"
    ? input.quantity
    : Number.parseInt(typeof input.quantity === "string" ? input.quantity : "", 10);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new UnitManagementError("Award quantity must be from 1 to 100.");
  }
  const playerId = typeof input.playerId === "string" && input.playerId.trim()
    ? input.playerId.trim()
    : null;
  const recipientUnitId = typeof input.unitId === "string" && input.unitId.trim()
    ? input.unitId.trim()
    : null;
  if ((playerId === null) === (recipientUnitId === null)) {
    throw new UnitManagementError("Select exactly one Player or Unit recipient.");
  }
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const board = await tx.awardBoard.findUnique({
      where: { id: boardId },
      select: { id: true, unitId: true, status: true },
    });
    if (!board) throw new UnitManagementError("Award Board not found.");
    if (board.status === "FINALIZED" || board.status === "SUBMITTED" || board.status === "CONFIRMED") {
      throw new UnitManagementError("A submitted or finalized Board cannot be edited.");
    }
    if (!(await canPrepareAwardBoards(userId, board.unitId, tx))
      && !(await canManageAwards(userId, board.unitId, tx))) {
      throw new UnitManagementError("AWARD_BOARD or MANAGE_AWARDS permission is required to edit Award Boards.");
    }
    const award = await tx.awardDefinition.findFirst({
      where: { id: awardId, category: playerId ? "PLAYER" : "UNIT" },
      select: {
        id: true,
        rootUnitId: true,
        variants: { where: { id: variantId, archivedAt: null }, select: { id: true } },
      },
    });
    if (!award || award.variants.length !== 1) throw new UnitManagementError("Variant is not available for this Award.");
    if (playerId) {
      const memberships = await getCurrentUnitIdsForPlayer(playerId, tx);
      const units = memberships.length === 0
        ? []
        : await tx.unit.findMany({
          where: { id: { in: memberships }, rootUnitId: award.rootUnitId },
          select: { id: true },
        });
      if (units.length === 0) throw new UnitManagementError("The Player is not eligible in this Award Nation.");
      const permitted = await Promise.all(units.map(async ({ id }) =>
        (await canPrepareAwardBoards(userId, id, tx))
        || (await canManageAwards(userId, id, tx))));
      if (!permitted.some(Boolean)) {
        throw new UnitManagementError("The Player is outside your Award recommendation scope.");
      }
    } else if (recipientUnitId) {
      const recipient = await tx.unit.findUnique({
        where: { id: recipientUnitId },
        select: { id: true, rootUnitId: true },
      });
      if (!recipient || recipient.rootUnitId !== award.rootUnitId) {
        throw new UnitManagementError("Cross-Nation and invalid Unit recipients are not allowed.");
      }
      if (!(await canPrepareAwardBoards(userId, recipientUnitId, tx))
        && !(await canManageAwards(userId, recipientUnitId, tx))) {
        throw new UnitManagementError("The Unit is outside your Award recommendation scope.");
      }
    }
    return tx.awardBoardEntry.create({
      data: {
        boardId,
        playerId,
        unitId: recipientUnitId,
        awardId,
        variantId,
        quantity,
        exclusiveReplacement: input.exclusiveReplacement === true
          || input.exclusiveReplacement === "true",
        recommendationCitation: typeof input.recommendationCitation === "string" && input.recommendationCitation.trim()
          ? input.recommendationCitation.trim()
          : null,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function confirmAwardBoard(
  boardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const boardId = requiredText(boardIdValue, "Board");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const board = await tx.awardBoard.findUnique({
      where: { id: boardId },
      select: { id: true, unitId: true, status: true },
    });
    if (!board) throw new UnitManagementError("Award Board not found.");
    if (board.status === "FINALIZED") throw new UnitManagementError("A finalized Board cannot be changed.");
    if (!(await canPrepareAwardBoards(userId, board.unitId, tx))
      && !(await canManageAwards(userId, board.unitId, tx))) {
      throw new UnitManagementError("AWARD_BOARD or MANAGE_AWARDS permission is required to submit Award Boards.");
    }
    if ((await tx.awardBoardEntry.count({ where: { boardId } })) === 0) {
      throw new UnitManagementError("Add at least one recipient before confirmation.");
    }
    return tx.awardBoard.update({
      where: { id: boardId },
      data: {
        status: "SUBMITTED",
        submittedByUserId: userId,
        submittedAt: new Date(),
        reviewedByUserId: null,
        reviewedAt: null,
        revisionReason: null,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function returnAwardBoardForRevision(
  boardIdValue: unknown,
  reasonValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const boardId = requiredText(boardIdValue, "Board");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const board = await tx.awardBoard.findUnique({
      where: { id: boardId },
      select: { id: true, unitId: true, status: true },
    });
    if (!board) throw new UnitManagementError("Award Board not found.");
    if (board.status !== "SUBMITTED" && board.status !== "CONFIRMED") {
      throw new UnitManagementError("Only a submitted Board can be returned for revision.");
    }
    if (!(await canManageAwards(userId, board.unitId, tx))) {
      throw new UnitManagementError("MANAGE_AWARDS permission is required to return a Board.");
    }
    return tx.awardBoard.update({
      where: { id: boardId },
      data: {
        status: "DRAFT",
        reviewedByUserId: userId,
        reviewedAt: new Date(),
        revisionReason: typeof reasonValue === "string" && reasonValue.trim()
          ? reasonValue.trim()
          : null,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function archiveAwardBoard(
  boardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const boardId = requiredText(boardIdValue, "Board");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const board = await tx.awardBoard.findUnique({
      where: { id: boardId },
      select: { id: true, unitId: true, status: true, createdByUserId: true },
    });
    if (!board) throw new UnitManagementError("Award Board not found.");
    if (board.status === "FINALIZED") throw new UnitManagementError("A finalized Board cannot be archived.");
    if (!(await canManageAwards(userId, board.unitId, tx))
      && !(board.createdByUserId === userId
        && (await canPrepareAwardBoards(userId, board.unitId, tx)))) {
      throw new UnitManagementError("Not authorized to archive this Board.");
    }
    return tx.awardBoard.update({
      where: { id: boardId },
      data: { status: "ARCHIVED" },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function finalizeAwardBoard(
  boardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const getPlayerUnitIds = dependencies.getCurrentUnitIdsForPlayer ?? getCurrentUnitIdsForPlayer;
  const boardId = requiredText(boardIdValue, "Board");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const board = await tx.awardBoard.findUnique({
      where: { id: boardId },
      include: {
        createdBy: { select: { id: true } },
        entries: {
          include: {
            award: true,
            variant: true,
          },
        },
      },
    });
    if (!board) throw new UnitManagementError("Award Board not found.");
    if (board.status === "FINALIZED") throw new UnitManagementError("Award Board is already finalized.");
    if (board.status !== "DRAFT"
      && board.status !== "SUBMITTED"
      && board.status !== "CONFIRMED") {
      throw new UnitManagementError("Submit the Award Board before finalization.");
    }
    if (!(await canManageAwards(userId, board.unitId, tx))) {
      throw new UnitManagementError("MANAGE_AWARDS permission is required to finalize Award Boards.");
    }
    if (board.status === "DRAFT" && board.createdBy.id !== userId) {
      throw new UnitManagementError("Only the board creator may finalize their own draft.");
    }
    if (board.entries.length === 0) throw new UnitManagementError("Add at least one recipient before finalization.");

    for (const entry of board.entries) {
      if (entry.quantity < 1 || entry.quantity > 100) {
        throw new UnitManagementError("Award quantities must be from 1 to 100.");
      }
      if (entry.award.archivedAt || entry.award.inactiveAt || entry.variant.archivedAt) {
        throw new UnitManagementError("The Board contains an archived or inactive Award or variant.");
      }

      let qualifyingUnitId: string | null = null;
      if (entry.playerId) {
        const playerUnitIds = await getPlayerUnitIds(entry.playerId, tx);
        const memberships = playerUnitIds.length === 0
          ? []
          : await tx.unit.findMany({
            where: { id: { in: playerUnitIds }, rootUnitId: entry.award.rootUnitId },
            select: { id: true },
          });
        qualifyingUnitId = memberships[0]?.id ?? null;
        if (!qualifyingUnitId) throw new UnitManagementError("A Player recipient has no active Unit in the Award Nation.");
      } else if (entry.unitId) {
        const recipient = await tx.unit.findUnique({
          where: { id: entry.unitId },
          select: { id: true, rootUnitId: true },
        });
        if (!recipient || recipient.rootUnitId !== entry.award.rootUnitId) {
          throw new UnitManagementError("Cross-Nation and invalid Unit recipients are not allowed.");
        }
        qualifyingUnitId = recipient.id;
      }
      if (!qualifyingUnitId) throw new UnitManagementError("Award recipient is invalid.");
      if (!(await canManageAwards(userId, qualifyingUnitId, tx))) {
        throw new UnitManagementError("MANAGE_AWARDS authority is required at the recipient Unit.");
      }

      await requireAwardGrantPolicyAccess(
        userId,
        entry.award,
        qualifyingUnitId,
        tx,
      );

      for (let index = 0; index < entry.quantity; index += 1) {
        if (entry.award.possessionPolicy === "COLLECTIBLE") {
          const active = entry.playerId
            ? await tx.awardGrantInstance.findFirst({
              where: { awardId: entry.awardId, playerId: entry.playerId, status: "ACTIVE" },
              select: { id: true },
            })
            : await tx.awardGrantInstance.findFirst({
              where: { awardId: entry.awardId, unitId: entry.unitId, status: "ACTIVE" },
              select: { id: true },
            });
          if (active) throw new UnitManagementError("A collectible Award cannot be granted twice.");
        }

        if (entry.award.possessionPolicy === "EXCLUSIVE" || entry.exclusiveReplacement) {
          if (entry.playerId) {
            await tx.awardGrantInstance.updateMany({
              where: { awardId: entry.awardId, playerId: entry.playerId, status: "ACTIVE" },
              data: { status: "SUPERSEDED", supersededAt: new Date() },
            });
            await tx.playerAwardGrant.deleteMany({
              where: { playerId: entry.playerId, awardId: entry.awardId },
            });
          } else if (entry.unitId) {
            await tx.awardGrantInstance.updateMany({
              where: { awardId: entry.awardId, unitId: entry.unitId, status: "ACTIVE" },
              data: { status: "SUPERSEDED", supersededAt: new Date() },
            });
            await tx.unitAwardGrant.deleteMany({
              where: { unitId: entry.unitId, awardId: entry.awardId },
            });
          }
        }

        if (entry.playerId) {
          await tx.playerAwardGrant.upsert({
            where: { awardId_playerId: { awardId: entry.awardId, playerId: entry.playerId } },
            update: {},
            create: { awardId: entry.awardId, playerId: entry.playerId },
          });
          await tx.awardGrantInstance.create({
            data: {
              awardId: entry.awardId,
              variantId: entry.variantId,
              playerId: entry.playerId,
              issuingUnitId: entry.award.issuingUnitId ?? entry.award.rootUnitId,
              recipientUnitId: qualifyingUnitId,
            },
          });
        } else if (entry.unitId) {
          await tx.unitAwardGrant.upsert({
            where: { awardId_unitId: { awardId: entry.awardId, unitId: entry.unitId } },
            update: {},
            create: { awardId: entry.awardId, unitId: entry.unitId },
          });
          await tx.awardGrantInstance.create({
            data: {
              awardId: entry.awardId,
              variantId: entry.variantId,
              unitId: entry.unitId,
              issuingUnitId: entry.award.issuingUnitId ?? entry.award.rootUnitId,
              recipientUnitId: qualifyingUnitId,
            },
          });
        }
      }
    }

    return tx.awardBoard.update({
      where: { id: boardId },
      data: {
        status: "FINALIZED",
        reviewedByUserId: userId,
        reviewedAt: new Date(),
        finalizedByUserId: userId,
        finalizedAt: new Date(),
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function archiveAward(
  awardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const awardId = requiredText(awardIdValue, "Award");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const award = await tx.awardDefinition.findUnique({
      where: { id: awardId },
      select: { id: true, rootUnitId: true, issuingUnitId: true },
    });
    if (!award) throw new UnitManagementError("Award not found.");
    const unitId = award.issuingUnitId ?? award.rootUnitId;
    if (!(await canManageRootAwardCatalog(userId, unitId, tx))) {
      throw new UnitManagementError("MANAGE_AWARDS permission is required to archive Awards.");
    }
    return tx.awardDefinition.update({
      where: { id: awardId },
      data: { archivedAt: new Date(), inactiveAt: new Date() },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function reactivateAward(
  awardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const awardId = requiredText(awardIdValue, "Award");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const award = await tx.awardDefinition.findUnique({
      where: { id: awardId },
      select: { id: true, rootUnitId: true, issuingUnitId: true },
    });
    if (!award) throw new UnitManagementError("Award not found.");
    const unitId = award.issuingUnitId ?? award.rootUnitId;
    if (!(await canManageRootAwardCatalog(userId, unitId, tx))) {
      throw new UnitManagementError("MANAGE_AWARDS permission is required to reactivate Awards.");
    }
    const issuingUnit = await tx.unit.findUnique({
      where: { id: unitId },
      select: { id: true, rootUnitId: true, dissolvedAt: true },
    });
    if (!issuingUnit?.rootUnitId || issuingUnit.dissolvedAt) {
      throw new UnitManagementError("The issuing Unit is dissolved or invalid.");
    }
    return tx.awardDefinition.update({
      where: { id: awardId },
      data: { archivedAt: null, inactiveAt: null },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function revokeAwardGrantInstance(
  grantIdValue: unknown,
  reason: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const grantId = requiredText(grantIdValue, "Grant instance");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const grant = await tx.awardGrantInstance.findUnique({
      where: { id: grantId },
      select: { id: true, awardId: true, status: true, issuingUnitId: true },
    });
    if (!grant) throw new UnitManagementError("Grant instance not found.");
    if (grant.status !== "ACTIVE") throw new UnitManagementError("Only active grant instances can be revoked.");
    if (!(await canRevokeAwards(userId, grant.issuingUnitId, tx))) {
      throw new UnitManagementError("Only the issuing authority may revoke this grant.");
    }
    return tx.awardGrantInstance.update({
      where: { id: grantId },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
        revokedByUserId: userId,
        privateCitation: typeof reason === "string" && reason.trim() ? reason.trim() : null,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function previewPermanentAwardDeletion(
  awardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const awardId = requiredText(awardIdValue, "Award");
  const userId = await requireUser(getUserId);
  const award = await db.awardDefinition.findUnique({
    where: { id: awardId },
    select: {
      id: true,
      name: true,
      rootUnitId: true,
      issuingUnitId: true,
      variants: { select: { id: true, name: true } },
      playerGrants: { select: { playerId: true } },
      unitGrants: { select: { unitId: true } },
      grantInstances: { select: { id: true } },
      _count: { select: { playerGrants: true, unitGrants: true, variants: true, grantInstances: true } },
    },
  });
  if (!award) throw new UnitManagementError("Award not found.");
  const issuingUnitId = award.issuingUnitId ?? award.rootUnitId;
  const owningUnit = await db.unit.findUnique({
    where: { id: issuingUnitId },
    select: { id: true, commanderUserId: true, parentId: true },
  });
  if (!owningUnit) throw new UnitManagementError("Issuing Unit not found.");

  let commanderUnitId: string | null = null;
  for (const membership of await db.authorizedUserMembership.findMany({
    where: { userId, endedAt: null, authorityLevel: 0 },
    select: { unitId: true, authorityLevel: true },
  })) {
    if (membership.authorityLevel === 0) commanderUnitId = membership.unitId;
  }
  if (!commanderUnitId) throw new UnitManagementError("Only a Unit Commander may permanently delete Awards.");
  const commanderUnit = await db.unit.findUnique({
    where: { id: commanderUnitId },
    select: { id: true, commanderUserId: true, parentId: true },
  });
  if (!commanderUnit || commanderUnit.commanderUserId !== userId) {
    throw new UnitManagementError("Only a Unit Commander may permanently delete Awards.");
  }
  let currentId: string | null = issuingUnitId;
  const visited = new Set<string>();
  let descendant = false;
  while (currentId) {
    if (visited.has(currentId)) throw new UnitManagementError("Invalid Unit hierarchy.");
    visited.add(currentId);
    if (currentId === commanderUnitId) {
      descendant = true;
      break;
    }
    const current: { parentId: string | null } | null = await db.unit.findUnique({
      where: { id: currentId },
      select: { parentId: true },
    });
    currentId = current?.parentId ?? null;
  }
  if (!descendant) throw new UnitManagementError("Award deletion is limited to the Commander hierarchy.");

  return {
    awardId: award.id,
    name: award.name,
    variantCount: award._count.variants,
    playerGrantCount: award._count.playerGrants,
    unitGrantCount: award._count.unitGrants,
    grantInstanceCount: award._count.grantInstances,
  };
}

export async function permanentlyDeleteAwardVariant(
  variantIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const variantId = requiredText(variantIdValue, "Award Variant");
  return db.$transaction(async (tx) => {
    const userId = await requireUser(getUserId);
    const variant = await tx.awardVariant.findUnique({
      where: { id: variantId },
      select: {
        id: true,
        name: true,
        award: { select: { id: true, rootUnitId: true, issuingUnitId: true } },
      },
    });
    if (!variant) throw new UnitManagementError("Award variant not found.");
    const issuingUnitId = variant.award.issuingUnitId ?? variant.award.rootUnitId;
    const memberships = await tx.authorizedUserMembership.findMany({
      where: { userId, endedAt: null, authorityLevel: 0 },
      select: { unitId: true },
    });
    if (memberships.length === 0) {
      throw new UnitManagementError("Only a Unit Commander may permanently delete Award variants.");
    }
    let authorized = false;
    for (const membership of memberships) {
      const commander = await tx.unit.findUnique({
        where: { id: membership.unitId },
        select: { commanderUserId: true },
      });
      if (commander?.commanderUserId !== userId) continue;
      let currentId: string | null = issuingUnitId;
      const visited = new Set<string>();
      while (currentId) {
        if (visited.has(currentId)) break;
        visited.add(currentId);
        if (currentId === membership.unitId) {
          authorized = true;
          break;
        }
        const current: { parentId: string | null } | null = await tx.unit.findUnique({
          where: { id: currentId },
          select: { parentId: true },
        });
        currentId = current?.parentId ?? null;
      }
    }
    if (!authorized) {
      throw new UnitManagementError("Variant deletion is limited to a Commander hierarchy.");
    }
    const [boardEntries, grantInstances] = await Promise.all([
      tx.awardBoardEntry.count({ where: { variantId } }),
      tx.awardGrantInstance.count({ where: { variantId } }),
    ]);
    await tx.awardBoardEntry.deleteMany({ where: { variantId } });
    await tx.awardGrantInstance.deleteMany({ where: { variantId } });
    await tx.awardVariant.delete({ where: { id: variantId } });
    return {
      variantId,
      name: variant.name,
      boardEntryCount: boardEntries,
      grantInstanceCount: grantInstances,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function permanentlyDeleteAward(
  awardIdValue: unknown,
  dependencies: AwardDependencies = {},
) {
  const db = dependencies.db ?? prisma;
  const getUserId = dependencies.getUserId ?? getAuthenticatedUserId;
  const awardId = requiredText(awardIdValue, "Award");
  const preview = await previewPermanentAwardDeletion(awardId, { db, getUserId });
  return db.$transaction(async (tx) => {
    await tx.playerAwardGrant.deleteMany({ where: { awardId } });
    await tx.unitAwardGrant.deleteMany({ where: { awardId } });
    await tx.awardGrantInstance.deleteMany({ where: { awardId } });
    await tx.awardGrantAuthority.deleteMany({ where: { awardId } });
    await tx.awardVariant.deleteMany({ where: { awardId } });
    await tx.awardDefinition.delete({ where: { id: awardId } });
    return preview;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
