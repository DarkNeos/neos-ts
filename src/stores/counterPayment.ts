interface Payment {
  min: number;
  options: readonly { max: number }[];
}

export function validCounterPayment(
  counts: readonly number[],
  request: Payment,
) {
  return (
    counts.length === request.options.length &&
    counts.every(
      (count, index) =>
        Number.isInteger(count) &&
        count >= 0 &&
        count <= request.options[index].max,
    ) &&
    counts.reduce((sum, count) => sum + count, 0) === request.min
  );
}
