import { execFileSync } from "node:child_process";

const previousCommit = process.env["VERCEL_GIT_PREVIOUS_SHA"];
const currentCommit = process.env["VERCEL_GIT_COMMIT_SHA"] ?? "HEAD";

if (!previousCommit) {
  console.info("No previous Vercel deployment SHA; continuing with the build.");
  process.exit(1);
}

let changedPaths;

try {
  const repositoryRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trim();

  changedPaths = execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", previousCommit, currentCommit],
    { cwd: repositoryRoot, encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
} catch (error) {
  console.warn("Could not inspect the Vercel commit diff; continuing with the build.");
  console.warn(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const mobileOnlyPaths = [
  "apps/mobile/",
  "apps/mobile-react-native.zip",
  "tests/unit/apps/mobile/",
  ".github/workflows/flutter-mobile-tests.yml",
  "apps/web/vercel.json",
  "apps/web/scripts/vercel-ignore-build.mjs",
];

const onlyMobileFilesChanged = changedPaths.every((path) =>
  mobileOnlyPaths.some((prefix) =>
    prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix,
  ),
);

if (onlyMobileFilesChanged) {
  console.info(
    `Skipping Vercel build; changes are limited to mobile files (${changedPaths.length} file(s)).`,
  );
  process.exit(0);
}

console.info("Continuing with the Vercel build because non-mobile files changed.");
process.exit(1);
