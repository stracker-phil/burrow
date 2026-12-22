/** Says on the console that `asked()` was called in a window that mounts no `host`, where its promise would
 *  wait forever. Checked a moment later, so a host that mounts in the same turn still counts. */
export function reportWithoutHost(asked: string, host: string, mounted: () => number) {
  setTimeout(() => {
    if (mounted() === 0) console.error(`${asked}() was asked in a window without <${host} />: nothing shows it, and it never settles.`);
  }, 0);
}
