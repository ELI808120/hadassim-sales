import { redirect } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { checkAdmin } from "@/lib/auth";
import Dashboard from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const access = await checkAdmin();

  if (!access.ok && access.reason === "not-signed-in") redirect("/sign-in");

  if (!access.ok) {
    return (
      <div className="center">
        <h1>אין הרשאה</h1>
        <p className="note">
          החשבון {access.reason.replace("not-admin:", "")} אינו מורשה לניהול האתר.
        </p>
        <UserButton />
      </div>
    );
  }

  return <Dashboard adminEmail={access.email} />;
}
