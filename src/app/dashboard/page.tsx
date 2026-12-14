import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { getSession } from "@/lib/auth";
import { getDashboardData } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ billing?: string; project?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const initialData = await getDashboardData({
    userId: session.userId,
    userEmail: session.email,
    userName: session.name,
    isDemo: session.isDemo,
    projectId: params?.project,
    range: "30d",
    tag: "all",
  });

  return (
    <DashboardClient
      initialData={initialData}
      billingNotice={params?.billing ?? null}
    />
  );
}
