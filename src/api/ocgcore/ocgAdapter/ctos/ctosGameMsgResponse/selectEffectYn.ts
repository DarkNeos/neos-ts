import { BufferWriter } from "@/infra";

import { ygopro } from "../../../protocol";

export default (
  response: ygopro.CtosGameMsgResponse.SelectEffectYnResponse,
) => {
  const writer = new BufferWriter();

  writer.writeUint32(response.selected ? 1 : 0);

  return writer.toArray();
};
