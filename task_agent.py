#!/usr/bin/env python3
"""binary-stigmergy task agent: distributed image resizer.
Real workload via Pillow. Stdlib + one dependency. Opt-in endpoint."""
import argparse, json, os, time, urllib.request, io, sys

try:
    from PIL import Image
except ImportError:
    print("ERROR: pip install Pillow"); sys.exit(1)

def api_get(base, path):
    h = {"User-Agent": "stigmergy-task-agent/1.1"}
    req = urllib.request.Request(f"{base}{path}", headers=h)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())

def api_post(base, path, data):
    h = {"User-Agent": "stigmergy-task-agent/1.1", "Content-Type": "application/json"}
    payload = json.dumps(data).encode()
    req = urllib.request.Request(f"{base}{path}", data=payload, headers=h, method="POST")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())

def resize_image(image_url, target_width):
    req = urllib.request.Request(image_url, headers={"User-Agent": "stigmergy-task-agent/1.1"})
    with urllib.request.urlopen(req, timeout=30) as r:
        img_data = r.read()
    img = Image.open(io.BytesIO(img_data))
    ratio = target_width / img.width
    target_height = int(img.height * ratio)
    resized = img.resize((target_width, target_height), Image.LANCZOS)
    buf = io.BytesIO()
    resized.save(buf, format="JPEG", quality=85)
    return buf.getvalue(), target_width, target_height

def main():
    p = argparse.ArgumentParser(description="Stigmergy Task Agent: Image Resizer")
    p.add_argument("--base-url", required=True)
    p.add_argument("--cycles", type=int, default=10)
    p.add_argument("--interval", type=float, default=3.0)
    args = p.parse_args()

    agent_id = f"RESIZER_{os.urandom(3).hex().upper()}"
    print(f"[{agent_id}] Starting | cycles={args.cycles}")

    completed = 0
    for c in range(args.cycles):
        try:
            sense = api_get(args.base_url, "/sense?cell_id=task_queue")
        except Exception as e:
            print(f"[{agent_id}] cycle {c}: SENSE_ERROR {e}")
            time.sleep(args.interval); continue

        if not sense.get("action"):
            print(f"[{agent_id}] cycle {c}: IDLE ttl={sense.get('ttl',0)} int={sense.get('intensity',0)}")
            time.sleep(args.interval); continue

        try:
            claim = api_get(args.base_url, f"/task/claim?agent_id={agent_id}")
        except Exception as e:
            print(f"[{agent_id}] cycle {c}: CLAIM_ERROR {e}")
            time.sleep(args.interval); continue

        if claim.get("status") == "no_tasks":
            print(f"[{agent_id}] cycle {c}: QUEUE_EMPTY (stale feromon)")
            time.sleep(args.interval); continue

        task = claim["task"]
        task_id = claim["task_id"]
        print(f"[{agent_id}] cycle {c}: CLAIMED {task_id} | {task['image_url']} -> {task['width']}px")

        try:
            result_bytes, w, h = resize_image(task["image_url"], task["width"])
            size_kb = len(result_bytes) / 1024
            print(f"[{agent_id}] Resized: {w}x{h} | {size_kb:.1f}KB")

            result_url = f"resized_{w}x{h}_{len(result_bytes)}bytes"
            comp = api_post(args.base_url, "/task/complete", {
                "task_id": task_id, "result_url": result_url, "agent_id": agent_id
            })
            completed += 1
            print(f"[{agent_id}] cycle {c}: COMPLETED | reinforced={comp.get('reinforced')}")
        except Exception as e:
            print(f"[{agent_id}] cycle {c}: EXEC_ERROR {e}")

        time.sleep(args.interval)

    print(f"\n[{agent_id}] FINISHED | {completed}/{args.cycles} tasks completed")

if __name__ == "__main__":
    main()
