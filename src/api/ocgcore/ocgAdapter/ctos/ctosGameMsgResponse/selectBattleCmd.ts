import { BufferWriter } from "@/infra";

import { ygopro } from "../../../protocol";

export default (
  response: ygopro.CtosGameMsgResponse.SelectBattleCmdResponse,
) => {
  const writer = new BufferWriter();

  writer.writeUint32(response.selected_cmd);

  return writer.toArray();
};
