import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      console.error("Staging database health check failed: runtime DATABASE_URL is missing");
      return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const expectedDatabase = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\/+/, ""));
    const rows = await prisma.$queryRaw<{ database_name: string }[]>`SELECT current_database() AS database_name`;
    if (rows[0]?.database_name !== expectedDatabase) {
      console.error("Staging database health check failed: database identity does not match");
      return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Staging database health check failed: connection or identity check unavailable");
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
