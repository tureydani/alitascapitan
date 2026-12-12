import { getSession } from "@/lib/session";
import AdminNav from "@/components/admin/AdminNav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      {session && <AdminNav username={session.username} role={session.role} />}
      <main className="p-4 md:p-6">{children}</main>
    </div>
  );
}
