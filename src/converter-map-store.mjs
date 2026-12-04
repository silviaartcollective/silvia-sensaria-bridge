// The converter map's changes, one at a time from the latest copy: with many
// paintings in progress, a reservation saved at the same moment as a finished
// conversion used to overwrite it (the listing then showed as unconverted, or
// was reserved a second artwork ID). A failed read is an error, never an empty
// map that would then be saved over the real one.
export function createConverterMapUpdater({ read, save }) {
  let tail = Promise.resolve();
  return function update(change) {
    const run = tail.then(async () => {
      const value = await read();
      const map = { version: 1, ...(value || {}), listings: value?.listings && typeof value.listings === 'object' ? value.listings : {} };
      const result = await change(map);
      if (result !== false) await save(map);
      return map;
    });
    tail = run.catch(() => {});
    return run;
  };
}
