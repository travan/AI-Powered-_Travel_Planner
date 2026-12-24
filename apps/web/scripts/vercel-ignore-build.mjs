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

  if (!previousCommit && process.env["VERCEL_GIT_PULL_REQUEST_ID"]) {
    let fetchedMain = false;

    try {
      execFileSync("git", ["fetch", "--no-tags", "--depth=100", "origin", "main"], {
        cwd: repositoryRoot,
        stdio: "ignore",
      });
      fetchedMain = true;
    } catch {
      // Existing refs may still provide a usable merge base.
    }

    const baseRefs = ["origin/main", "main", "origin/HEAD"];
    if (fetchedMain) {
      baseRefs.unshift("FETCH_HEAD");
    }

    for (const baseRef of baseRefs) {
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

const mobileOnlyPaths = [
  "apps/mobile/",
  "apps/mobile-react-native.zip",
  "tests/unit/apps/mobile/",
  ".github/workflows/flutter-mobile-tests.yml",
  ".vercelignore",
  "vercel.json",
  "apps/web/vercel.json",
  "apps/web/scripts/vercel-ignore-build.mjs",
];

const onlyMobileFilesChanged = changedPaths.every((path) =>
  mobileOnlyPaths.some((prefix) =>
    prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix,
  ),
);

if (onlyMobileFilesChanged) {
  process.stdout.write(
    `Skipping Vercel build; changes are limited to mobile files (${changedPaths.length} file(s)).\n`,
  );
  finish(0);
}

process.stdout.write(
  "Continuing with the Vercel build because non-mobile files changed.\n",
);
finish(1);
