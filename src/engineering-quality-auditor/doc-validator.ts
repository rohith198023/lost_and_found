import fs from "node:fs";
import path from "node:path";

export interface DocValidationResult {
  filesChecked: number;
  brokenLinks: string[];
  unclosedMermaid: string[];
  leakedSecrets: string[];
  ok: boolean;
}

function collectMarkdownFiles(rootDir: string): string[] {
  const results: string[] = [];
  const rootReadme = path.join(rootDir, "README.md");
  if (fs.existsSync(rootReadme)) results.push(rootReadme);

  const docsDir = path.join(rootDir, "docs");
  if (!fs.existsSync(docsDir)) return results;

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".md")) results.push(full);
    }
  };
  walk(docsDir);
  return results;
}

export function validateDocumentation(rootDir: string): DocValidationResult {
  const files = collectMarkdownFiles(rootDir);
  const brokenLinks: string[] = [];
  const unclosedMermaid: string[] = [];
  const leakedSecrets: string[] = [];

  const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
  const secretRegex = /(AIza[0-9A-Za-z_-]{35}|sk-[0-9A-Za-z]{20,}|re_[0-9A-Za-z_]{20,}|postgresql:\/\/[^:]+:[^@\s"']+@(?!localhost))/;

  for (const file of files) {
    const rel = path.relative(rootDir, file).replace(/\\/g, "/");
    const content = fs.readFileSync(file, "utf8");

    // Check Mermaid fences
    const mermaidOpens = (content.match(/```mermaid/g) ?? []).length;
    const totalFences = (content.match(/```/g) ?? []).length;
    if (mermaidOpens > 0 && totalFences % 2 !== 0) {
      unclosedMermaid.push(rel);
    }

    // Check secret patterns
    if (secretRegex.test(content)) {
      leakedSecrets.push(rel);
    }

    // Check relative markdown links
    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(content)) !== null) {
      const target = match[1].trim();
      if (
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("mailto:") ||
        target.startsWith("#") ||
        target.startsWith("file://")
      ) {
        continue;
      }
      const cleanPath = target.split("#")[0].split("?")[0];
      if (!cleanPath) continue;
      const resolved = path.resolve(path.dirname(file), cleanPath);
      if (!fs.existsSync(resolved)) {
        brokenLinks.push(`${rel} -> ${target}`);
      }
    }
  }

  return {
    filesChecked: files.length,
    brokenLinks,
    unclosedMermaid,
    leakedSecrets,
    ok:
      brokenLinks.length === 0 &&
      unclosedMermaid.length === 0 &&
      leakedSecrets.length === 0,
  };
}
