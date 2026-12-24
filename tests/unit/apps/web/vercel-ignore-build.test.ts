import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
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

function runIgnoreBuild(
  changedPaths: string[],
  envOverrides: Record<string, string> = {},
) {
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
        ...envOverrides,
      },
      encoding: "utf8",
    });

    return {
      ...result,
      gitDirectoryExists: existsSync(path.join(repository, ".git")),
    };
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
}

describe("Vercel web build filter", () => {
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
    ["documentation", ["README.md"]],
  ])("skips changes to %s", (_description, changedPaths) => {
    const result = runIgnoreBuild(changedPaths);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Skipping Vercel build");
  });

  it.each([
    ["Vercel project configuration", ["apps/web/vercel.json"]],
    ["repository Vercel configuration", ["vercel.json"]],
    ["Vercel ignore configuration", [".vercelignore"]],
    ["the ignore command", ["apps/web/scripts/vercel-ignore-build.mjs"]],
    ["web code", ["apps/web/app/page.tsx"]],
    [
      "web and server code together",
      ["apps/web/app/page.tsx", "apps/server/src/main.ts"],
    ],
    [
      "web and mobile code together",
      ["apps/web/app/page.tsx", "apps/mobile/lib/main.dart"],
    ],
    ["a web API package", ["packages/api-client/src/index.ts"]],
    ["shared configuration", ["packages/config/eslint/base.mjs"]],
    ["design tokens", ["packages/design-tokens/src/index.ts"]],
    ["web hooks", ["packages/hooks/src/index.ts"]],
    ["shared web types", ["packages/types/src/index.ts"]],
    ["shared UI components", ["packages/ui/src/index.ts"]],
    ["the root package manifest", ["package.json"]],
    ["npm configuration", [".npmrc"]],
    ["the Node version file", [".nvmrc"]],
    ["the alternate Node version file", [".node-version"]],
    ["pnpm hooks", ["pnpmfile.cjs"]],
    ["pnpm patches", ["patches/next.patch"]],
    ["the pnpm lockfile", ["pnpm-lock.yaml"]],
    ["the workspace configuration", ["pnpm-workspace.yaml"]],
    ["the Turbo configuration", ["turbo.json"]],
    ["web design token generation", ["scripts/generate-design-tokens.mjs"]],
  ])("builds for changes to %s", (_description, changedPaths) => {
    const result = runIgnoreBuild(changedPaths);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("Continuing with the Vercel build");
  });

  it("builds when the commit diff is empty", () => {
    const result = runIgnoreBuild([]);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("No changed paths were identified");
  });

  it("builds when the previous commit SHA is unavailable", () => {
    const result = runIgnoreBuild([], {
      VERCEL_GIT_PREVIOUS_SHA: "",
      VERCEL_GIT_COMMIT_REF: "",
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("No changed paths were identified");
  });

  it("builds when the deployment commit cannot be inspected", () => {
    const result = runIgnoreBuild(["apps/mobile/lib/main.dart"], {
      VERCEL_GIT_COMMIT_SHA: "missing-commit",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Could not inspect the Vercel commit diff");
  });

  it("does not delete Git metadata when invoked by Vercel", () => {
    const result = runIgnoreBuild(["apps/mobile/lib/main.dart"], {
      VERCEL: "1",
    });

    expect(result.status).toBe(0);
    expect(result.gitDirectoryExists).toBe(true);
  });
});
