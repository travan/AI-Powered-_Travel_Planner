import { execFileSync } from "node:child_process";
import process from "node:process";

const currentCommit = process.env["VERCEL_GIT_COMMIT_SHA"] ?? "HEAD";
let previousCommit = process.env["VERCEL_GIT_PREVIOUS_SHA"];

let changedPaths;

try {
  const repositoryRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trim();

  if (!previousCommit && process.env["VERCEL_GIT_PULL_REQUEST_ID"]) {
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
    process.exit(1);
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
  process.exit(1);
}

const mobileOnlyPaths = [
  "apps/mobile/",
  "apps/mobile-react-native.zip",
  "tests/unit/apps/mobile/",
  ".github/workflows/flutter-mobile-tests.yml",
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
  process.exit(0);
}

process.stdout.write(
  "Continuing with the Vercel build because non-mobile files changed.\n",
);
process.exit(1);
