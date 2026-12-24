import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(
  new URL(
    "../../../../apps/web/scripts/vercel-ignore-build.mjs",
    import.meta.url,
  ),
);

function runIgnoreBuild(changedPaths: string[]) {
  const repository = mkdtempSync(path.join(tmpdir(), "vercel-ignore-build-"));

  try {
    const git = (args: string[]) =>
      execFileSync("git", args, { cwd: repository, stdio: "ignore" });

    git(["init", "--quiet", "--initial-branch=main"]);
    git(["config", "user.name", "Vercel ignore build test"]);
    git(["config", "user.email", "vercel-ignore-build@example.test"]);
    writeFileSync(path.join(repository, "README.md"), "test repository\n");
    git(["add", "README.md"]);
    git(["commit", "--quiet", "-m", "initial commit"]);

    const previousCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repository,
      encoding: "utf8",
    }).trim();

    changedPaths.forEach((changedPath, index) => {
      const filePath = path.join(repository, changedPath);
      mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileSync(filePath, `change ${index}\n`);
    });

    if (changedPaths.length > 0) {
      git(["add", "--all"]);
      git(["commit", "--quiet", "-m", "deployment changes"]);
    }

    const currentCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repository,
      encoding: "utf8",
    }).trim();
    const result = spawnSync(process.execPath, [script], {
      cwd: repository,
      env: {
        ...process.env,
        VERCEL: "0",
        VERCEL_GIT_COMMIT_SHA: currentCommit,
        VERCEL_GIT_PREVIOUS_SHA: previousCommit,
      },
      encoding: "utf8",
    });

    return result;
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
}

describe("Vercel ignore build command", () => {
  it("skips a deployment when every changed file is mobile-only", () => {
    const result = runIgnoreBuild([
      "apps/mobile/lib/main.dart",
      "tests/unit/apps/mobile/widget_test.dart",
    ]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Skipping Vercel build");
  });

  it.each([
    ["server code", ["apps/server/src/main.ts"]],
    [
      "mixed server and mobile code",
      ["apps/server/src/main.ts", "apps/mobile/lib/main.dart"],
    ],
    ["Vercel project configuration", ["apps/web/vercel.json"]],
    ["Vercel ignore configuration", [".vercelignore"]],
    ["the ignore command", ["apps/web/scripts/vercel-ignore-build.mjs"]],
    ["web code", ["apps/web/app/page.tsx"]],
  ])("builds for changes to %s", (_description, changedPaths) => {
    const result = runIgnoreBuild(changedPaths);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("Continuing with the Vercel build");
  });

  it("builds when no preceding change can be identified", () => {
    const result = runIgnoreBuild([]);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("Continuing with the Vercel build");
  });
});
