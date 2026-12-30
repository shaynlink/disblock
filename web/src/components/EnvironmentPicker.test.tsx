import type { Locale } from "../i18n/locales.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { APP_COPY } from "../lib/i18nCopy.ts";

import { I18nContext } from "../lib/useI18n.ts";
import { EnvironmentPicker, TestDataNotice } from "./EnvironmentPicker.tsx";
import { translated } from "../i18n/catalog.ts";

function render(element: React.ReactElement, locale: Locale = "en"): string {
  return renderToStaticMarkup(
    <I18nContext.Provider
      value={{ locale, setLocale: () => {}, copy: translated(APP_COPY, "app", locale) }}
    >
      {element}
    </I18nContext.Provider>,
  );
}

describe("EnvironmentPicker", () => {
  it("stays hidden for a bot with production only", () => {
    expect(
      render(<EnvironmentPicker slugs={["production"]} value="production" onChange={() => {}} />),
    ).toBe("");
  });

  it("offers every environment and marks the selected one", () => {
    const html = render(
      <EnvironmentPicker slugs={["production", "test"]} value="test" onChange={() => {}} />,
    );
    expect(html).toContain('aria-label="Environment"');
    expect(html).toMatch(/aria-pressed="false"[^>]*>Production</);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Test</);
  });
});

describe("TestDataNotice", () => {
  it("only speaks up outside production", () => {
    expect(render(<TestDataNotice environment="production" />)).toBe("");
    expect(render(<TestDataNotice environment="test" />)).toContain(
      "nothing here reaches production",
    );
    expect(render(<TestDataNotice environment="test" />, "fr")).toContain("atteint la production");
  });
});
