/** Parse in an inert template. Never mount the remote scripts or images. */
export function parse408Pool(html: string): ReadonlySet<number> {
  const template = document.createElement("template");
  // HTML parsers automatically close a truncated table. Mark explicit endings
  // before parsing and require the marker next to the actual table.
  template.innerHTML = html.replace(
    /<\/tr>\s*<\/tbody>\s*<\/table>/gi,
    "$&<!--408-table-end-->",
  );
  const tables = template.content.querySelectorAll("table");
  const table = tables[0];
  const end = table?.nextSibling;
  if (
    tables.length !== 1 ||
    end?.nodeType !== Node.COMMENT_NODE ||
    end.nodeValue !== "408-table-end" ||
    table.tHead?.rows.length !== 1 ||
    table.tBodies.length !== 1
  )
    throw new Error("Missing or incomplete 408 password table");

  const values = (row: HTMLTableRowElement) =>
    Array.from(row.cells, (cell) => {
      if (cell.colSpan !== 1 || cell.rowSpan !== 1)
        throw new Error("Unexpected merged 408 cell");
      return cell.textContent?.trim() ?? "";
    });
  return parse408Rows(
    values(table.tHead.rows[0]),
    Array.from(table.tBodies[0].rows, values),
  );
}

export function parse408Rows(
  header: readonly string[],
  rows: readonly string[][],
): ReadonlySet<number> {
  if (header[0] !== "序号" || header[1] !== "8位密码" || !rows.length)
    throw new Error("Missing 408 password column or rows");

  const ids = new Set<number>();
  for (const row of rows) {
    const id = Number(row[1]);
    if (
      row.length !== header.length ||
      row[0] !== String(ids.size + 1) ||
      !/^\d{1,8}$/.test(row[1]) ||
      !id ||
      ids.has(id)
    )
      throw new Error("Invalid 408 password row");
    ids.add(id);
  }
  return ids;
}
