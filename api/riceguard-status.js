import { readFileSync } from "node:fs";

const defaults = JSON.parse(readFileSync(new URL("../public/riceguard/connection.json", import.meta.url), "utf8"));
const allowedOrigins = new Set(["https://zhang-hn-1.github.io", "https://shawn-nine.vercel.app"]);
const pointer = "https://raw.githubusercontent.com/zhang-hn-1/shawn/riceguard-endpoint/connection.json";

export function validOrigin(value) {
  return typeof value === "string" && /^https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com$/.test(value);
}

export default async function status(req, res) {
  if (allowedOrigins.has(req.headers.origin)) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).end();
  let origin = defaults.origin;
  let fieldMonitor = defaults.fieldMonitor === true;
  try {
    const config = await fetch(pointer, {signal: AbortSignal.timeout(2200), redirect: "error"});
    if (config.ok) {
      const current = await config.json();
      if (validOrigin(current.origin)) {
        origin = current.origin;
        fieldMonitor = current.fieldMonitor === true;
      }
    }
  } catch { /* The bundled address remains available when GitHub is unreachable. */ }
  if (!validOrigin(origin)) return res.status(503).json({state:"unknown"});
  try {
    const probe = await fetch(origin + "/api/v1/rk3588/telemetry", {
      redirect: "error", signal: AbortSignal.timeout(3500), headers: {Accept:"application/json"}
    });
    // A protected presentation gateway challenges before it forwards to the board.
    // Only authenticated telemetry can verify the NPU itself.
    if (probe.status === 401 && /^Basic(?:\s|$)/i.test(probe.headers.get("www-authenticate") || "")) {
      return res.json({state:"available", origin, fieldMonitor});
    }
    if (probe.ok && probe.headers.get("content-type")?.includes("application/json")) {
      const telemetry = await probe.json();
      if (telemetry.is_real_hardware === true && telemetry.inference_engine?.npu_accelerated === true) {
        return res.json({state:"online", origin, fieldMonitor:false});
      }
    }
    return res.json({state:"unreachable"});
  } catch {
    return res.json({state:"unreachable"});
  }
}
