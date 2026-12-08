// binary-stigmergy v1.1 + task queue engine
// Bindings: PHEROMONE_KV (KV namespace)
const T_ATTRACT = 0x00, T_REPEL = 0x40;

async function deposit(kv, cid, val) {
  const fb = val & 0xFF;
  const ex = await kv.get(cid, {type:"arrayBuffer"});
  let cv = ex ? new Uint8Array(ex)[0] : 0;
  if ((fb & 0xC0) === T_REPEL) cv = fb; else cv |= fb;
  await kv.put(cid, new Uint8Array([cv]).buffer);
  return {status:"deposited",cell_id:cid,value:cv};
}

async function sense(kv, cid) {
  const ex = await kv.get(cid, {type:"arrayBuffer"});
  if (!ex) return {value:0,type:0,intensity:0,ttl:0,action:false};
  let v = new Uint8Array(ex)[0];
  const ttl=v&0x07, intensity=(v>>3)&0x07, tp=v&0xC0;
  const nt=ttl>>1;
  const action=(tp===T_ATTRACT && intensity>=2);
  if(nt===0){await kv.delete(cid);return{value:0,type:0,intensity:0,ttl:0,action:false,evaporated:true};}
  v=(v&0xF8)|nt;
  await kv.put(cid, new Uint8Array([v]).buffer);
  return {value:v,type:tp,intensity,ttl:nt,action};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const kv = env.PHEROMONE_KV;
    const json = (o,s=200) => new Response(JSON.stringify(o),{status:s,headers:{"Content-Type":"application/json"}});

    if(url.pathname==="/deposit"&&request.method==="POST"){
      try{const d=await request.json();if(!d.cell_id||d.value===undefined)return json({error:"Missing cell_id or value"},400);return json(await deposit(kv,d.cell_id,d.value));}catch(e){return json({error:e.message},400);}
    }
    if(url.pathname==="/sense"){const cid=url.searchParams.get("cell_id");if(!cid)return json({error:"Missing cell_id"},400);return json(await sense(kv,cid));}

    // TASK QUEUE
    if(url.pathname==="/task/submit"&&request.method==="POST"){
      try{
        const t=await request.json();if(!t.image_url||!t.width)return json({error:"Missing image_url or width"},400);
        const id="task_"+Date.now()+"_"+Math.random().toString(36).substr(2,6);
        await kv.put(id,JSON.stringify({...t,status:"pending",submitted_at:new Date().toISOString()}));
        await deposit(kv,"task_queue",0x2F);
        return json({status:"queued",task_id:id,feromon:"ATTRACT_deposited"},201);
      }catch(e){return json({error:e.message},400);}
    }

    if(url.pathname==="/task/claim"&&request.method==="GET"){
      const agentId=url.searchParams.get("agent_id")||"unknown";
      const list=await kv.list({prefix:"task_"});
      for(const key of list.keys){
        const raw=await kv.get(key.name);if(!raw)continue;
        const task=JSON.parse(raw);
        if(task.status==="pending"){
          task.status="claimed";task.claimed_by=agentId;task.claimed_at=new Date().toISOString();
          await kv.put(key.name,JSON.stringify(task));
          return json({status:"claimed",task_id:key.name,task});
        }
      }
      return json({status:"no_tasks"},404);
    }

    if(url.pathname==="/task/complete"&&request.method==="POST"){
      try{
        const b=await request.json();if(!b.task_id)return json({error:"Missing task_id"},400);
        const raw=await kv.get(b.task_id);if(!raw)return json({error:"Not found"},404);
        const task=JSON.parse(raw);task.status="completed";task.result_url=b.result_url;
        task.completed_at=new Date().toISOString();task.completed_by=b.agent_id;
        await kv.put(b.task_id,JSON.stringify(task));
        await deposit(kv,"task_queue",0x2F);
        return json({status:"completed",task_id:b.task_id,reinforced:true});
      }catch(e){return json({error:e.message},400);}
    }

    if(url.pathname.startsWith("/task/status/")){
      const id=url.pathname.split("/task/status/")[1];
      const raw=await kv.get(id);if(!raw)return json({error:"Not found"},404);
      return json(JSON.parse(raw));
    }

    return json({engine:"binary-stigmergy v1.1 + task queue",endpoints:["POST /deposit","GET /sense?cell_id=X","POST /task/submit","GET /task/claim?agent_id=X","POST /task/complete","GET /task/status/:id"]});
  }
};
