import { type Dispatch, type SetStateAction, useCallback, useState } from "react";

/**
 * A value that starts as the sample of the page's language. While the visitor has changed
 * nothing, it follows the language they pick; once changed, it is theirs and stays. The last
 * function goes back to the sample.
 */
export function useSample<T>(sample: T): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [changed, setChanged] = useState<{ value: T } | null>(null);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>(
    (update) => {
      setChanged((current) => ({
        value:
          typeof update === "function"
            ? (update as (previous: T) => T)(current ? current.value : sample)
            : update,
      }));
    },
    [sample],
  );
  const reset = useCallback(() => setChanged(null), []);

  return [changed ? changed.value : sample, setValue, reset];
}
