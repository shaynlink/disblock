import { type Say, sayIn } from "./say.ts";
import { useI18n } from "./useI18n.ts";

/** The text picker of the interface's current language. */
export function useSay(): Say {
  return sayIn(useI18n().locale);
}
