import type { Metadata } from "next";

import { PracticeTestsList } from "@/features/practice-tests/components/exam-pages";
import { listMetadata } from "@/features/practice-tests/seo";

export const metadata: Metadata = listMetadata();

export default function PracticeTestsPage() {
  return <PracticeTestsList />;
}
