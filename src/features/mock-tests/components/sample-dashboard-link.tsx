import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { cookies } from "next/headers";

import { FormAlert } from "@/components/feedback/form-alert";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getServerDeps } from "@/lib/server-deps";

import { SAMPLE_COOKIE } from "../constants/mock.constants";
import { getSampleAttemptView } from "../server/sample-attempts";

/** After sign-up, points the student back to the guest test finished in this browser (MOCK-13). */
export async function SampleDashboardLink() {
  const jar = await cookies();
  const token = jar.get(SAMPLE_COOKIE)?.value;
  if (!token) return null;
  try {
    const deps = getServerDeps();
    await prepareDatabase(deps);
    const view = await getSampleAttemptView({ get: () => token }, null, deps);
    if (view?.status !== "submitted") return null;
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
  return (
    <div className="mb-6">
      <FormAlert tone="success">
        <Link href="/ielts-sample" className="font-semibold underline">
          See the answers to your IELTS sample
        </Link>
      </FormAlert>
    </div>
  );
}
