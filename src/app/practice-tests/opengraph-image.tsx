import { shareImage } from "@/lib/seo/share-image";

export const alt = "Practice tests: The Admission Architect";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return shareImage("Practice tests", "IELTS, SAT, GRE, GMAT, UCAT and LNAT: what they're for, and how to prepare");
}
