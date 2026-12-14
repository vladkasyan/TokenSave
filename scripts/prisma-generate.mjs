import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const prismaEntry = path.join(
  process.cwd(),
  "node_modules",
  "prisma",
  "build",
  "index.js"
);
const generatedClientIndex = path.join(
  process.cwd(),
  "node_modules",
  ".prisma",
  "client",
  "index.js"
);

const result = spawnSync(process.execPath, [prismaEntry, "generate"], {
  encoding: "utf8",
  env: process.env,
});

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

if (result.status === 0) {
  process.exit(0);
}

const combinedErr = `${result.stderr || ""}\n${result.stdout || ""}`;
if (
  process.platform === "win32" &&
  combinedErr.includes("EPERM") &&
  combinedErr.includes("query_engine-windows.dll.node") &&
  existsSync(generatedClientIndex)
) {
  console.warn(
    "[prisma-generate] Windows EPERM lock on existing query_engine-windows.dll.node; reusing already-generated Prisma client."
  );
  process.exit(0);
}

process.exit(result.status ?? 1);
