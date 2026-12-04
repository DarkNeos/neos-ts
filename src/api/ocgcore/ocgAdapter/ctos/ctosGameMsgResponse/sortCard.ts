import { BufferWriter } from "@/infra";

import { ygopro } from "../../../protocol";

export default (response: ygopro.CtosGameMsgResponse.SortCardResponse) => {
  const writer = new BufferWriter();

  for (const index of response.sorted_index) {
    writer.writeUint8(index);
  }

  return writer.toArray();
};
