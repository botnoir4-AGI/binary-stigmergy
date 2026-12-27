// binary-stigmergy pheromone engine - Cloudflare Worker
// Bind a KV namespace as PHEROMONE_KV before deploying.
import { mergeSignal, inspectSignal } from "./protocol.js";

async function deposit(kv, cellId, value) {
  const ex = await kv.get(cellId, { type: "arrayBuffer" });
  const current = ex ? new Uint8Array(ex)[0] : 0;
  const merged = mergeSignal(current, value);
  await kv.put(cellId, new Uint8Array([merged]).buffer);
  return { status: "deposited", cell_id: cellId, value: merged };
}

async function sense(kv, cellId) {
  const ex = await kv.get(cellId, { type: "arrayBuffer" });
  if (!ex) return { value: 0, type: 0, intensity: 0, ttl: 0, action: false };
  const state = inspectSignal(new Uint8Array(ex)[0]);
  if (state.delete) {
    await kv.delete(cellId);
    const { delete: _delete, ...response } = state;
    return response;
  }
  const { delete: _delete, ...response } = state;
  await kv.put(cellId, new Uint8Array([state.value]).buffer);
  return response;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const kv = env.PHEROMONE_KV;
    const json = (o, s = 200) => new Response(JSON.stringify(o), {
      status: s, headers: { "Content-Type": "application/json" },
    });

    if (url.pathname === "/deposit" && request.method === "POST") {
      try {
        const d = await request.json();
        if (!d.cell_id || d.value === undefined) return json({ error: "Missing cell_id or value" }, 400);
        return json(await deposit(kv, d.cell_id, d.value));
      } catch (e) { return json({ error: e.message }, 400); }
    }
    if (url.pathname === "/sense") {
      const cid = url.searchParams.get("cell_id");
      if (!cid) return json({ error: "Missing cell_id" }, 400);
      return json(await sense(kv, cid));
    }
    return json({ engine: "binary-stigmergy v1.0", endpoints: ["POST /deposit", "GET /sense?cell_id=X"] });
  },
};
