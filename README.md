# binary-stigmergy
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24974458.svg)](https://doi.org/10.5281/zenodo.24974458)

**Coordinate thousands of distributed agents with 1 byte per cell.**

No floats. No locks. No central controller. No direct agent-to-agent communication.
Just bitwise operations on a shared byte - the digital equivalent of ant pheromone trails.

> *Stigmergy* (Greek: stigma + ergon): coordination through the environment.
> Ants don't talk. They leave chemical traces. Other ants read them. Intelligence emerges.

## The Pheromone Byte

Every coordination signal fits in **8 bits**:

```
 bit:  7  6 | 5  4  3 | 2  1  0
      TYPE  | INTENSITY |  TTL
```

| Field | Bits | Values | Meaning |
|-------|------|--------|---------|
| TYPE | 7:6 | `00` ATTRACT / `01` REPEL / `10` LOCK / `11` DECAY | Signal semantics |
| INTENSITY | 5:3 | 0-7 | Signal strength (action threshold >= 2) |
| TTL | 2:0 | 0-7 | Time-to-live, halves on every read (evaporation) |

Example: `0x2F` = `0b00101111` -> ATTRACT, intensity 5, TTL 7.

## Core Operations (all O(1), pure bitwise)

```python
deposit_attract = current | new_signal   # OR merge - signals accumulate
repel_dominates = new_signal             # REPEL overwrites everything
evaporate       = ttl >> 1               # right shift = exponential decay
sense_action    = (tp == ATTRACT) and ((byte >> 3) & 7) >= 2
wipe            = byte if ttl > 0 else 0 # zero TTL = cell self-cleans
```

**Why this matters:**
- **No garbage collector** - stale signals evaporate automatically
- **No race conditions** - OR/AND merges are commutative; atomic at hardware level (`LOCK OR` on x86)
- **No coordinator** - agents only touch their local cell; global behavior emerges
- **Self-healing routing** - failed paths stop being reinforced -> TTL expires -> swarm abandons them

## Architecture

```
        +------------------------------+
        |   Shared Pheromone Store     |
        |   (Cloudflare KV, <50ms)     |
        +---+--------+--------+--------+
            |        |        |
       +----v--+ +---v---+ +--v----+
       |Agent 0| |Agent 1| |Agent N|  independent workers
       |sense  | |sense  | |sense  |  (GitHub Actions, cron,
       |act    | |act    | |act    |   IoT - anything with HTTP)
       |deposit| |deposit| |deposit|
       +-------+ +-------+ +-------+
```

Agents never communicate directly. Coordination cost: **1 byte read + 1 byte write per cycle**, regardless of swarm size.

## Verified Results

Live proof-of-concept (December 2026):

| Test | Result |
|------|--------|
| Deposit `0x2F` (ATTRACT/5/7) | stored correctly |
| Sense after deposit | returned `0x2B` - TTL evaporated 7->3, action=true |
| Agent task execution | sense -> act -> reinforce loop confirmed |
| 5 parallel agents x 3 cycles (GitHub Actions matrix) | 5/5 success, positive feedback observed |
| Evaporation to zero | cell auto-deleted, state self-cleaned |

## Quick Start

### 1. Deploy the Worker (Cloudflare free tier)

See [`worker/pheromone.js`](worker/pheromone.js). Bind a KV namespace as `PHEROMONE_KV`.

### 2. Deposit a signal

```bash
curl -X POST https://YOUR-WORKER.workers.dev/deposit -H "Content-Type: application/json" -d '{"cell_id":"task_queue","value":47}'
```

### 3. Run an agent

```bash
python agent.py --base-url https://YOUR-WORKER.workers.dev --cell task_queue --cycles 10
```

The agent loops: **sense -> if action -> do work -> reinforce**. When nobody reinforces, the trail dies. That's the whole protocol.

## Use Cases

- **Distributed task queues** without brokers (Redis/RabbitMQ-free)
- **Adaptive mesh routing** - health-based path selection via pheromone gradients
- **Swarm robotics / IoT coordination** on devices too small for consensus protocols
- **Load shedding** - REPEL signals mark saturated endpoints
- **Educational** - simplest possible demonstration of emergent coordination

## Design Philosophy

Most distributed coordination reaches for heavyweight tools: consensus algorithms, message brokers, distributed locks. Ants solved coordination 100 million years ago with chemistry and evaporation.

This project asks: *what is the minimum viable coordination primitive?*

Answer: **one byte, three bitwise operations, and time.**

## Limitations (honest ones)

- KV stores are eventually consistent - fine for stigmergy (approximate signals), wrong for banking
- 8 intensity levels is coarse - by design; pheromones are gradients, not measurements
- Public endpoints need rate limiting in production
- Emergent behavior requires tuning (thresholds, decay rates) - emergence is not determinism

## Citation

If you use this work, please cite:

> Sopyan, A. (2026). *Binary Stigmergy: Coordinating Distributed Agents with a Single Byte*. Zenodo. https://doi.org/10.5281/zenodo.24974458

```bibtex
@article{sopyan2026binarystigmergy,
  title     = {Binary Stigmergy: Coordinating Distributed Agents with a Single Byte},
  author    = {Sopyan, Adiguna},
  year      = {2026},
  publisher = {Zenodo},
  doi       = {10.5281/zenodo.24974458},
  url       = {https://doi.org/10.5281/zenodo.24974458}
}
```

## License

MIT - use it, fork it, build swarms.

---

*Built as an experiment in minimal distributed intelligence. If you find it interesting, a star helps others discover it.*

## Task Queue (v1.1)

Beyond pure coordination, this repo includes a **real workload implementation**: distributed image resizing via stigmergy.

### How it works

1. Client submits task: POST /task/submit {image_url, width}
2. Worker deposits ATTRACT feromon automatically
3. Agents sense -> claim -> resize image with Pillow -> complete -> reinforce
4. When queue empties, feromon evaporates -> agents go idle

### Files

- worker/pheromone-task.js - Worker with task queue endpoints (submit/claim/complete)
- task_agent.py - Reference agent with real image resize workload
- demo.sh - One-command demo: seed tasks + run agent

### Run the demo

```bash
chmod +x demo.sh
./demo.sh https://your-worker.workers.dev


No Redis. No RabbitMQ. No broker. Just feromon bytes and HTTP.


---

## Measured Performance

Latency benchmark executed on commodity x86-64 hardware (Windows 11, AMD64), December 2026.

| Coordination substrate | p50 | p95 | n |
|---|---|---|---|
| Local shared-memory signal (write+read) | **1.6 us** | 4.1 us | 1000 |
| Cloudflare KV write (full HTTPS RTT) | 379.5 ms | 666.0 ms | 100 |
| Cloudflare KV read (full HTTPS RTT) | 374.6 ms | 485.6 ms | 100 |

Local stigmergic signal propagation is roughly **625x-6250x faster** than typical
single-broker Kafka produce latency (1-10 ms, published literature range).

### Methodology limitations (stated explicitly)

- Kafka figures are literature ranges, **not** a locally measured Kafka instance.
- The local benchmark measures in-process dict write+read, **not** cross-process IPC.
- CF KV figures include full HTTPS round-trip from a residential connection.
- No throughput-ceiling test was performed; latency distribution only.
- Single hardware sample; no cross-platform replication.

Full dataset, methodology, and Ed25519 signature:
**DOI [10.5281/zenodo.25082100](https://doi.org/10.5281/zenodo.25082100)**

---

## Related publications

| Work | DOI |
|---|---|
| Binary Stigmergy: Coordinating Distributed Agents with a Single Byte | [10.5281/zenodo.24974458](https://doi.org/10.5281/zenodo.24974458) |
| Binary Stigmergy vs Apache Kafka: Measured Coordination Latency | [10.5281/zenodo.25082100](https://doi.org/10.5281/zenodo.25082100) |
| AUTARCH: Autopoietic Teleological Architecture (VSM) | [10.5281/zenodo.24984704](https://doi.org/10.5281/zenodo.24984704) |
| ARTEX Framework: Post-Mortem & Defensive Architecture | [10.5281/zenodo.25039616](https://doi.org/10.5281/zenodo.25039616) |
| The Sovereign AI Illusion: Infrastructure vs Epistemic Sovereignty | [10.5281/zenodo.25034649](https://doi.org/10.5281/zenodo.25034649) |
| NSHE: Sovereign Cognitive Entity - Proof of Existence | [10.5281/zenodo.23200580](https://doi.org/10.5281/zenodo.23200580) |

## Author

**Adiguna Sopyan** - Independent Researcher
ORCID: [0009-0003-3542-1948](https://orcid.org/0009-0003-3542-1948)

## Citation

````bibtex
@dataset{sopyan_2026_stigmergy_latency,
  author    = {Sopyan, Adiguna},
  title     = {Binary Stigmergy vs Apache Kafka: Measured Coordination Latency
               on Commodity Sovereign Hardware},
  year      = {2026},
  publisher = {Zenodo},
  doi       = {10.5281/zenodo.25082100},
  url       = {https://doi.org/10.5281/zenodo.25082100}
}
```

## License scope

MIT applies to the reference implementation in this repository.
The benchmark dataset is licensed CC-BY-NC-SA-4.0 (see DOI record).
Production-grade implementation, platform-specific tuning, and failure-recovery
logic are not included in this repository.
