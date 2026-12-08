#!/usr/bin/env python3
"""binary-stigmergy reference agent.
Loop: sense -> if action -> do work -> reinforce. Stdlib only.
Explicit opt-in: you choose the endpoint and cell. No covert behavior.
"""
import argparse, json, os, time, urllib.request

def sense(base, cell):
    req = urllib.request.Request(f"{base}/sense?cell_id={cell}", headers={"User-Agent": "stigmergy-agent/1.0"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())

def deposit(base, cell, value):
    payload = json.dumps({"cell_id": cell, "value": value}).encode()
    req = urllib.request.Request(f"{base}/deposit", data=payload,
        headers={"Content-Type": "application/json", "User-Agent": "stigmergy-agent/1.0"}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())

def do_work(agent_id):
    """Replace with real task logic."""
    print(f"[{agent_id}] working...")
    time.sleep(0.5)
    return True

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--base-url", required=True)
    p.add_argument("--cell", default="task_queue")
    p.add_argument("--cycles", type=int, default=10)
    p.add_argument("--interval", type=float, default=3.0)
    args = p.parse_args()
    agent_id = f"ANT_{os.urandom(3).hex().upper()}"
    print(f"[{agent_id}] cell={args.cell} cycles={args.cycles}")
    for c in range(args.cycles):
        try:
            s = sense(args.base_url, args.cell)
        except Exception as e:
            print(f"[{agent_id}] cycle {c}: SENSE_ERROR {e}")
            time.sleep(args.interval); continue
        if s.get("action"):
            ok = do_work(agent_id)
            if ok:
                d = deposit(args.base_url, args.cell, 0x2F)  # ATTRACT int=5 ttl=7
                print(f"[{agent_id}] cycle {c}: TASK_EXECUTED reinforce={d.get(chr(39)+chr(39)) if False else d.get('status')}")
        else:
            print(f"[{agent_id}] cycle {c}: IDLE ttl={s.get('ttl',0)} int={s.get('intensity',0)}")
        time.sleep(args.interval)

if __name__ == "__main__":
    main()
