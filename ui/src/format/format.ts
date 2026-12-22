/** `12,345`: one grouping style everywhere, whatever the Mac's region. */
export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

const UNITS = ["B", "KB", "MB", "GB", "TB"];

/** `512 B`, `1.5 KB`, `12.3 MB`: binary units, as Finder's "Get Info" counts them, one decimal past bytes. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (Math.abs(value) >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${UNITS[unit]}`;
}

/** `1 recipe`, `1,204 recipes`: the count and the word that fits it. */
export const plural = (n: number, one: string, many: string): string => `${formatCount(n)} ${n === 1 ? one : many}`;
