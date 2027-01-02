/**
 * Names made from texts, as the bots make them (`crates/program/src/run/naming.rs`): both are
 * tested with `text_conversions.json`.
 */

/** Letters that Unicode does not split into a plain letter and an accent. */
const PLAIN_LETTERS: ReadonlyMap<string, string> = new Map([
  ["ß", "ss"],
  ["ẞ", "SS"],
  ["æ", "ae"],
  ["Æ", "AE"],
  ["œ", "oe"],
  ["Œ", "OE"],
  ["ø", "o"],
  ["Ø", "O"],
  ["đ", "d"],
  ["Đ", "D"],
  ["ð", "d"],
  ["Ð", "D"],
  ["þ", "th"],
  ["Þ", "TH"],
  ["ł", "l"],
  ["Ł", "L"],
  ["ħ", "h"],
  ["Ħ", "H"],
  ["ŧ", "t"],
  ["Ŧ", "T"],
  ["ı", "i"],
  // Russian readers write one for the other.
  ["ё", "е"],
  ["Ё", "Е"],
]);

/**
 * Removes the accents of Latin and Greek letters. Marks that make another letter in their script,
 * as in `й` or `が`, stay.
 */
export function removeAccents(value: string): string {
  const plain = value
    .normalize("NFD")
    .replace(/([^\u0300-\u036f]?)([\u0300-\u036f]+)/gu, (all, letter: string) =>
      /[\u0400-\u052f]/.test(letter) ? all : letter,
    )
    .normalize("NFC");
  return Array.from(plain, (letter) => PLAIN_LETTERS.get(letter) ?? letter).join("");
}

const IN_WORD = /[\p{Alphabetic}\p{N}\p{M}]/u;

/** A text as the end of a web address: `Été 2027 !` becomes `ete-2027`. */
export function slug(value: string): string {
  return removeAccents(value)
    .toLowerCase()
    .split(/[^\p{Alphabetic}\p{N}\p{M}]+/u)
    .filter(Boolean)
    .join("-");
}

/** The words of a text or of a name, in lowercase and without accents. */
function words(value: string): string[] {
  const plain = Array.from(removeAccents(value));
  const found: string[] = [];
  let word = "";
  plain.forEach((letter, index) => {
    const before = plain[index - 1];
    const after = plain[index + 1];
    const starts =
      /\p{Uppercase}/u.test(letter) &&
      before !== undefined &&
      (!/\p{Uppercase}/u.test(before) || (after !== undefined && /\p{Lowercase}/u.test(after)));
    const inWord = IN_WORD.test(letter);
    if ((starts || !inWord) && word) {
      found.push(word.toLowerCase());
      word = "";
    }
    if (inWord) word += letter;
  });
  return word ? [...found, word.toLowerCase()] : found;
}

export function camelCase(value: string): string {
  return words(value)
    .map((word, index) => {
      const [first = "", ...rest] = Array.from(word);
      return index === 0 ? word : first.toUpperCase() + rest.join("");
    })
    .join("");
}

export function snakeCase(value: string): string {
  return words(value).join("_");
}

export function kebabCase(value: string): string {
  return words(value).join("-");
}
