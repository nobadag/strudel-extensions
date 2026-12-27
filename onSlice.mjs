/*
onSlice.mjs - turn a slice-order pattern into true/false, so other patterns
can react to particular slices.

  const order = "<0 1 2 3 4 5 6 7>"
  s("breaks").slice(16, order)
  s("bd").struct(order.onSlice(0, 8))   // a kick wherever slice 0 or 8 plays
*/

// true while the pattern's value is one of the given numbers, false otherwise.
// The events keep their timing, so subdivisions like [3 8] line up, and rests
// stay silent.
Pattern.prototype.onSlice = function (...nums) {
  const wanted = new Set(nums.flat().map(Number));
  return this.fmap((v) => wanted.has(Number(v)));
};
