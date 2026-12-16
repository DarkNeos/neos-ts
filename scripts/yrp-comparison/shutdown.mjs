// A disconnected Chrome can leave Playwright's close acknowledgement pending.
// Neither service should have to wait for the other to start shutting down.
export async function shutdown(browser, server, timeout = 5000) {
  async function close(name, service) {
    if (!service) return;
    let timer;
    try {
      await Promise.race([
        service.close(),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(Error(`timed out after ${timeout} ms`)),
            timeout,
          );
        }),
      ]);
    } catch (error) {
      console.warn(`Failed to close ${name}: ${error.message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  await Promise.all([close("Chrome", browser), close("Vite", server)]);
}

export async function guardAgainstLeakedHandles() {
  // A slow pipe can keep Node alive too. Queue a callback behind the summary
  // and any diagnostics before starting the grace period for leaked handles.
  await Promise.all(
    [process.stdout, process.stderr].map(
      (stream) => new Promise((resolve) => stream.write("", resolve)),
    ),
  );
  setTimeout(() => {
    process.stderr.write(
      "Forcing replay comparison exit after shutdown\n",
      () => process.exit(),
    );
  }, 1000).unref();
}
