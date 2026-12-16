// Runs the suite tests (pay links, smart pricing) with Node's built-in test runner.
//
//   npm run test:suites      unit tests — no database, no network
//   npm run test:suites:db   integration tests against DATABASE_URL. Every test
//                            runs inside a transaction that is ALWAYS rolled
//                            back, so nothing is ever saved, and no realtime
//                            notification goes out (NOTIFY only fires on commit).
//
// The libs are compiled to .test-build/ first, so the tests exercise exactly
// the code the API routes run.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const mode = process.argv[2] === "db" ? "db" : "unit";
const root = resolve(import.meta.dirname, "..");

execFileSync(
  resolve(root, "node_modules/.bin/tsc"),
  [
    "lib/suitePayLinks.ts",
    "lib/suiteSmartPricing.ts",
    "lib/suiteRooms.ts",
    "lib/convenienceFee.ts",
    "lib/suiteAdvance.ts",
    "--outDir", ".test-build",
    "--module", "commonjs",
    "--target", "es2020",
    "--esModuleInterop",
    "--strict",
    "--skipLibCheck",
  ],
  { cwd: root, stdio: "inherit" },
);

const env = { ...process.env };
if (mode === "db" && !env.DATABASE_URL && existsSync(resolve(root, ".env"))) {
  for (const line of readFileSync(resolve(root, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^DATABASE_URL=(.*)$/);
    if (m) env.DATABASE_URL = m[1].trim().replace(/^["']|["']$/g, "");
  }
}

execFileSync(
  process.execPath,
  [
    "--test",
    ...readdirSync(resolve(root, "tests/suites"))
      .filter((f) => f.endsWith(`.${mode}.test.mjs`))
      .map((f) => `tests/suites/${f}`),
  ],
  { cwd: root, stdio: "inherit", env },
);
