import { Suspense } from "react";

import { MentorStudentNav } from "@/features/bookings/components/mentor-student-nav";

/** Every page for one student shares "Back to students" and the tab row. Each page still checks access. */
export default function MentorStudentLayout({ children }: LayoutProps<"/mentor/students/[studentId]">) {
  return (
    <>
      <Suspense fallback={<div className="mb-6 min-h-[6.25rem]" aria-hidden="true" />}>
        <MentorStudentNav />
      </Suspense>
      {children}
    </>
  );
}
