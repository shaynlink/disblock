/** The names of the images blocks show, asked once each. */
import { ApiError, api } from "../api.ts";
import type { Media } from "./media.ts";

/** `null`: the image is gone. */
type Name = string | null;

const names = new Map<string, Name>();
const asked = new Map<string, Promise<Name>>();

export function rememberMedia(media: Pick<Media, "id" | "name">): void {
  names.set(media.id, media.name);
}

export function forgetMedia(id: string): void {
  names.set(id, null);
}

/** `undefined` until it is known. */
export function knownMediaName(id: string): Name | undefined {
  return names.get(id);
}

/** Finds out the name of an image. Rejects when the server does not answer. */
export function loadMediaName(id: string): Promise<Name> {
  const known = names.get(id);
  if (known !== undefined) {
    return Promise.resolve(known);
  }
  let request = asked.get(id);
  if (!request) {
    request = api
      .media(id)
      .then(({ name }) => name)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      })
      .then((name) => {
        names.set(id, name);
        return name;
      })
      .finally(() => asked.delete(id));
    asked.set(id, request);
  }
  return request;
}
