/**
 * Writes every word the editor's search indexes, English and French, one per line from the
 * most to the least frequent, for `distill.py`: each of them gets a vector.
 *
 *   vpx scripts/embeddings/exportCorpus.ts
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BLOCK_DESCRIPTIONS_FR } from "../../src/data/blockReference.fr.ts";
import { DOCS_EN } from "../../src/data/docsArticles.en.ts";
import { DOCS_FR } from "../../src/data/docsArticles.fr.ts";
import { searchDocuments } from "../../src/search/searchDocuments.ts";
import { vectorWords } from "../../src/data/searchText.ts";

const counts = new Map<string, number>();
for (const document of [
  ...searchDocuments("en", DOCS_EN, null),
  ...searchDocuments("fr", DOCS_FR, BLOCK_DESCRIPTIONS_FR),
]) {
  for (const word of vectorWords(`${document.title}\n${document.text}`)) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
}

const words = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const output = fileURLToPath(new URL("./corpus-words.txt", import.meta.url));
writeFileSync(output, `${words.map(([word]) => word).join("\n")}\n`);
console.log(`${words.length} words written to ${output}`);
