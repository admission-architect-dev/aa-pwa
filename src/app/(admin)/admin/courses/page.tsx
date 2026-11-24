import { redirect } from "next/navigation";

/** Courses are edited inside each university; this menu item opens the fee check list (UNI-02). */
export default function AdminCoursesPage() {
  redirect("/admin/universities/stale-fees");
}
