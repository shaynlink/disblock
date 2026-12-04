# /// script
# requires-python = ">=3.11"
# dependencies = ["model2vec[distill]==0.11.0"]
# ///
"""Distills the editor's static word vectors (src/search/wordVectors.bin).

Each word of a French and English vocabulary goes once through a multilingual sentence
model (BAAI/bge-m3, MIT) with Model2Vec; PCA brings the vectors to 128 dimensions and SIF
weighting shrinks frequent words. The vocabulary is the model tokenizer's whole words in
Latin letters, most frequent first, then every word the editor's search indexes
(corpus-words.txt, written by exportCorpus.ts) that is not among them.

    pnpm exec vpx scripts/embeddings/exportCorpus.ts
    uv run scripts/embeddings/distill.py

The model's weights (about 2.3 GB) stay in the Hugging Face cache; only the vectors file
is committed.
"""

import re
import struct
import sys
from pathlib import Path

import numpy as np
from model2vec.distill import distill
from transformers import AutoTokenizer

MODEL = "BAAI/bge-m3"
GENERAL_WORDS = 40_000
DIMS = 128
FORMAT_VERSION = 1
GENERAL_WORD = re.compile(r"^[a-zàâäçéèêëîïôöùûüÿœæ]{2,24}$")

HERE = Path(__file__).resolve().parent
CORPUS = HERE / "corpus-words.txt"
OUTPUT = HERE.parent.parent / "src" / "search" / "wordVectors.bin"


def vocabulary() -> list[str]:
    """General words in the tokenizer's frequency order, then the corpus's other words."""
    tokenizer = AutoTokenizer.from_pretrained(MODEL)
    general: list[str] = []
    seen: set[str] = set()
    for token, _ in sorted(tokenizer.get_vocab().items(), key=lambda item: item[1]):
        if not token.startswith("▁"):
            continue
        word = token[1:].lower()
        if GENERAL_WORD.match(word) and word not in seen:
            seen.add(word)
            general.append(word)
            if len(general) == GENERAL_WORDS:
                break
    corpus = [word for word in CORPUS.read_text(encoding="utf-8").split("\n") if word]
    return general + [word for word in corpus if word not in seen]


def write_vectors(words: list[str], vectors: np.ndarray) -> None:
    """Writes the words and their int8 vectors, one float32 scale per word."""
    scales = np.abs(vectors).max(axis=1) / 127.0
    scales[scales == 0] = 1.0
    quantized = np.clip(np.rint(vectors / scales[:, None]), -127, 127).astype(np.int8)
    encoded = "\n".join(words).encode("utf-8")
    padding = b"\0" * (-len(encoded) % 4)
    header = b"DBWV" + struct.pack("<HHII", FORMAT_VERSION, DIMS, len(words), len(encoded))
    OUTPUT.write_bytes(
        header
        + encoded
        + padding
        + scales.astype("<f4").tobytes()
        + quantized.tobytes()
    )


def main() -> None:
    words = vocabulary()
    print(f"Distilling {len(words)} words from {MODEL}…", file=sys.stderr)
    model = distill(MODEL, vocabulary=words, pca_dims=DIMS)
    vocab = model.tokenizer.get_vocab()
    embedding = np.asarray(model.embedding, dtype=np.float32)
    # A word the tokenizer already had keeps its own token, spelt with the word-start mark.
    rows = {word: vocab.get(word, vocab.get(f"▁{word}")) for word in words}
    kept = [word for word in words if rows[word] is not None]
    missing = len(words) - len(kept)
    if missing:
        print(f"{missing} words have no vector of their own and are left out.", file=sys.stderr)
    write_vectors(kept, embedding[[rows[word] for word in kept]])
    print(f"{len(kept)} vectors of {DIMS} dimensions written to {OUTPUT}", file=sys.stderr)


if __name__ == "__main__":
    main()
