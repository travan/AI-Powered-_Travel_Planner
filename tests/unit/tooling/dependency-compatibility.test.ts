import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const mobileRoot = path.join(root, "apps/mobile");

describe("Flutter mobile project", () => {
  it("has native Android and iOS projects without an Expo web target", () => {
    const pubspec = readFileSync(path.join(mobileRoot, "pubspec.yaml"), "utf8");
    expect(pubspec).toContain("name: travel_planner_flutter");
    expect(pubspec).toContain("flutter_secure_storage:");
    expect(pubspec).toContain("supabase_flutter:");
    const androidGradle = readFileSync(
      path.join(mobileRoot, "android/app/build.gradle.kts"),
      "utf8",
    );
    const iosPlist = readFileSync(
      path.join(mobileRoot, "ios/Runner/Info.plist"),
      "utf8",
    );
    expect(existsSync(path.join(mobileRoot, "web"))).toBe(false);
    expect(existsSync(path.join(mobileRoot, "package.json"))).toBe(false);
    expect(androidGradle).toContain("com.travelplanner.app");
    expect(iosPlist).toContain("CFBundleIdentifier");
  });
});
