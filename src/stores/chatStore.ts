import { proxy } from "valtio";

import { type NeosStore } from "./shared";

export class ChatStore implements NeosStore {
  sender: number = -1;
  message: string = "";

  private sequence = 0;

  receive(sender: number, message: string) {
    this.sender = sender;
    this.message = message;
    // Repeated messages from the same player are separate events.
    this.sequence++;
  }

  reset(): void {
    this.message = "";
  }
}

export const chatStore = proxy<ChatStore>(new ChatStore());
