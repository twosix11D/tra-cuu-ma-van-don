// GET /api/diag — temporary diagnostics for the /api/pot-token rollout.
// Reports the Node runtime version and whether the pot minter modules load.
// Remove this endpoint once the minter is proven live. Never logs secrets.
import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = { maxDuration: 60 };

type Check = { ok: boolean; error?: string };

async function tryStep(fn: () => Promise<unknown>): Promise<Check> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    };
  }
}

export default async function handler(
  _req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  const youtubei = await tryStep(() => import("youtubei.js"));
  const sessionModule = await tryStep(
    () => import("./_lib/pot/session_manager.js"),
  );
  let construct: Check = { ok: false, error: "skipped (module failed)" };
  if (sessionModule.ok) {
    construct = await tryStep(async () => {
      const { SessionManager } = await import(
        "./_lib/pot/session_manager.js"
      );
      new SessionManager(false);
    });
  }
  res.status(200).json({
    node: process.version,
    youtubei,
    sessionModule,
    construct,
  });
}
