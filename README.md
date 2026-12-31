<h1>
  <img src="docs/hvymetl-logo.png" alt="hvyMETL logo" width="104" style="vertical-align: middle; margin-right: 10px;" />
  hvyMETL
</h1>

[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933)](package.json)
[![License: BSL 1.1](https://img.shields.io/badge/license-BSL%201.1-blue)](LICENSE)
[![Release 11.1.19](https://img.shields.io/badge/release-11.1.19-00ED64)](RELEASE.md#hvymetl-11119)

**hvyMETL** (**H**igh **V**olume **M**ongoDB **ETL**) turns a relational schema into pattern-aware MongoDB documents and loads them into Atlas.

[![hvyMETL Studio landing page](web/docs/screenshots/landing-page.png)](https://hvymetl.studio)

**Release:** [`11.1.19`](RELEASE.md#hvymetl-11119) — public landing page at [hvymetl.studio](https://hvymetl.studio). See [RELEASE.md](RELEASE.md) for full release history.

## Key features

- **Parallel ETL** — up to 8 workers, non-overlapping key ranges, idempotent `_id` upserts
- **Pattern-aware design** — retrieval over MongoDB design patterns plus workload telemetry (read:write ratio, peak RPM, data growth)
- **Telemetry-aware reranking** — [Voyage rerank-2.5](https://docs.voyageai.com/reference/reranker-api) when `MONGODB_MODEL_KEY` is set; a local cross-encoder otherwise
- **In-context self-reflection** — logs migration outcomes and writes lessons back into memory so later runs avoid past mistakes
- **Automated codegen** — typed repositories in 13 languages
- **Migration Studio** — web UI for diagrams, the full pipeline, and review

**Effort (5.1.37):** about **1,300 person-hours** (range 900–1,800). Breakdown: **[docs/26-effort-estimate.md](docs/26-effort-estimate.md)**.

## Before and after

The catalog example (`examples/catalog`) keeps a product page in one document: the brand is copied onto the product (extended reference), and only the newest reviews stay embedded (subset). Older reviews remain in their own collection. Field names below follow the catalog plan in [docs/05-design-engine.md](docs/05-design-engine.md) and [knowledge/subset.md](knowledge/subset.md).

Relational SQL:

```sql
CREATE TABLE brands (
  id INTEGER PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  country VARCHAR(60) NOT NULL,
  website VARCHAR(255)
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  brand_id INTEGER NOT NULL REFERENCES brands(id),
  name VARCHAR(200) NOT NULL,
  base_price_cents INTEGER NOT NULL
);

CREATE TABLE reviews (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  reviewer_name VARCHAR(120) NOT NULL,
  stars INTEGER NOT NULL,
  body TEXT
);
```

MongoDB document:

```json
{
  "_id": "42",
  "name": "Widget Pro",
  "base_price_cents": 1999,
  "brand": { "name": "Acme", "country": "US", "website": "https://acme.example" },
  "recentReviews": [
    { "reviewer_name": "ada", "stars": 5, "body": "Great" }
  ],
  "totalReviews": 12000
}
```

## Contents

- [Key features](#key-features)
- [Before and after](#before-and-after)
- [How it works](#how-it-works)
- [ML engine](#ml-engine-optional)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Web UI](#web-ui-optional)
- [Tutorials](#tutorials)
- [Run all examples](#run-all-examples-against-atlas)
- [End-to-end walkthrough](#end-to-end-walkthrough)
- [Supported SQL dialects](#supported-sql-dialects)
- [Example domains](#the-example-domains)
- [Workload profiles](#workload-profiles)
- [Concurrency-safety guarantees](#concurrency-safety-guarantees)
- [Tests](#tests)
- [csvToAtlas](#csvtoatlas-cli-reference)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [FAQ](#faq)
- [License](#license)

## How it works

```mermaid
%%{init:{"theme":"base","themeVariables":{"darkMode":true,"background":"#001E2B","mainBkg":"#023430","secondBkg":"#00684A","tertiaryBkg":"#112733","primaryColor":"#00684A","primaryTextColor":"#E3FCF7","primaryBorderColor":"#00ED64","secondaryColor":"#023430","secondaryTextColor":"#E3FCF7","secondaryBorderColor":"#00A35C","tertiaryColor":"#112733","tertiaryTextColor":"#C0FAE6","tertiaryBorderColor":"#00ED64","lineColor":"#00ED64","textColor":"#E3FCF7","nodeTextColor":"#E3FCF7","clusterBkg":"#112733","clusterBorder":"#00ED64","titleColor":"#00ED64","edgeLabelBackground":"#023430","nodeBorder":"#00ED64","actorBkg":"#00684A","actorBorder":"#00ED64","actorTextColor":"#E3FCF7","signalColor":"#00ED64","labelBoxBkgColor":"#023430","labelBoxBorderColor":"#00ED64","labelTextColor":"#E3FCF7","loopTextColor":"#E3FCF7","noteBkgColor":"#112733","noteBorderColor":"#00ED64","noteTextColor":"#E3FCF7","activationBkgColor":"#00A35C","activationBorderColor":"#00ED64","sequenceNumberColor":"#E3FCF7","attributeBackgroundColorOdd":"#023430","attributeBackgroundColorEven":"#112733","classText":"#E3FCF7","classLabelColor":"#00ED64"}}}%%
flowchart TB
    subgraph inputs [Inputs]
        SQL[(SQL source)]
        Profile[Workload profile]
        KB[knowledge/*.md]
    end

    subgraph design [Design]
        Engine[design engine<br/>RAG + pattern selector]
        ML[ML engine optional<br/>rerank + critic + memory]
        Plan[migration-plan.json<br/>design-report.md]
    end

    subgraph feedback [Self-reflection optional]
        Logs[hvymetl_migration_logs]
        Lessons[lessons_learned memory]
    end

    subgraph extract [Extract & Load]
        ETL[parallel ETL<br/>up to 8 workers]
        CSV[pattern-shaped CSV]
        Import[csvToAtlas import]
        Atlas[(MongoDB Atlas)]
    end

    subgraph codegen [Codegen]
        Repo[repogen<br/>typed repositories]
    end

    SQL --> Engine
    Profile --> Engine
    KB -->|RAG retrieval| Engine
    Lessons -->|historical failures| ML
    Engine --> ML
    ML --> Plan
    Plan --> ETL
    SQL --> ETL
    ETL --> CSV
    CSV --> Import
    Import --> Atlas
    Atlas --> Logs
    Logs --> Lessons
    Plan --> Repo
    Profile --> Repo
    Repo --> App[Your application]
    Atlas --> App
```

More diagrams (workflow sequence, schema transforms, JSON plan structure, ETL worker
pool, merge modes): **[docs/diagrams.md](docs/diagrams.md)**.

**Full step-by-step guide:** **[docs/16-pipeline-steps.md](docs/16-pipeline-steps.md)** —
purpose, outputs, commands, and pipeline wiring for all six stages:

| # | Stage | Primary output |
| --- | --- | --- |
| 1 | Knowledge base + RAG | Retrieved pattern chunks (report / prompts) |
| 2 | Workload profiles | Telemetry + tuning on `migration-plan.json` |
| 3 | Design engine | `migration-plan.json`, `design-report.md` |
| 4 | Parallel ETL | `csv/*.csv`, `etl-manifest.json` |
| 5 | csvToAtlas import | Documents in MongoDB Atlas |
| 6 | Codegen (`repogen`) | Typed repositories + connection module + `ensureIndexes` (13 languages) |

Artifact purposes (plan, report, RAG prompts): **[docs/15-migration-artifacts.md](docs/15-migration-artifacts.md)**.

## ML engine (optional)

The ML engine upgrades the design stage from static RAG + heuristics to a
**telemetry-aware, self-improving** pipeline. Full reference:
**[docs/17-ml-engine.md](docs/17-ml-engine.md)**. Which models are used (and what is *not* a chat LLM):
**[docs/19-llm-and-models.md](docs/19-llm-and-models.md)**.

| Capability | What it does |
| --- | --- |
| **Telemetry reranker** | After bi-encoder retrieval (top 15), rescore patterns against workload telemetry (top 3). Uses [Voyage rerank-2.5](https://docs.voyageai.com/reference/reranker-api) when `MONGODB_MODEL_KEY` is set; local Xenova cross-encoder offline. |
| **Performance critic** | Predicts cache-miss and IOPS risk from schema shape + telemetry before ETL. Rejects and regenerates (max 2 loops) with critic notes. ONNX model optional. |
| **Lessons-learned memory** | Persists lessons in MongoDB (`hvymetl_lessons_learned` when `MONGODB_URI` is set; in-memory otherwise). Retrieves via in-process cosine/BM25 — not Atlas `$vectorSearch` yet. Injects matches into LLM prompts under **HISTORICAL LESSONS LEARNED FROM PAST MIGRATIONS**. |
| **Feedback loop** | Logs decisions to `hvymetl_migration_logs`, fetches post-migration Atlas metrics (live Admin API when configured, else stub), upserts lessons when performance breaches thresholds. Cron: `hvymetl reflect --migration-id …`. |

```typescript
import { designFromModelWithMlEngine } from './ml_engine/pipelinePatch.js';

const { plan, designReport, ml } = await designFromModelWithMlEngine(model, profile, 'knowledge');
// ml.rerankBackend        → 'voyage' | 'xenova' | 'heuristic'
// ml.lessonChunks         → historical failures pulled into prompts
// ml.migrationLogIds      → logged for post-ETL reflection
```

```typescript
// After csvToAtlas import — fire-and-forget reflection (cron-safe)
import { scheduleReflection } from './ml_engine/feedbackCollector.js';
scheduleReflection(migrationId, { clusterId: 'my-atlas-cluster' });
```

```bash
# Stub Atlas metrics for local testing
HVYMETL_ATLAS_STUB_MODE=degraded npm run build
HVYMETL_SCHEDULE_REFLECTION=1   # auto-reflect after ML design
```

**Lessons-learned storage:** MongoDB is the durable store when `MONGODB_URI` is
configured (collection `hvymetl_lessons_learned`, default DB `hvymetl_memory`). Without
it, lessons live in process memory only. Similarity search runs in Node.js (cosine on
stored embeddings or BM25) — not Atlas Vector Search. Details:
**[docs/17-ml-engine.md § Lessons-learned memory](docs/17-ml-engine.md#lessons-learned-memory-storage-vs-retrieval)**. Production Atlas metrics and `$vectorSearch` retrieval are planned in **[docs/22-release-4.0-roadmap.md](docs/22-release-4.0-roadmap.md)** (Phases 3–4).

## Prerequisites

Install these first:

| Requirement | Version / Notes | How to check |
| --- | --- | --- |
| **Node.js** | `20` or newer | `node --version` |
| **npm** | Comes with Node.js | `npm --version` |
| **Git** | Needed to clone this repository | `git --version` |
| **Python 3** | Optional, only needed for example/mock CSV generators | `python3 --version` |
| **MongoDB Atlas URI** | Optional for local design; required for Atlas import and pipeline persistence | Set `MONGODB_URI` in `.env` |
| **[csvToAtlas](https://github.com/7erry/csvToAtlas) clone** | Optional for design; required for ETL/import/full pipeline | Set `CSV_TO_ATLAS_PATH` in `.env` |
| **MongoDB Model Key or OpenAI key** | Optional; design works offline with BM25 when no key is set | Set `MONGODB_MODEL_KEY` or `OPENAI_API_KEY` in `.env` |

The fastest local experience only needs Node.js, npm, and Git. Schema import, ER
diagrams, rule-based design, unit tests, and most documentation workflows run offline.
Atlas import, full pipeline runs, and feedback persistence require `MONGODB_URI` and
`CSV_TO_ATLAS_PATH`.

If Node.js was upgraded after dependencies were installed, rebuild native packages:

```bash
npm rebuild better-sqlite3
```

## Quick Start

```bash
git clone https://github.com/7erry/hvyMETL.git
cd hvyMETL
npm install
npm run build
cp .env.example .env
```

Start the Migration Studio web UI:

```bash
npm run dev:ui
```

Then open **http://localhost:3847**.

To just run the UI locally, `.env` can be empty. `npm run dev:ui` does not need `MONGODB_URI`, `CSV_TO_ATLAS_PATH`, or `MONGODB_MODEL_KEY`. Add `MONGODB_URI` and `CSV_TO_ATLAS_PATH` when you import into Atlas. Add `MONGODB_MODEL_KEY` when you want hybrid RAG instead of offline BM25.

| Variable | Required for | Description |
| --- | --- | --- |
| `CSV_TO_ATLAS_PATH` | ETL, import, `run-all-examples` | Path to [csvToAtlas](https://github.com/7erry/csvToAtlas) clone |
| `MONGODB_URI` | Atlas import, ML feedback loop | Cluster connection string; persists `hvymetl_*` metadata when set |
| `MONGODB_MODEL_KEY` | Hybrid RAG + ML reranker (optional) | MongoDB Model Key; BM25 + Voyage 4 + RRF + [rerank-2.5](https://docs.voyageai.com/reference/reranker-api) |
| `OPENAI_API_KEY` | Vector-only RAG (optional) | Used only when Model Key is unset |
| `HVYMETL_SCHEDULE_REFLECTION` | ML feedback loop (optional) | Set to `1` to auto-schedule post-migration reflection (CLI ML design) |
| `HVYMETL_ATLAS_STUB_MODE` | ML local testing (optional) | `healthy` or `degraded` stub Atlas metrics |
| `HVYMETL_MEMORY_DB` | ML memory + pipeline archive (optional) | Database for `hvymetl_migration_logs`, `hvymetl_lessons_learned`, `hvymetl_pipeline_executions` (default: `hvymetl_memory`) |
| `HVYMETL_CSV_SOURCE` | Web UI full pipeline (optional) | Default directory of per-table CSV exports |
| `AUTH0_ISSUER_BASE_URL` | Hosted Studio auth (optional) | Auth0 tenant URL for JWT validation |
| `AUTH0_AUDIENCE` | Hosted Studio auth (optional) | Auth0 API audience |
| `AUTH0_SPA_CLIENT_ID` | Hosted Studio auth (optional) | Auth0 SPA client ID (exposed via `/api/auth/config` for the web UI) |
| `AUTH0_ROLES_CLAIM` | Hosted Studio auth (optional) | JWT roles claim (default `https://hvymetl.studio/roles`) |
| `HVYMETL_AUTH_DISABLED` | Local dev (optional) | Set to `1` to skip JWT middleware |

## Web UI (optional)

MongoDB-branded **Migration Studio** for visual ER diagrams, instant DDL import,
templates (Laravel, Django, Twitter, …), and **Run Full Pipeline** — ML-enhanced
design, CSV shaping with embedded arrays, csvToAtlas import, and automatic
persistence of each run to MongoDB (`hvymetl_pipeline_executions`). The CLI
remains fully available.

Developer **Embed Overrides** let teams provide DDL-only design intent before CSV or
live stats are available: enter max child cardinality for FK relationships or
explicitly force linked tables to embed into one collection. The same override map is
honored by design, explain, export, and full pipeline APIs.

```bash
npm run dev:ui      # http://localhost:3847 (API + Vite hot reload)
npm run start:ui    # production build on http://localhost:3847
npm run desktop     # same server in a desktop window (Rust + Tauri)
```

Local Docker image (nothing from `.env` is copied in):

```bash
docker build -t hvymetl .
docker run --rm -p 3847:3847 hvymetl
curl -fsS http://localhost:3847/api/health
```

Grove, Mongo, and Auth0 stay optional. Pass them at run time with `-e` or `--env-file`. Mock CSV generation needs Python, which is only in the build stage, not the runtime image.

**Hosted:** [https://hvymetl.studio](https://hvymetl.studio) — Auth0 social login,
role-based access (`admin`, `developer`, `manager`), and
[Terms and Conditions](https://hvymetl.studio/terms). Configure Auth0 env vars as
documented in **[web/README.md](web/README.md)**; local dev works without login when
those vars are unset.

See **[web/README.md](web/README.md)** (screenshots & how-to) and
**[docs/13-web-ui.md](docs/13-web-ui.md)** (API reference, MongoDB persistence).

## Tutorials

Studio tutorials on **Help**. Videos play from GitHub.

| Tutorial | What it shows |
| --- | --- |
| [Intro to DOM](docs/tutorials/00-intro-to-dom.mp4) | Document-model slides, then person, name, address, and geo side by side as SQL and MongoDB |
| [Natural Language to Aggregation Pipeline](docs/tutorials/11-nl-aggregation.mp4) | Ask for top customers by revenue, preview the generated stages, refine with a follow-up, and edit one by hand |
| [From SQL to Atlas in minutes!](docs/tutorials/10-sql-to-atlas.mp4) | PostgreSQL Blog CMS schema, Force embed, export artifacts, the full pipeline, and an Architecture Review |
| [Schemaless Myth & Silent Bugs](docs/tutorials/09-schemaless-myth.mp4) | SQL constraints become $jsonSchema, then application checks and a BSONLog audit |
| [ESR compound indexes](docs/tutorials/08-esr-compound-indexes.mp4) | Order a compound index Equality, Sort, Range, then prove it with explain |
| [ERWin full migration](docs/tutorials/01-erwin-full-migration.mp4) | Import an ERWin diagram, design, export, run the pipeline, verify |
| [Schema Creator](docs/tutorials/02-creator.mp4) | Draw tables and foreign keys |
| [MongoDB shell](docs/tutorials/03-shell.mp4) | In-studio shell |
| [Aggregation builder](docs/tutorials/04-aggregate.mp4) | Aggregation pipeline builder |
| [Visual query](docs/tutorials/05-query.mp4) | Visual query |

Managers and finance stakeholders can use the Manager View to compare migration cost
scenarios before production cutover: Atlas tier sizing, RAM fit, hot vs archived
storage, per-collection retention years, growth projections, and review sign-off for
high-impact design patterns. See **[docs/20-manager.md](docs/20-manager.md)** for the
cost-control workflow and how hvyMETL prevents expensive SQL-to-MongoDB architecture
mistakes.

## Run all examples against Atlas

With `MONGODB_URI` and `CSV_TO_ATLAS_PATH` set in `.env`, one command seeds, designs, extracts, imports, and
validates **all seven example domains** (~50 seconds on a typical connection):

```bash
npm run run-all-examples
```

Each domain imports into an isolated database (`hvymetl_catalog`, `hvymetl_iot`, …)
so collection names never collide. Validation checks document counts against the ETL
manifest, duplicate `_id` absence, `schemaVersion` presence, and bucket integrity
(`sum(count)` in Atlas === source SQL row count).

Full reference: **[docs/11-run-all-examples.md](docs/11-run-all-examples.md)**.

## End-to-end walkthrough

```bash
# 1. Build the seven example SQLite databases (~250k rows, deterministic).
npm run seed-examples

# 2. Design: pick a source and a workload profile (omit --profile for a menu).
npm run hvymetl -- design --source examples/iot/iot.db --profile iot --out out/iot

# 3. Inspect out/iot/design-report.md, then dry-run the ETL (safe gate).
npm run hvymetl -- etl --plan out/iot/migration-plan.json --out out/iot --dry-run

# 4. Full extraction with 8 parallel workers.
npm run hvymetl -- etl --plan out/iot/migration-plan.json --out out/iot

# 5. Import the chunked CSVs into Atlas (idempotent upserts by _id).
npm run import-cli -- out/iot/csv/sensorReadings.chunk0.csv out/iot/csv/sensorReadings.chunk1.csv sensorReadings

# 6. Generate the concurrency-safe repository layer (pick your driver language).
npm run hvymetl -- repogen --plan out/iot/migration-plan.json --out out/iot/repositories --lang node
# --lang: c, cpp, csharp, go, java, kotlin, node, php, python, ruby, rust, scala, swift

# Optional: emit the three RAG-grounded production prompts for LLM/Cursor use.
npm run hvymetl -- prompt --source examples/iot/iot.db --profile iot
```

`out/<name>/etl-manifest.json` lists every produced CSV with the exact import
command per collection.

## Supported SQL dialects

Schema import recognizes the dialects below. **SQLite** has a live file adapter (CLI + file upload).
**MongoDB**, **PostgreSQL**, and **MySQL** can be read from a connection URI when the studio server runs on a machine that can
reach that database. **Oracle** (12.1+) is a Rust-agent live source: `oracle://user:password@host:1521/SERVICE` (`?sid=` or `?schema=`). The hosted studio does not open Oracle itself; the local agent does. A local studio's direct import is still PostgreSQL, MySQL, and MongoDB. On the hosted website, Connect Live Database downloads the agent for that computer and copies a command you paste in a terminal. Other dialects use **DDL paste**. Row data
in the web pipeline still comes from **CSV exports** per table, unless you choose **Read live data**. On the hosted studio that path uses the local Rust agent extract over WSS (same as Live Import); a local studio can also open PostgreSQL/MySQL/MongoDB directly for a capped sample. Rows still load through csvToAtlas or mongoimport.

| Tier | Dialects |
| --- | --- |
| Live file | SQLite |
| Rust agent | Oracle 12.1+ (`oracle://`); also MongoDB, PostgreSQL, MySQL, SQL Server, SQLite |
| DDL paste | PostgreSQL, MySQL, SQL Server, ClickHouse, Oracle (DDL paste and the Rust agent), Db2, CockroachDB, Aurora (PG/MySQL), Spanner |

Full matrix, parser limits, and examples: **[docs/18-sql-dialects.md](docs/18-sql-dialects.md)**.

## The example domains

| Database | Default profile | What it exercises |
| --- | --- | --- |
| `examples/catalog/catalog.db` | `catalog` (95:5) | Attribute (EAV), Subset + Outlier reviews, Extended Reference, Tree, Archive |
| `examples/cms/cms.db` | `cms` (90:10) | Polymorphic blocks, Tree pages, Outlier, embeds; Single Collection with `--profile mobile` |
| `examples/iot/iot.db` | `iot` (10:90) | Native time series (60k readings), Computed counters, embed/reference |
| `examples/mobile/mobile.db` | `mobile` (80:20) | Bucket events, Extended Reference, Computed |
| `examples/personalization/personalization.db` | `personalization` (70:30) | Attribute traits, Computed; Single Collection with `--profile mobile` |
| `examples/analytics/analytics.db` | `realtime-analytics` (30:70) | Bucket firehose, rollup-shaped pre-allocation demo, Computed |
| `examples/singleview/singleview.db` | `single-view` (85:15) | Customer-360 embed fan-in, Extended Reference on orders |
| `examples/ledger/ledger.sql` | `ledger` (50:50) | PostgreSQL double-entry ledger, CoA tree, journal line embeds, audit trail |

Each seeded domain lives under `examples/<domain>/` with `<domain>.sql`,
`<domain>_generator.py`, and a pre-arranged **`hvymetl-diagram-*.json`** ER export
for Migration Studio. SQLite databases are built with `npm run seed-examples`;
per-table CSVs are generated locally (not in git) with e.g.
`cd examples/iot && python iot_generator.py`. Pattern-to-example matrix:
**[examples/README.md](examples/README.md)** and **[docs/10-examples.md](docs/10-examples.md)**.

Any profile can be applied to any source: `--profile ledger` against `catalog.db`
produces a reference-first plan with `w: "majority"` durability.

## Workload profiles

Run `npm run hvymetl -- profiles` to see all eight presets with their telemetry,
preferred patterns, write concern, and pool settings. Custom telemetry:

```bash
npm run hvymetl -- design --source my.db --custom --read-write 20:80 --rpm 250000 --growth 1TB/week --critical
```

## Concurrency-safety guarantees

- **Non-overlapping range splits**: workers extract half-open `[start, end)` key
  ranges; no row is read twice, none missed.
- **Window-aligned time splits**: bucket chunk boundaries snap to whole windows, so
  no two workers can produce partial versions of the same bucket document.
- **Deterministic `_id`**: derived from SQL primary keys (`pk` or `pk1|pk2` or
  `groupKey|windowStart`), making every import an idempotent `replaceOne` upsert.
- **Atomic repositories**: generated code uses `$inc`, `$push`+`$slice`+`$position`,
  and `$setOnInsert` upserts exclusively; read-modify-write loops do not exist.

## Tests

```bash
npm test                              # unit tests (offline)
npm run validate-hybrid-rag           # live hybrid RAG check (needs MONGODB_MODEL_KEY)
npm run validate-csv-to-atlas         # verify CSV_TO_ATLAS_PATH + csvToAtlas smoke test
npm run run-all-examples              # full pipeline + Atlas validation (needs MONGODB_URI)
```

Unit tests cover the pattern selector, range splitter, CSV shaper, RRF fusion,
Model API base URL routing, ML reranker/critic, Voyage rerank client, and the
lessons-learned feedback loop. Hybrid RAG validation calls the live Model API when a
key is configured — see [docs/12-validate-hybrid-rag.md](docs/12-validate-hybrid-rag.md).
ML engine details: [docs/17-ml-engine.md](docs/17-ml-engine.md).

## csvToAtlas CLI reference

hvyMETL wraps the external [csvToAtlas](https://github.com/7erry/csvToAtlas) tool:

```bash
npm run import-cli -- <file.csv...> [collection] [flags]
```

See the [csvToAtlas README](https://github.com/7erry/csvToAtlas) for `--analyze`, `--join`, `--embed`, `--drop`, and column naming rules. hvyMETL adds `--db <name>` (sets `MONGODB_DB` for the external CLI).

Files sharing identical headers are treated as partitions of one dataset (the
parallel ETL's chunk output) and upserted concurrently-safely by `_id`.

## Documentation

Per-module reference, including the map from each automated pattern to MongoDB's [Building with Patterns series](https://www.mongodb.com/company/blog/building-with-patterns-a-summary): **[docs/README.md](docs/README.md)**.

| Document | Covers |
| --- | --- |
| [docs/01-cli.md](docs/01-cli.md) | `hvymetl` CLI and profile selection |
| [docs/02-profiles.md](docs/02-profiles.md) | Workload profiles, write concern, pool tuning |
| [docs/03-knowledge-rag.md](docs/03-knowledge-rag.md) | Pattern knowledge base, BM25 / hybrid RRF, prompts |
| [docs/04-adapters.md](docs/04-adapters.md) | SQL source adapter and SQLite |
| [docs/05-design-engine.md](docs/05-design-engine.md) | Pattern decisions and `migration-plan.json` |
| [docs/06-etl.md](docs/06-etl.md) | Parallel extraction, range splits, CSV shaping |
| [docs/07-import-cli.md](docs/07-import-cli.md) | csvToAtlas import |
| [docs/08-repogen.md](docs/08-repogen.md) | Generated repositories (13 languages) |
| [docs/09-utilities.md](docs/09-utilities.md) | CSV dialect, ids, naming, DDL parser |
| [docs/10-examples.md](docs/10-examples.md) | Example SQL domains and the seeder |
| [docs/11-run-all-examples.md](docs/11-run-all-examples.md) | End-to-end Atlas run of every example |
| [docs/12-validate-hybrid-rag.md](docs/12-validate-hybrid-rag.md) | Live Model Key + hybrid RAG check |
| [docs/13-web-ui.md](docs/13-web-ui.md) | Migration Studio API and persistence |
| [docs/14-validate-csv-to-atlas.md](docs/14-validate-csv-to-atlas.md) | `CSV_TO_ATLAS_PATH` validation |
| [docs/15-migration-artifacts.md](docs/15-migration-artifacts.md) | Plan, report, prompts, repositories |
| [docs/16-pipeline-steps.md](docs/16-pipeline-steps.md) | All six pipeline stages |
| [docs/17-ml-engine.md](docs/17-ml-engine.md) | Reranker, critic, lessons-learned loop |
| [docs/18-sql-dialects.md](docs/18-sql-dialects.md) | Supported SQL dialects |
| [docs/19-llm-and-models.md](docs/19-llm-and-models.md) | Embeddings, rerankers, and what is not a chat LLM |
| [docs/19-json-schema-import.md](docs/19-json-schema-import.md) | JSON Schema as a schema source |
| [docs/20-agent-copilot.md](docs/20-agent-copilot.md) | Copilot workflow and architecture review |
| [docs/20-agent-copilot-mongodb-inspect.md](docs/20-agent-copilot-mongodb-inspect.md) | Copilot MongoDB inspect |
| [docs/20-manager.md](docs/20-manager.md) | Manager view, cost, retention |
| [docs/20-dynamodb-gsi-mongodb-migration.md](docs/20-dynamodb-gsi-mongodb-migration.md) | DynamoDB GSI to MongoDB indexes |
| [docs/21-sizing-assistant.md](docs/21-sizing-assistant.md) | Atlas sizing assistant |
| [docs/21-atlas-logs.md](docs/21-atlas-logs.md) | Atlas logs in Manager view |
| [docs/22-release-4.0-roadmap.md](docs/22-release-4.0-roadmap.md) | Release 4.0 plan |
| [docs/23-atlas-connectivity-architect.md](docs/23-atlas-connectivity-architect.md) | PrivateLink / IAM / IaC prompt |
| [docs/23-high-availability-agent.md](docs/23-high-availability-agent.md) | Multi-region Atlas topology |
| [docs/24-grove-api.md](docs/24-grove-api.md) | Grove LLM gateway |
| [docs/25-copilot-security.md](docs/25-copilot-security.md) | Copilot request guardrails |
| [docs/26-effort-estimate.md](docs/26-effort-estimate.md) | Person-hour estimate |
| [docs/27-agent-10.0-roadmap.md](docs/27-agent-10.0-roadmap.md) | Rust agent roadmap |
| [docs/diagrams.md](docs/diagrams.md) | Workflow and schema diagrams |
| [docs/UIDesignReview.md](docs/UIDesignReview.md) | Studio interaction review |
| [docs/hvymetl-6.0-json-plan.md](docs/hvymetl-6.0-json-plan.md) | MongoDB JSON / NDJSON import plan |

## Contributing

Setup, `npm test`, and pull requests: **[CONTRIBUTING.md](CONTRIBUTING.md)**.

## FAQ

**csvToAtlas fails.** The importer is the separate [csvToAtlas](https://github.com/7erry/csvToAtlas) repo. Clone it, run `npm install && npm run build`, and set `CSV_TO_ATLAS_PATH` to the clone root (the directory that contains `package.json`, not `dist/`). Then run `npm run validate-csv-to-atlas`. A missing variable, a missing `package.json`, or an unbuilt `dist/cli.js` is the usual error. The UI still starts without it. A full pipeline import does not.

**The MongoDB Model Key is not working.** The key is optional. With none set, design stays on lexical BM25 and the report says so. A rejected key fails the hybrid call and falls back to BM25 (`Hybrid retrieval failed … falling back to lexical BM25`). Atlas Model keys start with `al-` and call `https://ai.mongodb.com/v1`. Voyage platform keys start with `pa-` and call `https://api.voyageai.com/v1`. Check a live key with `npm run validate-hybrid-rag`.

## License

Copyright (c) 2026 Terry Walters. Licensed under the
[Business Source License 1.1](LICENSE) (BUSL-1.1). Non-production and internal evaluation use is permitted under the
Additional Use Grant.
