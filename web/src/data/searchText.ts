/** Text matching shared by the help center's searches over articles and blocks. */

/** Lower case without accents, so "Modération" and "moderation" match. */
export function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * A query's words, each cut to the stem a text must contain: long words lose their last two
 * letters and five-letter words their last one, so inflected forms meet ("expulser" finds
 * "Expulse", "messages" finds "message", "kicks" finds "kick").
 */
export function searchTerms(query: string): string[] {
  return normalizeSearchText(query)
    .split(/\s+/)
    .filter((term) => term.length > 0)
    .map((term) => {
      if (term.length >= 6) {
        return term.slice(0, -2);
      }
      return term.length === 5 ? term.slice(0, -1) : term;
    });
}

/** A text's words as the word vectors know them: lower case, letters and digits only. */
export function vectorWords(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
