import { createContext, useContext } from "react";
import type { User } from "../types.ts";

/** The signed-in user, provided by the app shell. */
export const UserContext = createContext<User | null>(null);

export function useUser(): User | null {
  return useContext(UserContext);
}
