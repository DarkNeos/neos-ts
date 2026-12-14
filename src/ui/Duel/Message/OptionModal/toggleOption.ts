/** The server identifies choices by response value, even when labels repeat. */
export function toggleOption(
  selected: readonly number[],
  response: number,
  count: number,
) {
  if (selected.includes(response))
    return selected.filter((item) => item !== response);
  return count === 1 ? [response] : [...selected, response];
}
