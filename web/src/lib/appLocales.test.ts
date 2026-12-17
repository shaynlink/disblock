import { describe, expect, it } from "vite-plus/test";
import { DISCORD_LOCALES } from "../discord/discordLimits.ts";
import {
  APP_LOCALES,
  APP_LOCALE_META,
  copySourceLocale,
  preferredAppLocale,
} from "./appLocales.ts";
import { APP_COPY } from "./i18nCopy.ts";

describe("dashboard locales", () => {
  it("offers every locale Discord accepts for command localization", () => {
    expect(DISCORD_LOCALES.every((locale) => APP_LOCALES.includes(locale as never))).toBe(true);
  });

  it("has a native chooser label and copy for every selectable locale", () => {
    for (const locale of APP_LOCALES) {
      expect(APP_LOCALE_META[locale].label).not.toHaveLength(0);
      expect(APP_COPY[locale]).toBe(APP_COPY[copySourceLocale(locale)]);
    }
  });

  it("normalizes browser locale variants without losing Chinese script choice", () => {
    expect(preferredAppLocale(["de-DE"])).toBe("de");
    expect(preferredAppLocale(["zh-Hant-HK"])).toBe("zh-TW");
    expect(preferredAppLocale(["pt-PT"])).toBe("pt-BR");
    expect(preferredAppLocale(["unknown"])).toBe("en");
  });
});
