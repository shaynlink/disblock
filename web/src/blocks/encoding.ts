/**
 * Text written in the digits of a base, and numbers moved from one base to another, as the bots
 * do it (`crates/program/src/run/encoding.rs`): both are tested with `text_conversions.json`.
 */
import type { TextBase } from "../types.ts";
import { SimulationError } from "./simulationError.ts";
import { say } from "./wording.ts";

/** What one block encodes. */
const MAX_ENCODED_LEN = 4096;
const MAX_NUMBER = 2n ** 128n - 1n;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const BASE32 = `${LETTERS}234567`;
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE64 = `${LETTERS}${LETTERS.toLowerCase()}0123456789+/`;

export function encodeText(base: TextBase, value: string): string {
  const text = Array.from(value).slice(0, MAX_ENCODED_LEN).join("");
  const bytes = [...new TextEncoder().encode(text)];
  const digits = (radix: number, width: number) =>
    bytes.map((byte) => byte.toString(radix).padStart(width, "0").toUpperCase());
  switch (base) {
    case "base2":
      return digits(2, 8).join(" ");
    case "base8":
      return digits(8, 3).join(" ");
    case "base10":
      return digits(10, 1).join(" ");
    case "base16":
      return digits(16, 2).join("");
    case "base32":
      return encodeBits(bytes, BASE32, 5, 8);
    case "base58":
      return encodeBase58(bytes);
    case "base64":
      return encodeBits(bytes, BASE64, 6, 4);
    case "base64_url":
      return encodeBits(bytes, BASE64, 6, 1).replaceAll("+", "-").replaceAll("/", "_");
  }
}

export function decodeText(base: TextBase, value: string): string {
  const bytes = decodedBytes(base, value);
  try {
    if (bytes) {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        Uint8Array.from(bytes),
      );
    }
  } catch {
    // The bytes are no text: the same error as for a wrong digit.
  }
  throw new SimulationError(
    say(
      "This text is not valid in the chosen base.",
      "Ce texte n'est pas valide dans la base choisie.",
    ),
  );
}

function decodedBytes(base: TextBase, value: string): number[] | null {
  switch (base) {
    case "base2":
      return decodeBytes(value, 2, 8);
    case "base8":
      return decodeBytes(value, 8, 3);
    case "base10":
      return decodeBytes(value, 10, null);
    case "base16":
      return decodeBytes(value, 16, 2);
    case "base32":
      return decodeBits(value.toUpperCase(), BASE32, 5);
    case "base58":
      return decodeBase58(value);
    // Both alphabets are read: what was written with one is often given to the other.
    case "base64":
    case "base64_url":
      return decodeBits(value.replaceAll("-", "+").replaceAll("_", "/"), BASE64, 6);
  }
}

/** The value of a text's digits, or null when one of them is not of the base. */
function digitsOf(text: string, radix: number): number[] | null {
  const digits = Array.from(text, (digit) =>
    /^[\da-zA-Z]$/.test(digit) ? Number.parseInt(digit, 36) : radix,
  );
  return digits.every((digit) => digit < radix) ? digits : null;
}

/** Reads bytes separated by spaces, or stuck together when each one has `width` digits. */
function decodeBytes(value: string, radix: number, width: number | null): number[] | null {
  const bytes: number[] = [];
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const digits = digitsOf(word, radix);
    const size = width !== null && word.length > width ? width : word.length;
    if (!digits || word.length % size !== 0) return null;
    for (let start = 0; start < digits.length; start += size) {
      const byte = digits
        .slice(start, start + size)
        .reduce((total, digit) => total * radix + digit, 0);
      if (byte > 255) return null;
      bytes.push(byte);
    }
  }
  return bytes;
}

/** Writes `bits` bits per character, completed with `=` up to a multiple of `group`. */
function encodeBits(
  bytes: readonly number[],
  alphabet: string,
  bits: number,
  group: number,
): string {
  let out = "";
  let buffer = 0;
  let held = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    held += 8;
    while (held >= bits) {
      held -= bits;
      out += alphabet[buffer >> held];
      buffer &= (1 << held) - 1;
    }
  }
  if (held > 0) out += alphabet[buffer << (bits - held)];
  return out.padEnd(Math.ceil(out.length / group) * group, "=");
}

function decodeBits(value: string, alphabet: string, bits: number): number[] | null {
  const bytes: number[] = [];
  let buffer = 0;
  let held = 0;
  for (const letter of value.trimEnd().replace(/=+$/, "").replace(/\s/g, "")) {
    const digit = alphabet.indexOf(letter);
    if (digit < 0) return null;
    buffer = (buffer << bits) | digit;
    held += bits;
    if (held >= 8) {
      held -= 8;
      bytes.push(buffer >> held);
    }
    buffer &= (1 << held) - 1;
  }
  // What is left only completed the last byte.
  return held < bits && buffer === 0 ? bytes : null;
}

function encodeBase58(bytes: readonly number[]): string {
  const firstDigit = bytes.findIndex((byte) => byte !== 0);
  const zeros = firstDigit < 0 ? bytes.length : firstDigit;
  let out = "";
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
  for (let number = BigInt(`0x0${hex}`); number > 0n; number /= 58n) {
    out = BASE58[Number(number % 58n)] + out;
  }
  return BASE58[0].repeat(zeros) + out;
}

function decodeBase58(value: string): number[] | null {
  const letters = Array.from(value.replace(/\s/g, ""));
  const digits = letters.map((letter) => BASE58.indexOf(letter));
  if (digits.includes(-1)) return null;
  const firstDigit = digits.findIndex((digit) => digit !== 0);
  const zeros = firstDigit < 0 ? digits.length : firstDigit;
  const number = digits.reduce((total, digit) => total * 58n + BigInt(digit), 0n);
  const hex = number === 0n ? "" : number.toString(16);
  const pairs = hex.padStart(hex.length + (hex.length % 2), "0").match(/../g) ?? [];
  return [...Array<number>(zeros).fill(0), ...pairs.map((pair) => Number.parseInt(pair, 16))];
}

/** Writes a whole number in another base, from 2 to 36. */
export function convertBase(value: string, from: number, to: number): string {
  if (![from, to].every((base) => Number.isInteger(base) && base >= 2 && base <= 36)) {
    throw new SimulationError(
      say(
        "The base of a number must be between 2 and 36.",
        "La base d'un nombre doit être entre 2 et 36.",
      ),
    );
  }
  const text = value.trim();
  const unsigned = text.replace(/^-/, "");
  const prefix = { 2: /^0b/i, 8: /^0o/i, 16: /^0x/i }[from];
  const digits = digitsOf(prefix ? unsigned.replace(prefix, "") : unsigned, from);
  if (!digits?.length) {
    throw new SimulationError(
      say("`{value}` is not a number.", "`{value}` n'est pas un nombre.", {
        value: Array.from(value).slice(0, 100).join(""),
      }),
    );
  }
  let number = 0n;
  for (const digit of digits) {
    number = number * BigInt(from) + BigInt(digit);
    if (number > MAX_NUMBER) {
      throw new SimulationError(say("A number got too big.", "Un nombre est devenu trop grand."));
    }
  }
  return `${text.startsWith("-") && number > 0n ? "-" : ""}${number.toString(to).toUpperCase()}`;
}
