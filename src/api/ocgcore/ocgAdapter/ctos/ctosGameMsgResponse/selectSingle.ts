import { BufferWriter } from "@/infra";

import { ygopro } from "../../../protocol";

export default (response: ygopro.CtosGameMsgResponse.SelectSingleResponse) => {
  const writer = new BufferWriter();

  writer.writeInt32(response.selected_ptr);

  return writer.toArray();
};
