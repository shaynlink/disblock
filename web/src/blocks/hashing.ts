/**
 * Hashes and signatures of texts, as the bots make them (`crates/program/src/run/hashing.rs`): both
 * are tested with `text_conversions.json`.
 */
import { hmac } from "@noble/hashes/hmac.js";
import { md5, sha1 } from "@noble/hashes/legacy.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { HashAlgorithm, HmacAlgorithm, SignatureEncoding } from "../types.ts";
import { SimulationError } from "./simulationError.ts";
import { say } from "./wording.ts";

function crc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (~crc >>> 0).toString(16).padStart(8, "0");
}

export function hashText(algorithm: HashAlgorithm, value: string): string {
  const bytes = utf8ToBytes(value);
  switch (algorithm) {
    case "md5":
      return bytesToHex(md5(bytes));
    case "sha1":
      return bytesToHex(sha1(bytes));
    case "sha256":
      return bytesToHex(sha256(bytes));
    case "sha512":
      return bytesToHex(sha512(bytes));
    case "crc32":
      return crc32(bytes);
  }
}

export function signText(
  algorithm: HmacAlgorithm,
  encoding: SignatureEncoding,
  value: string,
  key: string,
): string {
  if (!key) {
    throw new SimulationError(say("A signature needs a key.", "Une signature demande une clé."));
  }
  if (key.includes("{secret:")) {
    throw new SimulationError(
      say(
        "The key of a signature cannot be a secret of the bot.",
        "La clé d'une signature ne peut pas être un secret du bot.",
      ),
    );
  }
  const hash = algorithm === "sha256" ? sha256 : sha512;
  const signature = hmac(hash, utf8ToBytes(key), utf8ToBytes(value));
  return encoding === "hex" ? bytesToHex(signature) : btoa(String.fromCharCode(...signature));
}
