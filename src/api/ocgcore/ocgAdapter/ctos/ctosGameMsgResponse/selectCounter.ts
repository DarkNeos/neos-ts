import { BufferWriter } from "@/infra";

import { ygopro } from "../../../protocol";

export default (response: ygopro.CtosGameMsgResponse.SelectCounterResponse) => {
  const writer = new BufferWriter();

  for (const count of response.selected_count) {
    writer.writeUint16(count);
  }

  return writer.toArray();
};
