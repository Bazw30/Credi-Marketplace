import { mkdir, writeFile } from "node:fs/promises";

const endpoint = process.env.CREDI_HEALTH_URL;
if (!endpoint) throw new Error("CREDI_HEALTH_URL is required");

const parsed = new URL(endpoint);
if (parsed.protocol !== "https:" || parsed.hostname !== "credi-marketplace-afiliados.vercel.app" || parsed.pathname !== "/api/health/ready" || parsed.search) {
  throw new Error("Health monitor is restricted to the canonical HTTPS production host");
}

const attempts = [];
let healthy = false;
let lastError = null;

for (let attempt = 1; attempt <= 3; attempt += 1) {
  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { accept: "application/json", "cache-control": "no-cache" },
      signal: AbortSignal.timeout(12_000),
    });
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      throw new Error(`Unexpected content type: ${contentType || "missing"}`);
    }
    const body = await response.json();
    const checks = body?.checks ?? {};
    const passed =
      response.status === 200 &&
      body?.status === "ok" &&
      checks.database === "operational" &&
      checks.authentication === "configured";
    attempts.push({
      attempt,
      http_status: response.status,
      application_status: body?.status ?? "missing",
      database: checks.database ?? "missing",
      authentication: checks.authentication ?? "missing",
      passed,
    });
    if (passed) {
      healthy = true;
      break;
    }
    lastError = "Health response failed the production readiness contract";
  } catch (error) {
    lastError = error instanceof Error ? error.message : "unknown_health_check_error";
    attempts.push({ attempt, passed: false, error: lastError });
  }
  if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2_000));
}

const report = {
  checked_at: new Date().toISOString(),
  target: endpoint,
  result: healthy ? "HEALTHY" : "UNHEALTHY",
  attempts,
  error: healthy ? null : lastError,
};
await mkdir("monitoring-reports", { recursive: true });
await writeFile("monitoring-reports/production-health.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (!healthy) process.exitCode = 1;
