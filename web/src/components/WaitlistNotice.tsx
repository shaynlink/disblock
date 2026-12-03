import { useUser } from "../lib/session.ts";
import { formatCount } from "../lib/plan.ts";
import { useI18n } from "../lib/useI18n.ts";
import { Notice } from "./ui.tsx";

/** Tells an account on the waiting list why its bots do not run yet. */
export function WaitlistNotice({ className }: { className?: string }) {
  const { locale, copy } = useI18n();
  const user = useUser();
  if (!user || user.admitted || user.waitlist_position === null) {
    return null;
  }
  return (
    <Notice title={copy.waitlist.title} className={className}>
      {copy.waitlist.body(formatCount(user.waitlist_position, locale))}
    </Notice>
  );
}
