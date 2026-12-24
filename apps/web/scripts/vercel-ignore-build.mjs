import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const currentCommit = process.env["VERCEL_GIT_COMMIT_SHA"] ?? "HEAD";
let previousCommit = process.env["VERCEL_GIT_PREVIOUS_SHA"];
let repositoryRoot;

function finish(exitCode) {
  if (process.env["VERCEL"] === "1" && repositoryRoot) {
    rmSync(resolve(repositoryRoot, ".git"), { recursive: true, force: true });
  }

  process.exit(exitCode);
}

let changedPaths;

try {
  repositoryRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trim();

  if (!previousCommit) {
    const commitRef = process.env["VERCEL_GIT_COMMIT_REF"];

    if (commitRef) {
      try {
        execFileSync(
          "git",
          [
            "fetch",
            "--no-tags",
            "--deepen=100",
            "origin",
            `+refs/heads/${commitRef}:refs/remotes/origin/${commitRef}`,
          ],
          { cwd: repositoryRoot, stdio: "ignore" },
        );
      } catch {
        // The deployment checkout may not permit fetching the PR branch.
      }
    }

    try {
      const fetchArgs = [
        "fetch",
        "--no-tags",
        "--depth=100",
        "origin",
        "+refs/heads/main:refs/remotes/origin/main",
      ];
      execFileSync("git", fetchArgs, { cwd: repositoryRoot, stdio: "ignore" });
    } catch {
      // Existing refs may still provide a usable merge base.
    }

    for (const baseRef of ["origin/main", "main", "origin/HEAD"]) {
      try {
        previousCommit = execFileSync(
          "git",
          ["merge-base", currentCommit, baseRef],
          { cwd: repositoryRoot, encoding: "utf8" },
        ).trim();
        break;
      } catch {
        // The next candidate may be available in Vercel's shallow clone.
      }
    }
  }

  if (!previousCommit) {
    process.stdout.write(
      "No comparison SHA is available; continuing with the build.\n",
    );
    finish(1);
  }

  changedPaths = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", previousCommit, currentCommit],
    { cwd: repositoryRoot, encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
} catch (error) {
  process.stderr.write(
    "Could not inspect the Vercel commit diff; continuing with the build.\n",
  );
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  finish(1);
}

const webRelevantPaths = [
  "apps/web/",
  "packages/api-client/",
  "packages/config/",
  "packages/design-tokens/",
  "packages/hooks/",
  "packages/types/",
  "packages/ui/",
  "scripts/generate-design-tokens.mjs",
  "apps/web/scripts/vercel-ignore-build.mjs",
  ".vercelignore",
  "vercel.json",
  "apps/web/vercel.json",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "turbo.json",
];

const shouldBuildWeb =
  changedPaths.length === 0 ||
  changedPaths.some((path) =>
    webRelevantPaths.some((prefix) =>
      prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix,
    ),
  );

if (!shouldBuildWeb) {
  process.stdout.write(
    `Skipping Vercel build; changed paths do not affect the web project (${changedPaths.length} file(s)).\n`,
  );
  finish(0);
}

process.stdout.write(
  changedPaths.length === 0
    ? "No changed paths were identified; continuing with the Vercel build.\n"
    : "Continuing with the Vercel build because web-related files changed.\n",
);
finish(1);
