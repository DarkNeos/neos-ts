export const pool408Url =
  "https://masteryuten.github.io/ygo408/Articles/Cardpool%20Banlist/Cardpool.html";

export function pool408Table(...ids: (number | string)[]) {
  const rows = ids.map(
    (id, index) =>
      `<tr><td><span>${
        index + 1
      }</span></td><td><span>${id}</span></td><td>Card</td></tr>`,
  );
  return `<table><thead><tr><th><span>序号</span></th><th><span>8位密码</span></th><th>参考译名</th></tr></thead><tbody>${rows.join(
    "\n",
  )}</tbody></table>`;
}
