// binary-stigmergy pheromone engine - Cloudflare Worker
// Bind a KV namespace as PHEROMONE_KV before deploying.
// Byte layout: [7:6] TYPE | [5:3] INTENSITY | [2:0] TTL

const T_ATTRACT = 0x00, T_REPEL = 0x40;

async function deposit(kv, cellId, value) {
  const fb = value & 0xFF;
  const ex = await kv.get(cellId, { type: 'arrayBuffer' });
  let cv = ex ? new Uint8Array(ex)[0] : 0;
  if ((fb & 0xC0) === T_REPEL) cv = fb;   // REPEL dominates
  else cv |= fb;                          // ATTRACT/LOCK merge via OR
  await kv.put(cellId, new Uint8Array([cv]).buffer);
  return { status: 'deposited', cell_id: cellId, value: cv };
}

async function sense(kv, cellId) {
  const ex = await kv.get(cellId, { type: 'arrayBuffer' });
  if (!ex) return { value: 0, type: 0, intensity: 0, ttl: 0, action: false };
  let v = new Uint8Array(ex)[0];
  const ttl = v & 0x07, intensity = (v >> 3) & 0x07, tp = v & 0xC0;
  const nt = ttl >> 1;                    // evaporation: halve TTL per read
  const action = (tp === T_ATTRACT && intensity >= 2);
  if (nt === 0) {
    await kv.delete(cellId);              // zero TTL: self-clean
    return { value: 0, type: 0, intensity: 0, ttl: 0, action: false, evaporated: true };
  }
  v = (v & 0xF8) | nt;
  await kv.put(cellId, new Uint8Array([v]).buffer);
  return { value: v, type: tp, intensity, ttl: nt, action };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const kv = env.PHEROMONE_KV;
    const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });

    if (url.pathname === '/deposit' && request.method === 'POST') {
      try {
        const d = await request.json();
        if (!d.cell_id || d.value === undefined) return json({ error: 'Missing cell_id or value' }, 400);
        return json(await deposit(kv, d.cell_id, d.value));
      } catch (e) { return json({ error: e.message }, 400); }
    }

    if (url.pathname === '/sense') {
      const cid = url.searchParams.get('cell_id');
      if (!cid) return json({ error: 'Missing cell_id' }, 400);
      return json(await sense(kv, cid));
    }

    return json({ engine: 'binary-stigmergy v1.0', endpoints: ['POST /deposit', 'GET /sense?cell_id=X'] });
  }
};
