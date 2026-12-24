// Game payloads from koishipro-core.js on attack declaration, followed by
// the banish prompt. Unicorn's selection order reverses its reveal order.
export const kashtiraReveals = [
  {
    name: "Kashtira Ogre",
    zone: "DECK",
    confirm:
      "1e01057c5fca05010104158aa90201010304b45d050101023eaf9c03010101b446e500010100",
    select:
      "0f00000101057c5fca0501010408158aa9020101030804b45d05010102083eaf9c0301010108b446e50001010008",
    codes: [97148796, 44665365, 90027012, 60600126, 15025844],
    // Index of the third revealed card in the selection packet.
    response: 2,
  },
  {
    name: "Kashtira Unicorn",
    zone: "EXTRA",
    confirm: "1f00010498634801014000f86aa401014001b7bf620401400235b4be04014003",
    select:
      "0f000001010435b4be0401400308b7bf620401400208f86aa401014001089863480101400008",
    codes: [21521304, 27552504, 73580471, 79606837],
    response: 1,
  },
];
