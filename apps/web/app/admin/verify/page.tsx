import { redirect } from "next/navigation";
import { currentAdmin, safeAdminNext } from "@/lib/admin";
import { AdminSignIn, type AdminSignInQuery } from "../sign-in";

// The old admin code step. Admin sign in is now by emailed code on /admin itself.
export default async function AdminVerify({ searchParams }: { searchParams: Promise<AdminSignInQuery> }) {
  const q = await searchParams;
  if (await currentAdmin()) redirect("/admin");
  return <AdminSignIn next={safeAdminNext(q.next)} q={q} />;
}
