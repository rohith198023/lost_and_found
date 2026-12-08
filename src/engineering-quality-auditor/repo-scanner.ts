import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import type { RepoContext } from "./types";

function walkFiles(dir: string, rootDir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (
      entry.name === "node_modules" ||
      entry.name === ".next" ||
      entry.name === ".git" ||
      entry.name === "test-results" ||
      entry.name === "playwright-report"
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, acc);
    } else {
      acc.push(path.relative(rootDir, full).replace(/\\/g, "/"));
    }
  }
  return acc;
}

function safeExec(cmd: string, cwd: string): string {
  try {
    return execSync(cmd, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}

export function readRepoFile(rootDir: string, relPath: string): string {
  const full = path.join(rootDir, relPath);
  if (!fs.existsSync(full)) return "";
  return fs.readFileSync(full, "utf8");
}

export function parseEnvExampleVars(rootDir: string): string[] {
  const content = readRepoFile(rootDir, ".env.example");
  const vars: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      vars.push(trimmed.slice(0, eq).trim());
    }
  }
  return vars;
}

export function scanRepository(rootDir: string): RepoContext {
  const srcFiles = walkFiles(path.join(rootDir, "src"), rootDir);
  const testFiles = walkFiles(path.join(rootDir, "tests"), rootDir);
  const docFiles = walkFiles(path.join(rootDir, "docs"), rootDir);

  const apiRoutes = srcFiles.filter(
    (f) => f.startsWith("src/app/api/") && f.endsWith("/route.ts")
  );
  const pageRoutes = srcFiles.filter(
    (f) => f.startsWith("src/app/") && f.endsWith("/page.tsx")
  );

  const pkgRaw = readRepoFile(rootDir, "package.json");
  const pkg = JSON.parse(pkgRaw) as RepoContext["packageJson"];

  return {
    rootDir,
    srcFiles,
    testFiles,
    docFiles,
    apiRoutes,
    pageRoutes,
    packageJson: {
      name: pkg.name ?? "unknown",
      version: pkg.version ?? "0.0.0",
      scripts: pkg.scripts ?? {},
      dependencies: pkg.dependencies ?? {},
      devDependencies: pkg.devDependencies ?? {},
    },
    envExampleVars: parseEnvExampleVars(rootDir),
    gitSha: safeExec("git rev-parse --short HEAD", rootDir),
    gitBranch: safeExec("git rev-parse --abbrev-ref HEAD", rootDir),
    nodeVersion: process.version,
  };
}
