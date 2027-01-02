/**
 * Makes every replacement in one pass, so that none changes what another one wrote. The longest
 * text wins where several match, whatever their order.
 */
export function replaceMany(
  source: string,
  replacements: readonly (readonly [from: string, to: string])[],
): string {
  const wanted = replacements
    .filter(([from]) => from)
    .toSorted(([left], [right]) => right.length - left.length);
  let out = "";
  let index = 0;
  while (index < source.length) {
    const found = wanted.find(([from]) => source.startsWith(from, index));
    out += found ? found[1] : source[index];
    index += found ? found[0].length : 1;
  }
  return out;
}
