/** Read only the standard pool's numbered password column. Never render
 * the remote page, run its scripts or load its per-card images. */
export function parse408Pool(html: string): ReadonlySet<number> {
  const table = html.match(
    /<thead\b[^>]*>([\s\S]*?)<\/thead>\s*<tbody\b[^>]*>([\s\S]*?)<\/tbody>\s*<\/table>/i,
  );
  const columns = table?.[1].replace(/<[^>]+>/g, "").replace(/\s/g, "");
  if (!table || !columns?.startsWith("序号8位密码"))
    throw new Error("Missing 408 password table");

  const rows = table[2].trim().split(/<\/tr>/i);
  if (rows.pop() !== "" || !rows.length)
    throw new Error("Incomplete 408 password table");

  const ids = new Set<number>();
  for (const row of rows) {
    const text = row.replace(/<\/?span\b[^>]*>/gi, "").trim();
    const cells = text.match(
      /^<tr\b[^>]*>\s*<td\b[^>]*>\s*(\d+)\s*<\/td>\s*<td\b[^>]*>\s*(\d{1,8})\s*<\/td>/i,
    );
    const id = Number(cells?.[2]);
    if (
      !cells ||
      cells[1] !== String(ids.size + 1) ||
      /<tr\b/i.test(text.slice(cells[0].length)) ||
      !id ||
      ids.has(id)
    )
      throw new Error("Invalid 408 password row");
    ids.add(id);
  }
  return ids;
}
