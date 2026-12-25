export interface ServerAddressFields {
  ip: string;
  port: string;
  path?: string;
}

/** Format the host portion passed to the shared WebSocket normalizer. */
export function formatServerAddress(server: ServerAddressFields): string {
  const port = server.port.trim() ? `:${server.port}` : "";
  return `${server.ip}${port}${server.path ?? ""}`;
}
