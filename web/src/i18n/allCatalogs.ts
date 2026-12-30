/**
 * Every language's texts at once, for the build (page heads, Open Graph images, feeds) and the
 * tests. Importing this module makes them all ready; the site's own pages load one at a time.
 */
import { type Catalog, registerCatalogs } from "./catalog.ts";

registerCatalogs(
  import.meta.glob<Catalog>(["./*/*.json", "!./source/*.json"], { import: "default", eager: true }),
);
