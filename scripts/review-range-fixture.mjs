// Return true for every integer between the two inclusive bounds.
export function inClosedRange(value, min, max) {
  return Number.isInteger(value) && min <= value && value <= max;
}
