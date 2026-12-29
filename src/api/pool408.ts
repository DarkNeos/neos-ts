/** Parse in an inert template. Never mount the remote scripts or images. */
export function parse408Pool(html: string): ReadonlySet<number> {
  const template = document.createElement("template");
  // HTML parsers automatically close a truncated table. Mark explicit endings
  // with a void element. It cannot terminate comments or raw text, so only
  // a real table end produces a sibling in the inert document.
  template.innerHTML = html.replace(
    /<\/tr>\s*<\/tbody>\s*<\/table>/gi,
    "$&<wbr data-pool-end>",
  );
  const tables = template.content.querySelectorAll("table");
  const table = tables[0];
  if (
    tables.length !== 1 ||
    !table.nextElementSibling?.matches("wbr[data-pool-end]") ||
    table.querySelectorAll("thead").length !== 1 ||
    table.tHead?.rows.length !== 1 ||
    table.tBodies.length !== 1 ||
    table.tFoot !== null
  )
    throw new Error("Missing or incomplete 408 password table");

  return parse408Rows(
    readRow(table.tHead.rows[0], "TH"),
    Array.from(table.tBodies[0].rows, (row) => readRow(row, "TD")),
  );
}

function readRow(row: HTMLTableRowElement, tag: "TH" | "TD") {
  return Array.from(row.cells, (cell, index) => {
    if (cell.tagName !== tag || cell.colSpan !== 1 || cell.rowSpan !== 1)
      throw new Error("Unexpected 408 cell layout");
    // Count the other columns for alignment, but ignore links, art and names.
    if (tag === "TD" && index >= 2) return "";

    // The source wraps labels and numbers in a single span. Reading arbitrary
    // descendants would concatenate script, style or hidden text into an ID.
    const text = cell.textContent?.trim() ?? "";
    const child = cell.firstElementChild;
    if (
      child &&
      (!(child instanceof HTMLSpanElement) ||
        cell.childElementCount !== 1 ||
        child.childElementCount !== 0 ||
        child.textContent?.trim() !== text)
    )
      throw new Error("Unexpected markup in 408 table");
    // The template has no computed layout. Check explicit hiding on the
    // label and its ancestors without applying any remote stylesheets.
    for (
      let node: HTMLElement | null = child ?? cell;
      node;
      node = node.parentElement
    ) {
      if (
        node.hasAttribute("hidden") ||
        node.getAttribute("aria-hidden")?.toLowerCase() === "true" ||
        node.style.display === "none" ||
        node.style.visibility === "hidden" ||
        node.style.visibility === "collapse" ||
        node.style.contentVisibility === "hidden"
      )
        throw new Error("Hidden 408 label or password");
    }
    return text;
  });
}

export function parse408Rows(
  header: readonly string[],
  rows: readonly string[][],
): ReadonlySet<number> {
  if (
    header[0] !== "序号" ||
    header.lastIndexOf("序号") !== 0 ||
    header[1] !== "8位密码" ||
    header.lastIndexOf("8位密码") !== 1 ||
    !rows.length
  )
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
