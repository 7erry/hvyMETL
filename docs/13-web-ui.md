# 13 — Web UI (Migration Studio)

Sources: [`web/README.md`](../web/README.md), [`web/`](../web/), [`src/server/index.ts`](../src/server/index.ts)

## 1. High-Level Summary

The **hvyMETL Migration Studio** is an optional MongoDB-branded web interface for
visual schema design and AI-powered migration export. The CLI remains fully
available — every UI action maps to the same design engine, RAG layer, and export
artifacts as `npm run hvymetl`.

## 2. Running the UI

| Command | Purpose |
| --- | --- |
| `npm run dev:ui` | Single server on `:3847` — API + Vite hot reload |
| `npm run start:ui` | Production build served from `:3847` |
| `npm run build:ui` | Build API + static web assets only |

Open **http://localhost:3847** (dev and production). Swagger UI: **http://localhost:3847/api/docs** (hosted: [hvymetl.studio/api/docs](https://hvymetl.studio/api/docs) — sign in, then same-tab Swagger; platform API spec until you run design).

Environment: `.env` is loaded by the API server (`MONGODB_MODEL_KEY` for hybrid RAG
exports, same as CLI).

**Hosted authentication** (https://hvymetl.studio): Auth0 with refresh tokens. If renewal
fails (missing refresh token, cleared storage), the UI shows **Session expired — please sign
in again** with a **Sign in again** action instead of raw Auth0 errors. See
[`web/README.md` — Auth0 setup](../web/README.md#auth0-setup-hosted-studio) for roles,
refresh-token rotation, and troubleshooting.

## 3. Features

### Current UI Screenshots

![Start with schema import modal](../web/docs/screenshots/schema-import-modal.png)

The dialog has two paths: **Import Schema (DDL/File)** and **Connect Live Database**. Try with a sample schema sits above those tabs. The dialect is a dropdown on the file path, and a schema file can be dropped on the text box. The live path asks for MongoDB, PostgreSQL, MySQL, SQL Server, SQLite, or Oracle and shows a connection-string example for that engine. Oracle 12.1+ is read by the local Rust agent (`oracle://`); the hosted studio does not open Oracle itself. A local studio's direct import is still PostgreSQL, MySQL, and MongoDB. On the hosted site that path downloads the agent for the computer the browser reports, or the computer chosen in the menu, and copies the command to the clipboard.

![Before SQL ER diagram with collapsible developer sidebar](../web/docs/screenshots/before-sql-diagram.png)

![Run Full Pipeline dialog with mock data settings](../web/docs/screenshots/pipeline-mock-data.png)

![Run Full Pipeline progress state](../web/docs/screenshots/pipeline-progress.png)

![After MongoDB target schema and transformation summary](../web/docs/screenshots/after-mongodb-diagram.png)

![Manager dashboard showing migration review and cost projection](../web/docs/screenshots/manager-review-cost.png)

| Feature | UI location | Backend |
| --- | --- | --- |
| **Instant Schema Import** | Sidebar → paste DDL (dialect **auto-detected**; **Supported dialects** hover popover with two-column list) → **Import** replaces the session, **Add** keeps the tables already imported, leaves the dialog open, and clears the box for the next DDL, JSON, or file. Dropping another file after the first adds it. Dropping several text files at once merges them. A repeated SQL table name keeps fields from both pastes. Each added JSON document stays its own table. CSV, SQLite, and images still replace the session. | `POST /api/schema/import-ddl`, then `mergeStructuralModels` |
| **Broad Database Support** | Dialect selector (PostgreSQL, MySQL, SQLite, MSSQL, ClickHouse, Oracle, IBM Db2, CockroachDB, Amazon Aurora, Google Cloud Spanner) | DDL parser; SQLite file upload live |
| **Embed Overrides** | Before view → **Embed Overrides** → enter max child rows per parent and/or check **Force embed** for linked FK relationships when CSV/live stats are unavailable | `cardinalityOverrides` and `forceEmbedOverrides` applied by design, explain, export, and pipeline APIs |
| **Customizable ER Diagrams** | Main canvas (drag tables, zoom, minimap) | React Flow + `SqlStructuralModel` |
| **Sharing** | Export / Import diagram JSON | Client-side + full model in file |
| **Duplicate table** | Canvas header ⧉ or sidebar list | `duplicateTableInModel` |
| **Snap to Grid** | Checkbox; hold **Shift** for free positioning | 20px grid |
| **Templates** | Dropdown → Load template | `GET /api/templates` |
| **Session state** | Auto-saved in `sessionStorage` (schema, layout, artifacts survive refresh) | Client-side |
| **Workload auto-detect** | Profile dropdown updates after schema import (e.g. E-commerce Catalog for product/order schemas) | `inferWorkloadProfile()` on import |
| **Table details** | Click table on canvas or sidebar | Column types, PKs, FKs |
| **AI-Powered DDL Export** | Full-screen artifact editor (editable + per-file download) | `POST /api/export/migration` + prompts |
| **Repository codegen** | Language dropdown + **Generate repositories** (13 MongoDB client drivers) | `GET /api/repogen/languages`, `POST /api/repogen/generate` |
| **Full pipeline** | Header → **Run Full Pipeline** (ML design → shaped CSV import → Atlas persistence) | `GET /api/pipeline/config`, `POST /api/pipeline/run`, `GET /api/pipeline/executions` |
| **Changelog** | Developer rail → saved Shell connection, database, and collection → **Generate from collection**, then edit and **Save** for that collection in this browser | `POST /api/bsonlog/generate`, `POST /api/bsonlog/validate`, `POST /api/bsonlog/parse` |
| **Natural-language aggregation** | Developer rail → **Aggregate** → prompt bar under the toolbar | `POST /api/copilot/aggregation/assist` |

Changelog can generate a BSONLog changelog from a saved connection, database, and collection, then edit and save it per collection in this browser.

Artifact purposes (migration plan, design report, RAG prompts, repository layer):
[15-migration-artifacts.md](15-migration-artifacts.md).

All six pipeline steps (Knowledge + RAG, profiles, design, ETL, import, codegen):
[16-pipeline-steps.md](16-pipeline-steps.md).

### Natural-language aggregation

The prompt bar under the **Aggregate** toolbar turns a plain-language request into a pipeline for the selected connection, database, and collection. **Generate** asks an assistant that reads the schema and tries drafts through the MongoDB MCP server. The generated stages replace those in the builder, a one-line explanation lists the MCP tools used, and the pipeline runs so results appear. Use the stage stepper to inspect each stage in **Preview**.

- **Refine** sends a follow-up together with the pipeline currently in the builder, so manual edits carry over.
- **Undo** restores the stages from before the last assistant change. **New** clears the conversation and starts over.
- Simple `$match` filters open in **Form** mode. All other stages open in **JSON** mode. Switching between the two keeps your edits, and **Form** is disabled when a filter is too complex for it.
- Dates and ObjectIds use Extended JSON (`{"$date": "…"}`, `{"$oid": "…"}`). The builder runs pipelines through `EJSON.parse`, so these become real BSON values.
- Changing the connection, database, or collection discards the conversation and any pending response.
- The bar is disabled, with the reason shown, when Grove or the MongoDB MCP server is unavailable. Manual building still works.

Generated pipelines are read-only. See [20-agent-copilot-mongodb-inspect.md](20-agent-copilot-mongodb-inspect.md#aggregation-assistant) for the guardrails.

## 4. API Reference

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | `{ ok, name, version }` |
| `GET` | `/api/profiles` | — | Workload presets |
| `POST` | `/api/profiles/infer` | `{ model }` | Infer workload profile from table names and relationships |
| `GET` | `/api/dialects` | — | Supported database labels |
| `GET` | `/api/templates` | — | Template DDL + parsed model |
| `POST` | `/api/schema/import-ddl` | `{ ddl, dialect }` | `{ model }` |
| `GET` | `/api/schema/builtin-examples` | — | `{ examples, examplesDir, source }` |
| `POST` | `/api/schema/import-builtin-example` | `{ exampleId }` | `{ model, ddl, dialect, suggestedProfileId, inferred }` |
| `POST` | `/api/schema/import-sqlite` | `multipart database` | `{ model, ddl, sourcePath }` |
| `POST` | `/api/schema/import-live` | `{ uri, database? }` | `{ model, ddl, dialect, inferred }` from MongoDB, PostgreSQL, or MySQL. Refused on the hosted studio. Oracle is agent-only. |
| `POST` | `/api/schema/agent-session` | — | `{ token, expiresAt }` for a 15-minute agent session |
| `GET` | `/api/schema/agent-result` | `token` | `204` until the agent posts, then the same body as import-live |
| `GET` | `/api/agent/v2` | WebSocket `Authorization: Bearer` | Live agent session. The token is not a query parameter. |
| `POST` | `/api/design` | `{ model, profileId, ddl, cardinalityOverrides?, forceEmbedOverrides? }` | `{ plan, designReport, retrievalStrategy }` |
| `POST` | `/api/export/migration` | `{ model, profileId, ddl, cardinalityOverrides?, forceEmbedOverrides? }` | Downloads: plan JSON, design report, RAG prompts |
| `POST` | `/api/export/prompts` | `{ ddl, profileId }` | RAG prompt bundle |
| `GET` | `/api/repogen/languages` | — | Supported client languages (`node`, `python`, `go`, `java`, …) |
| `POST` | `/api/repogen/generate` | `{ planJson, language }` | Typed repositories for the chosen driver |
| `GET` | `/api/pipeline/config` | — | Non-secret pipeline status (Mongo URI, csvToAtlas, source DB) |
| `POST` | `/api/pipeline/run` | `{ model, profileId, ddl, dialect?, csvSourcePath?, liveUri?, liveDatabase?, cardinalityOverrides?, forceEmbedOverrides?, mongoUri?, csvToAtlasPath?, targetDb?, drop? }` | ML design + csvToAtlas or mongoimport. `liveUri` reads a capped sample on the local studio. |
| `POST` | `/api/pipeline/run-with-csv` | `multipart csvs` + form fields | Same as run, with uploaded CSV files |
| `GET` | `/api/pipeline/executions?limit=20` | — | Recent pipeline runs from `hvymetl_pipeline_executions` |
| `GET` | `/api/pipeline/executions/:executionId` | — | One run (includes migration plan, design report, csv manifest) |
| `GET` | `/api/reflection-jobs` | — | Tenant scheduled ML reflection jobs |
| `POST` | `/api/reflection-jobs` | `{ name, schedule: hourly\|daily\|weekly, minAgeMs? }` | Create job (starts **stopped**) |
| `POST` | `/api/reflection-jobs/:jobId/start` | — | Start schedule on API server |
| `POST` | `/api/reflection-jobs/:jobId/stop` | — | Pause schedule |
| `DELETE` | `/api/reflection-jobs/:jobId` | — | Destroy job |
| `POST` | `/api/bsonlog/generate` | `{ uri, database, collection }` | `{ text }` YAML from `bsonlog generate`. Temp file only; nothing is written into the repo. |
| `POST` | `/api/bsonlog/validate` | `{ text }` | `{ ok: true }` or `{ error }`. File only; no Mongo write. |
| `POST` | `/api/bsonlog/parse` | `{ text }` | `{ changeSets }` from the changelog text |
| `POST` | `/api/copilot/aggregation/assist` | `{ uri, database, collection, prompt, currentPipeline?, sessionId }` | `{ pipeline, explanation, mcpTools }` |

Manager View → **Configure** → **Lessons learned — scheduled reflection** drives the same API.

## 5. Supported SQL dialects

Full reference: **[18-sql-dialects.md](18-sql-dialects.md)** (live vs DDL paste, ETL
paths, limitations, Oracle examples).

Dialect definitions live in [`src/dialects.ts`](../src/dialects.ts). The UI loads them
from `GET /api/dialects`. Only **SQLite** has a live file adapter on the studio process.
The Rust agent also reads PostgreSQL, MySQL, SQL Server, SQLite, MongoDB, and Oracle 12.1+.
The hosted studio does not open Oracle; the local agent does. Local studio direct import
is still PostgreSQL, MySQL, and MongoDB. Every dialect can still use the shared DDL parser
([`src/utilities/ddlParser.ts`](../src/utilities/ddlParser.ts)) via **Import Query**
(paste `CREATE TABLE` scripts).

| Dialect ID | Label | Import mode | Notes |
| --- | --- | --- | --- |
| `sqlite` | SQLite | File upload **or** DDL paste | Live introspection via `better-sqlite3` |
| `postgresql` | PostgreSQL | URI **or** DDL paste | Live `information_schema` read, or standard `CREATE TABLE` |
| `mysql` | MySQL | URI **or** DDL paste | Live `information_schema` read, or backtick-quoted identifiers |
| `mssql` | Microsoft SQL Server | DDL paste | T-SQL `CREATE TABLE` |
| `sybase` | SAP ASE (Sybase) | DDL paste | T-SQL-like DDL; `IDENTITY`, `dbo.` prefixes, `database..table` shorthand |
| `clickhouse` | ClickHouse | DDL paste | Column-oriented DDL subset |
| `oracle` | Oracle | URI **or** DDL paste | Rust agent `oracle://` (12.1+). DDL paste still accepts `VARCHAR2`, `NUMBER`, identity columns |
| `db2` | IBM Db2 | DDL paste | Schema-qualified names (`"SALES"."ORDERS"`), quoted FK references |
| `cockroachdb` | CockroachDB | DDL paste | PostgreSQL-compatible; `IF NOT EXISTS`, `INT8`, `UUID` |
| `aurora-postgresql` | Amazon Aurora (PostgreSQL) | DDL paste | Same parser rules as PostgreSQL |
| `aurora-mysql` | Amazon Aurora (MySQL) | DDL paste | Same parser rules as MySQL |
| `spanner` | Google Cloud Spanner | DDL paste | Trailing `PRIMARY KEY (…)`, `INTERLEAVE IN PARENT`, `INT64` / `STRING` / `BYTES` types |
| `mariadb` | MariaDB | DDL paste | MySQL-compatible; `AUTO_INCREMENT`, inline FKs |
| `yugabyte` | YugabyteDB | DDL paste | PostgreSQL-compatible; `UUID`, inline `REFERENCES` |
| `redshift` | Amazon Redshift | DDL paste | PostgreSQL-compatible; `IDENTITY`, `BIGINT` |
| `snowflake` | Snowflake | DDL paste | `AUTOINCREMENT`, `VARIANT`, `NUMBER` |
| `bigquery` | Google BigQuery | DDL paste | Backtick-qualified names, trailing `PRIMARY KEY`, `INT64` / `STRING` |
| `databricks` | Databricks SQL / Spark SQL | DDL paste | `USING DELTA`, table-level FK constraints (alias: `spark-sql`) |
| `singlestore` | SingleStore (MemSQL) | DDL paste | MySQL-compatible (alias: `memsql`) |
| `sap-hana` | SAP HANA | DDL paste | `NVARCHAR`, identity columns, table-level FKs |
| `teradata` | Teradata | DDL paste | `CREATE MULTISET TABLE`, table-level PK/FK |
| `firebird` | Firebird | DDL paste | Inline `REFERENCES`, integer PKs |

Unknown dialect ids on `POST /api/schema/import-ddl` return **400** with the list of
supported ids from `GET /api/dialects`.

The dialect selector sets the `source` label on the structural model (e.g.
`ddl:db2`) and helps you pick the right DDL syntax when pasting; parsing is shared
across dialects with targeted handling for qualified names, quoted FK targets, and
Spanner-style primary keys.

### Developer embed overrides

DDL-only imports do not know row counts or relationship fan-out, so every relationship
starts with `maxChildrenPerParent: 0` and `isBounded: false`. If a developer already
knows a relationship is bounded, use **Before → Embed Overrides** to enter a max child
count for that FK, for example:

```text
locations -> company_assets (location_id) = 5
```

The UI sends this as a `cardinalityOverrides` object keyed by
`parent::child::fkColumn`:

```json
{
  "locations::company_assets::location_id": 5
}
```

Values from `1` through `5000` are treated as bounded developer intent and can force
full embedding for that relationship. Values above `5000` remain unbounded, so design
falls back to subset/reference behavior.

When only a max is provided, hvyMETL **estimates** min (1), avg (~max/2), p95, and p99
(= max) so Architecture Review §2 can size documents without "Unavailable" columns.
**Measured** min/avg/p95/p99/max come from CSV exports or SQLite `.db` introspection
and are persisted into the session model after **Refresh design** with CSVs attached.

If the developer wants a linked child table folded into the parent collection without
providing a max cardinality, check **Force embed** for that FK. Unchecking **Force embed**
keeps the child as a separate collection (`forceEmbed: false`) even when the planner
would otherwise embed it by default. The UI sends a
`forceEmbedOverrides` object using the same `parent::child::fkColumn` key:

```json
{
  "locations::company_assets::location_id": true,
  "customers::customer_addresses::customer_id": false
}
```

Force embed intentionally bypasses normal workload/cardinality heuristics for that
linked relationship and drops the standalone child collection. A `false` value
explicitly prevents embedding for that FK. It is scoped to FK
relationships discovered in the schema; unrelated tables cannot be forced into one
collection through this control. Changing overrides clears the old migration plan and
returns to the Before view so the next **Refresh design** run cannot reuse a stale
After-view result.

Overrides are honored by `/api/design`, `/api/design/with-csv`, `/api/design/explain`,
`/api/export/migration`, and the full pipeline. CSV exports or SQLite introspection
remain the preferred production path because they measure row counts and actual
fan-out instead of relying on developer estimates.

**Limitations:** the parser extracts tables, columns, primary keys, and foreign keys
for ER diagrams and design — it does not execute DDL, infer row counts, or model
Spanner interleaving as parent-child embed rules (interleaved tables appear as
separate nodes with FK-like relationships when declared).

## 6. Diagram export format

```json
{
  "version": 1,
  "name": "ddl:postgresql",
  "dialect": "postgresql",
  "ddl": "CREATE TABLE …",
  "model": { "tables": [], "relationships": [] },
  "positions": { "users": { "x": 40, "y": 40 } },
  "exportedAt": "2026-06-11T…"
}
```

### Bundled example diagrams

Every folder under [`examples/`](../examples/) includes a checked-in diagram export
you can load immediately:

| Path | Domain |
| --- | --- |
| `examples/analytics/hvymetl-diagram-Analytics.json` | Real-time analytics |
| `examples/catalog/hvymetl-diagram-Catalog.json` | E-commerce catalog |
| `examples/cms/hvymetl-diagram-CMS.json` | Content management |
| `examples/iot/hvymetl-diagram-IOT.json` | IoT telemetry |
| `examples/mobile/hvymetl-diagram-Mobile.json` | Mobile backend |
| `examples/personalization/hvymetl-diagram-Personalization.json` | Personalization |
| `examples/singleview/hvymetl-diagram-SingleView.json` | Single customer view |
| `examples/oracle/hvymetl-diagram-Oracle.json` | Oracle multi-domain bundle |

Sidebar → **Import diagram JSON** → pick the file. Full reference:
[10-examples.md § Migration Studio diagram exports](10-examples.md#migration-studio-diagram-exports).

## 7. MongoDB branding

The UI uses the official **LeafyGreen** palette (`#001E2B`, `#00ED64`, `#00684A`,
`#E3FCF7`) per [mongodb.design](https://www.mongodb.design/foundations/palette).

## 8. Repository codegen (13 languages)

After **AI Migration Export**, the artifact view shows a **Repository language**
dropdown and **Generate repositories** button. Pick any MongoDB officially supported
client driver; generated files open as read-only tabs (connection module, index
bootstrap, one repository per collection).

![Repository language picker in Migration Studio](../web/docs/screenshots/repository-language-picker.png)

| Language | `--lang` id | Driver |
| --- | --- | --- |
| Node.js (TypeScript) | `node` | `mongodb` |
| Python | `python` | `pymongo` |
| Go | `go` | `mongo-go-driver` |
| Java | `java` | `mongodb-driver-sync` |
| Kotlin | `kotlin` | `mongodb-driver-sync` |
| C# | `csharp` | `MongoDB.Driver` |
| Ruby | `ruby` | `mongo` gem |
| PHP | `php` | `mongodb/mongodb` |
| Rust | `rust` | `mongodb` crate |
| Scala | `scala` | `mongodb-scala` |
| Swift | `swift` | `MongoSwift` |
| C | `c` | `libmongoc` |
| C++ | `cpp` | `mongocxx` |

CLI equivalent: `npm run hvymetl -- repogen --plan … --out … --lang python`. Full
reference: [08-repogen.md](08-repogen.md). Screenshots: [web/README.md § Screenshots](../web/README.md#screenshots).

## 9. CLI parity

Design and export are available in the UI. The **Run Full Pipeline** action runs
**ML-enhanced design** → **CSV shaping** → **csvToAtlas import** when `MONGODB_URI`,
`CSV_TO_ATLAS_PATH`, and CSV exports (`HVYMETL_CSV_SOURCE` or upload) are configured.
Works with any schema import dialect — export row data from your source database as
CSV files named after each table (e.g. `orders.csv`, `order_items.csv`).

Implementation: [`src/server/runPipeline.ts`](../src/server/runPipeline.ts).

### What the web pipeline does

| Stage | Behavior |
| --- | --- |
| **CSV enrichment** | Row counts and FK cardinality measured from CSV exports before design ([`csvModelEnrichment.ts`](../src/utilities/csvModelEnrichment.ts)) |
| **ML design** | `designFromModelWithMlEngine` — reranker, critic, lessons-learned RAG, migration logs ([`pipelinePatch.ts`](../src/ml_engine/pipelinePatch.ts)) |
| **CSV shaping** | Embeds, extended references, and computed counters merged into `out/ui-pipeline/csv-shaped/*.csv` ([`csvShaper.ts`](../src/utilities/csvShaper.ts)) |
| **Import** | Shaped (or flat) CSVs imported via csvToAtlas into `targetDb` |
| **Feedback loop** | Per-collection decisions logged; post-import reflection upserts lessons when metrics breach thresholds |
| **Execution archive** | Full run persisted to MongoDB (see §10) |

Disk artifacts are still written under `out/ui-pipeline/`:

| File | Role |
| --- | --- |
| `migration-plan.json` | Pattern-driven collection plan |
| `design-report.md` | Human-readable design report (includes ML trace) |
| `csv-import-manifest.json` | Collection → CSV file mapping used for import |
| `csv-shaped/*.csv` | Pattern-compliant import files (embedded `field[]` JSON columns) |
| `feedback-manifest.json` | `executionId`, memory DB, migration log IDs |

All pipeline stages remain available without the UI:

```bash
npm run hvymetl -- design --source examples/iot/iot.db --profile iot --out out/iot
npm run hvymetl -- etl --plan out/iot/migration-plan.json --out out/iot
npm run import-cli -- out/iot/csv/*.csv collectionName
```

## 10. MongoDB persistence (pipeline runs & ML memory)

When `MONGODB_URI` is set, each **Run Full Pipeline** execution is archived in Atlas
alongside the ML feedback loop. This is separate from the **import target database**
(`targetDb` / `MONGODB_DB` on the csvToAtlas import) unless you configure otherwise.

### Memory database

| Variable | Default | Purpose |
| --- | --- | --- |
| `HVYMETL_MEMORY_DB` | — | Preferred database for all `hvymetl_*` metadata collections |
| (fallback) | `hvymetl_memory` | Used when `HVYMETL_MEMORY_DB` is unset |

Set `HVYMETL_MEMORY_DB=hvymetl_memory` in `.env` to keep migration metadata separate
from application data in `MONGODB_DB`.

### Collections

| Collection | Written when | Contents |
| --- | --- | --- |
| `hvymetl_pipeline_executions` | Every pipeline run | `migrationPlan`, `designReport`, `csvImportManifest`, imports, errors, timestamps |
| `hvymetl_migration_logs` | ML design phase | Per-collection decisions, telemetry, critic predictions |
| `hvymetl_lessons_learned` | Post-import reflection (on metric breach) | Semantic failure lessons with optional embeddings |

### Pipeline execution document

Each run gets a unique `executionId` (returned in the API response as `execution`):

```json
{
  "executionId": "…",
  "completedAt": "2026-06-12T…",
  "ok": true,
  "profileId": "catalog",
  "targetDb": "oracle_migration",
  "memoryDb": "hvymetl_memory",
  "migrationPlan": { },
  "designReport": "# Migration Design Report (ML-Enhanced)\n…",
  "csvImportManifest": {
    "csvSource": "/path/to/csv",
    "schemaDialect": "oracle",
    "collections": [{ "name": "orders", "files": ["…/csv-shaped/orders.csv"] }]
  },
  "imports": [{ "collection": "orders", "ok": true, "insertedCount": 3500 }],
  "migrationLogIds": ["ddl:oracle:orders-…"],
  "reflectionScheduled": true
}
```

Retrieve runs:

```bash
curl "http://localhost:3847/api/pipeline/executions?limit=10"
curl "http://localhost:3847/api/pipeline/executions/<executionId>"
```

Deep dive on lessons learned and reflection: [17-ml-engine.md](17-ml-engine.md).
