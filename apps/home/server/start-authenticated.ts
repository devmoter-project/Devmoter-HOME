import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

type Startup = {
  preflight: () => Promise<number>;
  startHome: () => Promise<unknown>;
  write: (text: string) => void;
};

const local: Startup = {
  preflight: async () => (await import("./auth-preflight.ts")).runHomeAuthPreflight([]),
  startHome: () => import("./main.ts"),
  write: console.log,
};

/** Foreground HOME only. Do not start or provision dependencies, or fall back to unauthenticated mode. */
export async function startAuthenticatedHome(args: readonly string[], io: Startup = local): Promise<0 | 1 | 2> {
  if (args.length) {
    io.write("Usage: npm run start:auth [-- --help]");
    return args.length === 1 && args[0] === "--help" ? 0 : 2;
  }
  if (await io.preflight() !== 0) return 1;
  await io.startHome();
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await startAuthenticatedHome(process.argv.slice(2));
  } catch {
    console.error("Authenticated HOME startup failed.");
    process.exitCode = 1;
  }
}
