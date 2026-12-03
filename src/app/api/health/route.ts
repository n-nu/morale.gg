import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { matchesStagingRuntimeDatabase } from "@/lib/staging-runtime-identity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const databaseUrl = process.env.DATABASE_URL;
    const expectedHost = process.env.STAGING_RUNTIME_EXPECTED_DATABASE_HOST;
    const expectedDatabase = process.env.STAGING_RUNTIME_EXPECTED_DATABASE_NAME;
    if (!databaseUrl || !expectedHost || !expectedDatabase) {
      console.error("Staging database health check failed: runtime database identity is unavailable");
      return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const rows = await prisma.$queryRaw<{ database_name: string }[]>`SELECT current_database() AS database_name`;
    if (!matchesStagingRuntimeDatabase({
      databaseUrl,
      expectedHost,
      expectedDatabase,
      currentDatabase: rows[0]?.database_name,
    })) {
      console.error("Staging database health check failed: database identity does not match");
      return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Staging database health check failed: connection or identity check unavailable");
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
