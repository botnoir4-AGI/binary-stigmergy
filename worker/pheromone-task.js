// binary-stigmergy v1.1 + task queue engine
// Bindings: PHEROMONE_KV (KV namespace)
import { mergeSignal, inspectSignal } from "./protocol.js";

async function deposit(kv, cid, val) {
  const ex = await kv.get(cid, { type: "arrayBuffer" });
  const current = ex ? new Uint8Array(ex)[0] : 0;
  const merged = mergeSignal(current, val);
  await kv.put(cid, new Uint8Array([merged]).buffer);
  return { status: "deposited", cell_id: cid, value: merged };
}

async function sense(kv, cid) {
  const ex = await kv.get(cid, { type: "arrayBuffer" });
  if (!ex) return { value: 0, type: 0, intensity: 0, ttl: 0, action: false };
  const state = inspectSignal(new Uint8Array(ex)[0]);
  if (state.delete) {
    await kv.delete(cid);
    const { delete: _delete, ...response } = state;
    return response;
  }
  const { delete: _delete, ...response } = state;
  await kv.put(cid, new Uint8Array([state.value]).buffer);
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

    if (url.pathname === "/task/submit" && request.method === "POST") {
      try {
        const task = await request.json();
        if (!task.image_url || !task.width) return json({ error: "Missing image_url or width" }, 400);
        const id = "task_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
        await kv.put(id, JSON.stringify({ ...task, status: "pending", submitted_at: new Date().toISOString() }));
        await deposit(kv, "task_queue", 0x2f);
        return json({ status: "queued", task_id: id, pheromone: "ATTRACT_deposited" }, 201);
      } catch (e) { return json({ error: e.message }, 400); }
    }

    if (url.pathname === "/task/claim" && request.method === "GET") {
      const agentId = url.searchParams.get("agent_id") || "unknown";
      const list = await kv.list({ prefix: "task_" });
      for (const key of list.keys) {
        const raw = await kv.get(key.name);
        if (!raw) continue;
        const task = JSON.parse(raw);
        if (task.status === "pending") {
          task.status = "claimed";
          task.claimed_by = agentId;
          task.claimed_at = new Date().toISOString();
          await kv.put(key.name, JSON.stringify(task));
          return json({ status: "claimed", task_id: key.name, task });
        }
      }
      return json({ status: "no_tasks" }, 404);
    }

    if (url.pathname === "/task/complete" && request.method === "POST") {
      try {
        const body = await request.json();
        if (!body.task_id) return json({ error: "Missing task_id" }, 400);
        const raw = await kv.get(body.task_id);
        if (!raw) return json({ error: "Not found" }, 404);
        const task = JSON.parse(raw);
        task.status = "completed";
        task.result_url = body.result_url;
        task.completed_at = new Date().toISOString();
        task.completed_by = body.agent_id;
        await kv.put(body.task_id, JSON.stringify(task));
        await deposit(kv, "task_queue", 0x2f);
        return json({ status: "completed", task_id: body.task_id, reinforced: true });
      } catch (e) { return json({ error: e.message }, 400); }
    }

    if (url.pathname.startsWith("/task/status/")) {
      const id = url.pathname.slice("/task/status/".length);
      const raw = await kv.get(id);
      if (!raw) return json({ error: "Not found" }, 404);
      return json(JSON.parse(raw));
    }

    return json({
      engine: "binary-stigmergy v1.1 + task queue",
      endpoints: ["POST /deposit", "GET /sense?cell_id=X", "POST /task/submit",
        "GET /task/claim?agent_id=X", "POST /task/complete", "GET /task/status/:id"],
    });
  },
};
