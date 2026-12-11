import { writeYrp3dPackets } from "ygopro-yrp3d-encode";
import { renderYrp as render } from "../../src/api/ocgcore/localReplayEngine.ts";
import { yrpDecks } from "../../src/api/ocgcore/yrp.ts";
import { coreObserver } from "./core.mjs";

export async function renderYrp(yrp, original, resources, progress, options) {
  const post = async (record) => {
    const result = await fetch("/__yrp_checkpoint", {
      method: "POST",
      body: JSON.stringify(record),
    });
    if (!result.ok) throw Error("Unable to spool core checkpoint");
  };
  await post({ inputResponses: yrp.responses.length });
  let prefix = [];
  const sample = coreObserver(yrp, post);
  const observeBatch = async (observation) => {
    if (observation.batch === -1) prefix = [];
    await sample(observation);
    for (const packet of observation.appended) prefix.push(packet);
  };
  try {
    return await render(yrp, original, resources, progress, {
      ...options,
      observeBatch,
    });
  } catch (error) {
    if (!prefix.length) throw error;
    // A failed lobby import normally discards the reconstruction. Play only the
    // acknowledged stable prefix in the diagnostic browser, then report exit 2.
    await post({ interruption: error.message });
    return {
      decks: yrpDecks(yrp, options.game),
      replay: writeYrp3dPackets(prefix).slice().buffer,
    };
  }
}
