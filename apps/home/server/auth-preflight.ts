import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, readAllowedHosts, readServerConfig } from "./config.ts";
import { readAuthMode } from "./home-auth.ts";
import { parseLoopbackUrl } from "./loopback.ts";
import { homeSecurityTokenPath, SECURITY_URL_ENV } from "./security-agent.ts";

type Status = "ok" | "invalid" | "disabled" | "missing" | "unavailable" | "not-file" | "permissions-open" | "acl-not-checked";
type Check = { check: "home-config" | "home-auth" | "security-agent-url" | "security-token-file" | "home-build"; status: Status };
type FileMetadata = { isFile(): boolean; mode: number };
type Options = {
  readMetadata?: (path: string) => Promise<FileMetadata>;
  platform?: NodeJS.Platform;
  indexPath?: string;
};

async function fileStatus(path: string, readMetadata: NonNullable<Options["readMetadata"]>, tokenPlatform?: NodeJS.Platform): Promise<Status> {
  try {
    const file = await readMetadata(path);
    if (!file.isFile()) return "not-file";
    if (tokenPlatform === "win32") return "acl-not-checked";
    if (tokenPlatform && (file.mode & 0o077) !== 0) return "permissions-open";
    return "ok";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return code === "ENOENT" || code === "ENOTDIR" ? "missing" : "unavailable";
  }
}

/** Offline first-run checks; no token reads, probing, account changes, or services. */
export async function inspectHomeAuthPreflight(env: NodeJS.ProcessEnv, options: Options = {}) {
  const checks: Check[] = [];
  const report = () => ({
    scope: "standalone-home-offline",
    localChecksPassed: checks.every(({ status }) => status === "ok"),
    serviceReadiness: "not-checked",
    checks,
  } as const);
  let required: boolean;
  try {
    readServerConfig(env);
    readAllowedHosts(env);
    required = readAuthMode(env) === "required";
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    checks.push({ check: "home-config", status: "invalid" });
    return report();
  }
  checks.push({ check: "home-config", status: "ok" });
  checks.push({ check: "home-auth", status: required ? "ok" : "disabled" });
  if (!required) return report();

  const endpoint = env[SECURITY_URL_ENV];
  const endpointValid = Boolean(parseLoopbackUrl(endpoint));
  checks.push({ check: "security-agent-url", status: endpointValid ? "ok" : endpoint ? "invalid" : "missing" });

  const readMetadata = options.readMetadata ?? stat;
  if (endpointValid) {
    checks.push({
      check: "security-token-file",
      status: await fileStatus(homeSecurityTokenPath(env), readMetadata, options.platform ?? process.platform),
    });
  }
  const index = options.indexPath ?? fileURLToPath(new URL("../dist/index.html", import.meta.url));
  checks.push({ check: "home-build", status: await fileStatus(index, readMetadata) });
  return report();
}

const usage = "Usage: npm run --silent preflight:auth -- [--json]";
const explanation = "Operational readiness not checked: no services, sign-in, or token contents were checked.";

export async function runHomeAuthPreflight(
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  output: (line: string) => void = console.log,
  options: Options = {},
): Promise<0 | 1 | 2> {
  if (args.length === 1 && args[0] === "--help") {
    output(usage);
    return 0;
  }
  if (args.length > 1 || (args.length === 1 && args[0] !== "--json")) {
    output(usage);
    return 2;
  }
  const report = await inspectHomeAuthPreflight(env, options);
  if (args[0] === "--json") output(JSON.stringify(report));
  else {
    for (const item of report.checks) output(item.check + ": " + item.status);
    output(explanation);
  }
  return report.localChecksPassed ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runHomeAuthPreflight(process.argv.slice(2));
  } catch {
    console.error("HOME offline preflight could not complete.");
    process.exitCode = 1;
  }
}
