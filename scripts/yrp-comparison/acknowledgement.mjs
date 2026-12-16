// A binding can finish writing a board without its result reaching the page.
// Probe once, without resending the board or letting time acknowledge a write.
export async function waitForBoardWrite(record, write, lastWrittenRecord) {
  let timer;
  try {
    const probe = new Promise((resolve) => {
      timer = setTimeout(resolve, 2000);
    }).then(async () => {
      if ((await lastWrittenRecord()) !== record) await write;
    });
    await Promise.race([write, probe]);
  } finally {
    clearTimeout(timer);
  }
}
