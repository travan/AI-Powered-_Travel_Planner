import { regionNames } from "./region-names";

// Hermes on Android may lack Intl.DisplayNames. The shared country reference
// uses region names in English and Vietnamese during module initialization.
if (typeof Intl.DisplayNames !== "function") {
  class RegionDisplayNames {
    private readonly locale: string;
    private readonly fallback: "code" | "none";

    constructor(locales: string | string[], options: { type: string; fallback?: "code" | "none" }) {
      if (options.type !== "region") throw new RangeError("Only region display names are supported");
      const requested = (Array.isArray(locales) ? locales[0] : locales) || "en";
      this.locale = requested.toLowerCase().split("-")[0] === "vi" ? "vi" : "en";
      this.fallback = options.fallback ?? "code";
    }

    of(region: string) {
      if (!/^(?:[a-z]{2}|[0-9]{3})$/i.test(region)) throw new RangeError("Invalid region code");
      const code = region.toUpperCase();
      return regionNames[this.locale]?.[code] ?? (this.fallback === "code" ? code : undefined);
    }
  }

  Object.defineProperty(Intl, "DisplayNames", {
    value: RegionDisplayNames,
    writable: true,
    configurable: true,
  });
}
