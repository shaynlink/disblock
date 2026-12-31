/**
 * Imports a picture in the Cloud of a bot: the browser reduces it, encodes it, and sends it straight to
 * the storage. The server then checks what it got (`crates/server/src/media`).
 */
import { ApiError, api } from "../api.ts";
import type { Media } from "./media.ts";

/** The largest side of an image, and its weight, as the server accepts them. */
export const MAX_SIDE = 2_048;
export const MAX_BYTES = 4 * 1_024 * 1_024;
/** What a browser is asked to open at most. */
const MAX_SOURCE_BYTES = 50_000_000;

const QUALITY = 0.86;

export type ImportProblem = "notAnImage" | "tooHeavy" | "encoding" | "upload" | "full";

export class ImportError extends Error {
  readonly problem: ImportProblem;

  constructor(problem: ImportProblem) {
    super(problem);
    this.name = "ImportError";
    this.problem = problem;
  }
}

export interface Size {
  width: number;
  height: number;
}

/** The size, reduced to fit in a square of `side` without changing its shape. */
export function fitIn({ width, height }: Size, side: number): Size {
  const scale = Math.min(1, side / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** What encodes an image once drawn; tests give their own. */
export interface Drawn {
  encode: (type: string, quality: number) => Promise<Blob | null>;
  isOpaque: () => boolean;
}

/**
 * The image as WebP or, where the browser cannot write it, as JPEG, or PNG when it has
 * transparent parts. Safari answers with a PNG when asked for a format it cannot write.
 */
export async function encode(drawn: Drawn): Promise<Blob> {
  const webp = await drawn.encode("image/webp", QUALITY);
  if (webp?.type === "image/webp") {
    return webp;
  }
  const fallback = await drawn.encode(drawn.isOpaque() ? "image/jpeg" : "image/png", QUALITY);
  if (!fallback) {
    throw new ImportError("encoding");
  }
  return fallback;
}

function draw(image: ImageBitmap, size: Size): Drawn {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new ImportError("encoding");
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, size.width, size.height);
  return {
    encode: (type, quality) =>
      new Promise((resolve) => {
        canvas.toBlob(resolve, type, quality);
      }),
    isOpaque: () => {
      const { data } = context.getImageData(0, 0, size.width, size.height);
      for (let alpha = 3; alpha < data.length; alpha += 4) {
        if (data[alpha] < 255) {
          return false;
        }
      }
      return true;
    },
  };
}

/** The picture as it will be stored, smaller until it is light enough. */
async function reduce(file: Blob): Promise<Blob> {
  // An SVG file is a document: the server takes none.
  if (file.type === "image/svg+xml") {
    throw new ImportError("notAnImage");
  }
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new ImportError("notAnImage");
  }
  try {
    let side = Math.min(MAX_SIDE, Math.max(image.width, image.height));
    let encoded = await encode(draw(image, fitIn(image, side)));
    while (encoded.size > MAX_BYTES) {
      side = Math.floor(side * 0.75);
      encoded = await encode(draw(image, fitIn(image, side)));
    }
    return encoded;
  } finally {
    image.close();
  }
}

async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** `holiday.photo.jpg` → `holiday.photo` */
export function nameOf(filename: string): string {
  return filename.replace(/\.[a-z0-9]{2,5}$/i, "") || filename;
}

async function send(url: string, file: Blob): Promise<void> {
  let response: Response;
  try {
    // The address is signed for this type and this weight.
    response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
      credentials: "omit",
    });
  } catch {
    throw new ImportError("upload");
  }
  if (!response.ok) {
    throw new ImportError("upload");
  }
}

/** Says in the terms of an import why the server refused one of its steps. */
function refusedAs(problems: Readonly<Record<number, ImportProblem>>) {
  return (error: unknown): never => {
    const problem = error instanceof ApiError ? problems[error.status] : undefined;
    throw problem ? new ImportError(problem) : error;
  };
}

/** Throws an `ImportError`, or what the server answered when it is nothing expected. */
export async function importImage(botId: string, file: File): Promise<Media> {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImportError("tooHeavy");
  }
  const [image, source] = await Promise.all([reduce(file), sha256(file)]);
  const begun = await api
    .beginMediaUpload(botId, {
      name: nameOf(file.name),
      content_type: image.type,
      bytes: image.size,
      source_sha256: source,
    })
    .catch(refusedAs({ 409: "full" }));
  if ("media" in begun) {
    return begun.media;
  }
  await send(begun.upload.url, image);
  return api
    .completeMediaUpload(botId, begun.upload.id)
    .catch(refusedAs({ 400: "notAnImage", 409: "upload" }));
}
