// The converter map as stored. Only a map that was never saved (null) is an
// empty one; anything unreadable is an error, so it is never taken for "no
// listing is converted" and saved over the real map.
export function normalizeConverterMap(value) {
  if (value == null) return { version: 1, listings: {} };
  if (typeof value !== 'object' || !value.listings || typeof value.listings !== 'object' || Array.isArray(value.listings))
    throw new Error('The converter map in R2 could not be read, so nothing was changed. Try again in a minute.');
  return { version: 1, ...value };
}

// The converter map's changes, one at a time from the latest copy: with many
// paintings in progress, a reservation saved at the same moment as a finished
// conversion used to overwrite it (the listing then showed as unconverted, or
// was reserved a second artwork ID). A failed read is an error, never an empty
// map that would then be saved over the real one. No change removes listings.
export function createConverterMapUpdater({ read, save }) {
  let tail = Promise.resolve();
  return function update(change) {
    const run = tail.then(async () => {
      const map = normalizeConverterMap(await read());
      const before = Object.keys(map.listings);
      const result = await change(map);
      if (result === false) return map;
      const lost = before.filter(id => !map.listings?.[id]);
      if (lost.length) throw new Error('The converter map change was refused: it would have removed ' + lost.length + ' listing(s).');
      await save(map);
      return map;
    });
    tail = run.catch(() => {});
    return run;
  };
}
