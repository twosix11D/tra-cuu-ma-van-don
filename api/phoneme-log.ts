// POST /api/phoneme-log — receive a Turbo J2ME test log from the app and
// store it in the private GitHub repo twosix11D/phoneme-logs.
//
// The iPhone app POSTs its log file after a play session (or on exit).
// Auth is a shared key in header `x-log-key` (env LOG_UPLOAD_KEY).
// Storage is the GitHub Contents API with a fine-grained PAT (env
// GITHUB_LOG_TOKEN) scoped to Contents read+write on phoneme-logs only.
// Neither the key nor the token is ever returned or logged.

import type { VercelRequest, VercelResponse } from "@vercel/node";

export const config = { maxDuration: 60 };

const LOGS_OWNER = "twosix11D";
const LOGS_REPO = "phoneme-logs";
const MAX_LOG_BYTES = 1024 * 1024; // 1 MB
const TAIL_BYTES = 400 * 1024; // keep the last 400 KB when over the cap
const NAME_RE = /^[A-Za-z0-9._-]+$/;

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

function validName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 64 &&
    NAME_RE.test(value)
  );
}

function tailBytes(text: string, bytes: number): string {
  const buf = Buffer.from(text, "utf8");
  if (buf.length <= bytes) return text;
  return buf.subarray(buf.length - bytes).toString("utf8");
}

async function githubRequest(
  url: string,
  token: string,
  init: RequestInit,
): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers ?? {}),
    },
  });
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Auth: a missing/mismatched key — including an unset server key —
  // is a plain 401, so the response never reveals server configuration.
  const expected = process.env.LOG_UPLOAD_KEY;
  const header = req.headers["x-log-key"];
  const provided = Array.isArray(header) ? header[0] : header;
  if (!expected || !provided || provided !== expected) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const body = readBody(req);
  const { device, session, appVersion, log } = body;
  if (
    !validName(device) ||
    !validName(session) ||
    typeof appVersion !== "string" ||
    appVersion.length === 0 ||
    appVersion.length > 64 ||
    !NAME_RE.test(appVersion) ||
    typeof log !== "string" ||
    log.length === 0
  ) {
    res.status(400).json({ error: "Invalid body" });
    return;
  }

  const token = process.env.GITHUB_LOG_TOKEN;
  if (!token) {
    res.status(502).json({ error: "Log storage is not configured" });
    return;
  }

  // device/session are restricted to [A-Za-z0-9._-], so no path traversal.
  const path = `logs/${device}/${session}.txt`;
  const text =
    Buffer.byteLength(log, "utf8") > MAX_LOG_BYTES
      ? tailBytes(log, TAIL_BYTES)
      : log;
  const apiUrl = `https://api.github.com/repos/${LOGS_OWNER}/${LOGS_REPO}/contents/${path}`;

  try {
    // Create-or-update: fetch the existing blob SHA first (404 = new file).
    const existing = await githubRequest(apiUrl, token, { method: "GET" });
    let sha: string | undefined;
    if (existing.status === 200) {
      const data = (await existing.json()) as { sha?: unknown };
      if (typeof data.sha === "string") sha = data.sha;
    } else if (existing.status !== 404) {
      res.status(502).json({ error: "GitHub read failed" });
      return;
    }

    const putBody: Record<string, unknown> = {
      message: `log ${device} ${session} ${appVersion}`,
      content: Buffer.from(text, "utf8").toString("base64"),
    };
    if (sha) putBody.sha = sha;

    const saved = await githubRequest(apiUrl, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(putBody),
    });
    if (!saved.ok) {
      res.status(502).json({ error: "GitHub write failed" });
      return;
    }
    const savedData = (await saved.json()) as {
      content?: { sha?: unknown; path?: unknown };
    };
    const savedSha =
      typeof savedData.content?.sha === "string" ? savedData.content.sha : "";
    const savedPath =
      typeof savedData.content?.path === "string"
        ? savedData.content.path
        : path;
    res.status(200).json({ ok: true, path: savedPath, sha: savedSha });
  } catch {
    res.status(502).json({ error: "GitHub request failed" });
  }
}
