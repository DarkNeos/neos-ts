import { BufferWriter } from "@/infra";

import { ygopro } from "../../../protocol";

export default (response: ygopro.CtosGameMsgResponse.SelectIdleCmdResponse) => {
  const writer = new BufferWriter();

  writer.writeUint32(response.code);

  return writer.toArray();
};
