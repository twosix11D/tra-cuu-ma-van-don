// POST /api/pot-token — mint a YouTube proof-of-origin (PO) token for TurboTV.
//
// TurboTV (iOS) POSTs {"content_binding": "<12-char device id>"} and gets
// {"poToken", "contentBinding", "expiresAt"}. The app attaches the token to
// the TVHTML5 /player request as serviceIntegrityDimensions.poToken.
// Minting runs YouTube's BotGuard challenge via the vendored provider
// (api/_lib/pot/, upstream bgutil-ytdlp-pot-provider v2.0.2). Cold mint
// takes ~30s (BotGuard runs from scratch), warm mint ~5-7s (minter cached
// in this container), so maxDuration is 60.
//
// No auth: same as the upstream provider and Opaline's solver-server.
// Browser-originated requests are rejected (Origin / Sec-Fetch-Site check)
// so the endpoint cannot be driven from a web page. The token value is
// never logged, only its length.

import type { VercelRequest, VercelResponse } from "@vercel/node";
import { SessionManager } from "./_lib/pot/session_manager.js";
import { strerror } from "./_lib/pot/utils.js";

export const config = { maxDuration: 60 };

// One manager per container: keeps the BotGuard minter cached between
// invocations on the same warm container (cold mint ~30s, warm ~5-7s).
const sessionManager = new SessionManager();

function readBody(req: VercelRequest): Record<string, unknown> {
  if (typeof req.body === "string") {
    try {
      const parsed: unknown = JSON.parse(req.body);
      return typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === "object" && req.body !== null
    ? (req.body as Record<string, unknown>)
    : {};
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Same guard as the upstream provider: refuse browser-originated calls.
  const origin = req.headers.origin;
  const fetchSite = (
    req.headers["sec-fetch-site"] as string | undefined
  )?.toLowerCase();
  if (origin || fetchSite === "cross-site") {
    res
      .status(403)
      .json({ error: "Browser-originated requests are not allowed" });
    return;
  }

  const body = readBody(req);
  const contentBinding = body.content_binding;
  if (
    typeof contentBinding !== "string" ||
    contentBinding.length < 1 ||
    contentBinding.length > 1024
  ) {
    res.status(400).json({ error: "content_binding is required" });
    return;
  }

  try {
    const data = await sessionManager.generatePoToken(contentBinding);
    console.log(
      `pot-token: minted binding_len=${contentBinding.length} poToken_len=${data.poToken.length}`,
    );
    res.status(200).json(data);
  } catch (e) {
    console.error(`pot-token: mint failed: ${strerror(e)}`);
    res.status(500).json({ error: "Failed to mint PO token" });
  }
}
