import { useEffect, useState } from "react";
import { loadCanvasFonts } from "../../canvas/layout.ts";

/** Counts the times the fonts were loaded: texts are laid out again with them. */
export function useCanvasFonts(): number {
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    let shown = true;
    void loadCanvasFonts().then(() => shown && setLoads((count) => count + 1));
    return () => {
      shown = false;
    };
  }, []);
  return loads;
}
