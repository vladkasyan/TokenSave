import { ProjectsOverviewClient } from "@/components/dashboard/ProjectsOverviewClient";
import { getSession } from "@/lib/auth";
import { listUserProjects } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const session = await getSession();
  const data = await listUserProjects({
    userId: session.userId,
    userEmail: session.email,
    userName: session.name,
    isDemo: session.isDemo,
  });

  return (
    <ProjectsOverviewClient
      user={data.user}
      isDemoWorkspace={data.isDemoWorkspace}
      initialProjects={data.projects}
    />
  );
}
