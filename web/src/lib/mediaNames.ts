/** The names of the images blocks show, asked once each. */
import { ApiError, api } from "../api.ts";
import type { Media } from "./media.ts";

/** `null`: the bot has no such image. */
type Name = string | null;

/** By bot and image: blocks copied from another bot name images this one does not have. */
const names = new Map<string, Name>();
const asked = new Map<string, Promise<Name>>();

const keyOf = (botId: string, id: string) => `${botId}/${id}`;

export function rememberMedia(botId: string, media: Pick<Media, "id" | "name">): void {
  names.set(keyOf(botId, media.id), media.name);
}

export function forgetMedia(botId: string, id: string): void {
  names.set(keyOf(botId, id), null);
}

/** `undefined` until it is known. */
export function knownMediaName(botId: string, id: string): Name | undefined {
  return names.get(keyOf(botId, id));
}

/** Finds out the name of an image. Rejects when the server does not answer. */
export function loadMediaName(botId: string, id: string): Promise<Name> {
  const key = keyOf(botId, id);
  const known = names.get(key);
  if (known !== undefined) {
    return Promise.resolve(known);
  }
  let request = asked.get(key);
  if (!request) {
    request = api
      .media(botId, id)
      .then(({ name }) => name)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      })
      .then((name) => {
        names.set(key, name);
        return name;
      })
      .finally(() => asked.delete(key));
    asked.set(key, request);
  }
  return request;
}
