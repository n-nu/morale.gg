import { notFound, redirect } from "next/navigation";

import { isStagingAccessEnabled } from "@/lib/staging-access";

export default function LegacyStagingAdminPage() {
  if (!isStagingAccessEnabled()) notFound();
  redirect("/admin/staging");
}
