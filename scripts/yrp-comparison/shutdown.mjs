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
