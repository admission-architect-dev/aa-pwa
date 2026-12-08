import { describe, expect, it, vi } from "vitest";

vi.mock("../server/actions", () => ({ subscribePush: vi.fn(), unsubscribePush: vi.fn() }));

import { syncServiceWorker } from "./app-install";

function fakeHost(existing = 0) {
  const unregister = vi.fn(async () => true);
  const host = {
    register: vi.fn(async () => ({}) as ServiceWorkerRegistration),
    getRegistrations: vi.fn(async () => Array.from({ length: existing }, () => ({ unregister }) as unknown as ServiceWorkerRegistration)),
  };
  return { host, unregister };
}

describe("syncServiceWorker", () => {
  it("registers /sw.js for the whole site in production, exactly as before", async () => {
    const { host } = fakeHost();
    await syncServiceWorker("production", host);
    expect(host.register).toHaveBeenCalledExactlyOnceWith("/sw.js", { scope: "/" });
    expect(host.getRegistrations).not.toHaveBeenCalled();
  });

  it("never registers in development", async () => {
    const { host } = fakeHost();
    await syncServiceWorker("development", host);
    expect(host.register).not.toHaveBeenCalled();
  });

  it("removes a worker left by an earlier dev visit, so stale CSS stops being served", async () => {
    const { host, unregister } = fakeHost(2);
    await syncServiceWorker("development", host);
    expect(unregister).toHaveBeenCalledTimes(2);
  });
});
