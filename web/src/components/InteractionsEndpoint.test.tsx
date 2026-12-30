import type { Locale } from "../i18n/locales.ts";
// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { APP_COPY } from "../lib/i18nCopy.ts";

import { I18nContext } from "../lib/useI18n.ts";
import { InteractionsEndpoint } from "./InteractionsEndpoint.tsx";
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

describe("InteractionsEndpoint", () => {
  it("uses the environment identifier for an isolated test application", () => {
    const html = render(
      <InteractionsEndpoint
        bot={{
          id: "b5d49b7b-2cb0-4b8c-8ea1-f3c727f4e0c9",
          application_id: "1581280969300774937",
        }}
      />,
    );

    expect(html).toContain("/interactions/b5d49b7b-2cb0-4b8c-8ea1-f3c727f4e0c9");
    expect(html).toContain(
      "https://discord.com/developers/applications/1581280969300774937/information",
    );
  });
});
