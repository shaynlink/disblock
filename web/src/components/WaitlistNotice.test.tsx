import type { Locale } from "../i18n/locales.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { APP_COPY } from "../lib/i18nCopy.ts";

import { UserContext } from "../lib/session.ts";
import { I18nContext } from "../lib/useI18n.ts";
import type { User } from "../types.ts";
import { WaitlistNotice } from "./WaitlistNotice.tsx";
import { translated } from "../i18n/catalog.ts";

const admitted: User = {
  id: "user",
  discord_id: "1",
  username: "user",
  avatar: null,
  admitted: true,
  waitlist_position: null,
  cloud: true,
};

function render(user: User | null, locale: Locale = "en"): string {
  return renderToStaticMarkup(
    <I18nContext.Provider
      value={{ locale, setLocale: () => {}, copy: translated(APP_COPY, "app", locale) }}
    >
      <UserContext.Provider value={user}>
        <WaitlistNotice />
      </UserContext.Provider>
    </I18nContext.Provider>,
  );
}

describe("WaitlistNotice", () => {
  it("tells a waiting account its place in line", () => {
    const waiting = { ...admitted, admitted: false, waitlist_position: 1204 };
    const html = render(waiting);
    expect(html).toContain("on the waiting list");
    expect(html).toContain("number 1,204 in line");
    expect(render(waiting, "fr")).toMatch(/en position 1\s204 dans la file/);
  });

  it("says nothing once the account is admitted", () => {
    expect(render(admitted)).toBe("");
    expect(render(null)).toBe("");
  });
});
