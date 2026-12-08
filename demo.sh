#!/bin/bash
# Quick demo: submit 3 resize tasks, run agent
BASE="${1:-https://YOUR-WORKER.workers.dev}"

echo "=== Submitting 3 image resize tasks ==="
curl -s -X POST "$BASE/task/submit" -H "Content-Type: application/json" \\
  -d '{"image_url":"https://picsum.photos/800/600","width":200}'
echo ""
curl -s -X POST "$BASE/task/submit" -H "Content-Type: application/json" \\
  -d '{"image_url":"https://picsum.photos/1024/768","width":400}'
echo ""
curl -s -X POST "$BASE/task/submit" -H "Content-Type: application/json" \\
  -d '{"image_url":"https://picsum.photos/640/480","width":150}'
echo ""

echo "\n=== Running task agent (5 cycles) ==="
pip install Pillow -q
python3 task_agent.py --base-url "$BASE" --cycles 5 --interval 2

echo "\n=== Final queue state ==="
curl -s "$BASE/sense?cell_id=task_queue"
echo ""
