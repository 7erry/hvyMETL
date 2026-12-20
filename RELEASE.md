## hvyMETL 11.1.20

**Pre-launch fixes** — Terms page updated to accurately reflect the BSL 1.1 source-available license. Replaced MongoDB leaf favicon with an original hvyMETL icon. Fixed CI release-notes test that was hardcoded to expect a specific version. Removed the out-of-date `whatdoesllmthinkofthisproject.md` document. All 1048 unit tests pass. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.19

**Full embeds drop the child id** — A table that is fully absorbed into a parent collection no longer keeps its surrogate `id` or `{table}_id` inside the embedded document. Subset embeds still keep that id so they match the overflow collection. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.18

**Landing After image** — customer addresses embed into customers (country stays nested on each address), so the After landing image is 3 collections. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.17

**Landing After image** — The After · MongoDB landing screenshot is the embedded result of the Before 9-table e-commerce schema. Embed overrides fold those tables into 4 collections: customers, customerAddresses, orders, and products. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.16

**Landing screenshots** — The before, after, artifacts, and pipeline images on the public landing page load from the studio instead of GitHub, so the page content policy no longer blocks them. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.15

**Public launch readiness** — Added public landing page for unauthenticated users explaining hvyMETL before sign-in. GitHub Actions CI/CD workflows for automated builds, tests, and tag-triggered releases. All 1042 unit tests pass. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.14

**Header** — BSONic and BSONLog logos sit next to the hvyMETL logo and link to their GitHub repos. The header bar stays the same height. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.13

**JSON import** — Each added JSON is its own document. When the name is missing, it comes from the first named ID field (`assetId` → `asset`), not one shared `documents` table. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.12

**Add schema** — Add keeps the import dialog open and clears the box for the next DDL or JSON. The tables already added stay in the session. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.11

**Schema import** — **Import** replaces the session. **Add** keeps the tables already imported and appends the next DDL, JSON, or file. Dropping another file adds it. Dropping several text files at once merges them. A repeated table name is replaced. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.10

**MongoDB JSON import** — A mongosh paste with `//` comments and `ISODate("...")` imports as one collection. Nested objects stay nested. Reload the studio after this deploy. Agent downloads stay on `v11.1.9`.

---

## hvyMETL 11.1.9

**Agent auth** — The live agent sends `Authorization: Bearer` on the WebSocket. `?token=` and `--http` are gone. Binaries from `v11.1.8` and earlier fail until replaced. Studio downloads `v11.1.9`. Assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**.

**Studio** — Mongosh refuses private-network and cloud-metadata hosts. Copilot stores the chat on the server and asks before a mutating tool runs. Public health returns `{ ok, name, version }`.

**Databases** — A database is owned by the Auth0 subject hash. A display name, nickname, or email no longer counts as an owner.

---

## hvyMETL 11.1.8

**Saved connections** — A saved connection follows the URI scheme. A mysql:// URI sets Engine to MySQL and the command scheme is mysql://. A URI without a scheme keeps the stored engine.

**Live command** — The live command shows a real agent token instead of `<token>`. Add data source mints one agent session when the platform is known. Copy reuses that same session. Engine and URI edits rebuild the command around that token.

**PostgreSQL connect** — A brief connection refusal is retried. A port that stays closed still says nothing is listening.

Studio downloads `v11.1.8`.

---

## hvyMETL 11.1.7

**Live extract** — The live pipeline no longer requires a CSV upload. A failed or idle extract re-enables Start agent. The agent says when the port is actually closed versus when the URI must be percent-encoded. The pipeline command encodes `= { } ^ ,` in the user and password. Studio downloads `v11.1.7`.

---

## hvyMETL 11.1.6

**PostgreSQL password** — When the database asks for a password and the URI has none, the agent says so instead of `invalid configuration`. Use `postgresql://USER:PASSWORD@127.0.0.1:5432/database`. Studio downloads `v11.1.6`.

---

## hvyMETL 11.1.5

**macOS agent launch** — The macOS agent no longer aborts at startup with `duplicate linked dylib CoreFoundation`. Studio live-import and Read live data download `v11.1.5`. Assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**.

---

## hvyMETL 11.1.4

**Live pipeline copy** — Run Full Pipeline → Read live data puts the copy button on the right of the agent command, the same control as Schema Import → Live. Reload the pipeline panel after this deploy.

---

## hvyMETL 11.1.3

**Live pipeline command** — Run Full Pipeline → Read live data fills `--token` with the agent session token. The page waits on that same token. Reload the pipeline panel after this deploy.

---

## hvyMETL 11.1.2

**Schema Creator rows** — Column rows are one line tall, and the name field keeps the width the type menu was using. Names such as `rolled_back_at` and `minimum_detectable_effect` stay visible. Reload Creator after this deploy.

---

## hvyMETL 11.1.1

**Visual Query** — The Query screen follows the Compass layout: collection tabs, a connection / database / collection breadcrumb, and syntax-highlighted Query, Sort, Projection, Limit, and Skip lines. The Query Builder sits on the right and can be dragged wider. Filter rows are field, operator, type, and value. Result Key, Value, and Type cells use the same type colors as the ER cards. Reload Query after this deploy.

---

## hvyMETL 11.1.0

**Oracle agent** — The Rust agent connects to Oracle 12.1 or later with `oracle://user:password@host:1521/SERVICE` (`?sid=` or `?schema=`). It copies that account's tables and rows and refuses Oracle-maintained accounts (SYS, SYSTEM, and the other built-in schemas). No Oracle Instant Client. Download assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**. Studio live-import one-liner points at `v11.1.0`.

**ER type colors** — SQL and MongoDB type names on diagram cards use the JSON highlighter colors (string, number, date, bool, null, objectId/binary, object). A union such as `long | null` colors each side.

---

## hvyMETL 11.0.2

**Example previews** — drawDB gallery cards load the close table cluster instead of a cached copy of the old zoomed-out diagram. Reload the Add data source dialog.

---

## hvyMETL 11.0.1

**Quoted foreign keys** — `ALTER TABLE "videos" ADD FOREIGN KEY("channel_id") REFERENCES "channels"("id")` is now a relationship. drawDB examples such as YouTube no longer report that no foreign keys were found. Reload the example after this deploy.

---

## hvyMETL 11.0.0

**Add data source** — The dialog is one segmented control: Example, Upload, and Live. Upload is a single drop target (file button, DDL / JSON / CSV / SQLite labels, a muted placeholder, and Import schema at the bottom right). Example cards show a close cluster of tables with column names, including Studio schemas, and the dialect dot is that database's mark. Category filters sit on one scrolling row, and the SaaS category is labeled SaaS.

**Example import** — DDL import strips line and block comments before it splits columns, so a comment that contains a comma no longer becomes the column name. Selecting a drawDB example such as A/B testing loads `key` and `subject_type` instead of the comment sentence.

---

## hvyMETL 10.1.15

**Schema Creator = TableNode density** — Creator cards reuse SchemaCanvas `.table-node` classes (node `0.8rem`, header pad `0.5rem 0.75rem`, column `0.75rem`/`line-height 1.35`/`pad 0.2rem 1.1rem`, type `0.68rem`) so editable fields no longer shrink below canvas table text. Keeps hairline row dividers.

---

## hvyMETL 10.1.14

**Schema Creator table cards** — Table name sits in a colored header band (same treatment as SchemaCanvas `accounts`-style nodes), with a clear divider above compact column rows and hairline row separators. Keeps the dense card padding from 10.1.13.

---

## hvyMETL 10.1.13

**Schema Creator layout + densify** — Creator draft, node positions, and viewport persist in session across nav. Initial canvas gaps are wider; table cards use tighter padding to match SchemaCanvas density.

---

## hvyMETL 10.1.12

**Schema Creator dark chrome** — React Flow zoom/fit/lock controls and MiniMap use the same dark backgrounds and light icons as SchemaCanvas (no more white panels on the dark theme).

---

## hvyMETL 10.1.11

**Schema Creator** — Developer canvas that designs tables/FKs and applies them as Before SQL.

---

## hvyMETL 10.1.10

**Read live data via agent** — On the hosted studio, Run pipeline → Read live data starts the same Rust agent WSS extract used by Live Import (start agent → waiting → streaming → ready), then loads staging CSVs into the pipeline. No mock CSV / CREATE TABLE path. Agent extract staging is under the tenant upload tree so path checks pass. Local studio still supports capped direct URI reads.

---

## hvyMETL 10.1.9

**Run pipeline saved connections** — Read live data in the Run pipeline dialog uses the same browser-saved Live Import connections (`hvymetl.liveimport.connections`): pick, add, edit, or delete URI + engine + optional database without retyping.

---

## hvyMETL 10.1.8

**Live Import mock CSV** — Run pipeline no longer fails when live-agent DDL is a comment stub (`// Live PostgreSQL…`). Mock CSV generation falls back to the introspected structural model (same idea as design’s `resolveDesignModel`). Re-run the pipeline; no re-import needed if the model is already on the canvas.

---

## hvyMETL 10.1.7

**Live Import redesign** — Add data source modal matches the polished Live Database layout: segmented Upload/Paste vs Live tabs, Saved + New connections, Form fields / Connection URI toggle, 2-column Engine/Host/Database/Port/User/Password grid, SSL & schema options, local-agent section with OS picker, amber/green/red status dots, and auto-import on agent connect. Agent download URLs use published `v10.1.6` binaries.

---

## hvyMETL 10.1.6

**Postgres agent over Kind port-forward** — TLS handshake `eof` (port-forward dying mid-handshake) retries a few times, maps to `database connection dropped (is kubectl port-forward still running?)`, and adds `sslmode=require` when missing. Keep a Terminal A loop so the forward stays up:

```bash
while true; do
  kubectl port-forward -n postgres-operator --address 127.0.0.1 pod/hippo-instance1-9bc4-0 5432:5432
  sleep 1
done
```

Then run the agent in Terminal B. Studio live-import one-liner points at `v10.1.6`. Download assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**.

---

## hvyMETL 10.1.5

**Agent connection errors** — When Postgres refuses TCP (e.g. Kind `kubectl port-forward` down), the agent no longer prints opaque `error connecting to server`. It maps connection refused, studio TLS trust failures, and WSS HTTP errors to distinct messages. Studio live-import one-liner points at `v10.1.5`. Download assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**.

---

## hvyMETL 10.1.4

**Postgres live FK introspect** — Agent and studio SQL catalog read foreign keys from `pg_constraint` / `pg_attribute` instead of `information_schema.constraint_column_usage`, which returns zero rows for non-owner roles (e.g. dvdrental as hippo). Studio live-import one-liner points at `v10.1.4`. Download assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**.

---

## hvyMETL 10.1.3

**Live database import UX** — Streamlined Live tab: saved multi-engine connections, 1–2–3 checklist, curl|sh (PowerShell) one-liner with live command preview, `$DATABASE_URL` so credentials stay off the browser, Advanced database override, sample-schema footer, and Waiting for agent → Import schema. Binary download is secondary. Download assets (same Wave A agent builds): **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**. Studio live-import one-liner points at `v10.1.3`.

---

## hvyMETL 10.1.2

**Postgres agent TLS** — Connect PostgreSQL with rustls (trust-any-cert, same idea as MSSQL) so Crunchy/PGO and other SSL-required clusters work; `NoTls` failed `pg_hba` with no encryption. Download assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**. Studio live-import copy-command points at `v10.1.2`.

---

## hvyMETL 10.1.1

**Agent TLS** — Install rustls `ring` CryptoProvider at startup so WSS to the studio no longer panics when both `ring` and `aws-lc-rs` are in the dependency tree. Download assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`**.

**Visual Query** — Mongo find builder on the left rail (filter / projection / sort / skip / limit) with live Shell connections and collection field dropdowns.

---

## hvyMETL 10.1.0

**Aggregation Builder** — Shell-style workspace builds and runs aggregations against live saved Shell connections (Compass-style stage palette and visual map).

**Shell collection replicate** — Atlas-safe replicate between saved connections: upsert by `_id`, progress/retry, no free-tier `noTimeout` cursors, same-collection blocked, DB/collection pick lists from the source URI.

**Schema i18n** — Left-pane sizing and transformation chrome follow the studio language picker.

**Studio live import** — Copy-command downloads point at `v10.1.0` agent builds. Release assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`** (rustls TLS — no OpenSSL dependency for cross builds).

---

## hvyMETL 10.0.0

**Multi-engine Rust agent** — Downloadable agent opens an outbound secured WebSocket (`/api/agent/v2`), introspects Wave A databases (MongoDB, PostgreSQL, MySQL/MariaDB, Microsoft SQL Server, SQLite), and streams restartable full-table extracts into studio staging for the pipeline. Locked driver crate versions, docs links, and driver-published server ranges live under **Driver crates and server versions** in [docs/27-agent-10.0-roadmap.md](docs/27-agent-10.0-roadmap.md).

**Studio live import** — Engine picker includes MSSQL and SQLite; copy-command downloads point at `v10.0.0` agent builds. Completed extracts set the pipeline CSV path automatically. Release assets: **`hvymetl-agent-macos-aarch64`**, **`hvymetl-agent-macos-x64`**, **`hvymetl-agent-linux-x64`**, **`hvymetl-agent-windows-x64.exe`** (rustls TLS — no OpenSSL dependency for cross builds).

**HTTP poll agent** — `GET /api/agent/next` + `POST /api/agent/result` remain deprecated for transition (`--http` on the binary); prefer WSS.

**Internationalization** — Studio UI language picker for English, Portuguese, Spanish, Simplified Chinese, and Hindi (`web/src/i18n/`). Nav, auth, consent, schema import (including workflow bar and schema sidebar), and live-agent chrome are translated; Manager/Copilot/Pipeline/Shell deep copy can adopt `t()` keys next.

**Schema import placeholder** — Instant Schema Import textarea uses **Drop/Paste…** (localized).

**Shell collection replicate** — MongoDB Shell toolbar **Replicate collection** picks source/target saved connections, loads source collection names, and runs a batched `find` → `insertMany` script (15-minute mongosh timeout).

---

## hvyMETL 8.0.6

**Pipeline CSV drop** — **Use real CSV data** has a dedicated multi-file drop pad; drops are no longer swallowed by the path field.

**CSV name matching** — Hyphenated exports such as `customers-100.csv` match underscored tables from CSV schema import (`customers_100`).

---

## hvyMETL 8.0.5

**CSV schema import** — Drop or upload one or more `.csv` files on Instant Schema Import; headers become `CREATE TABLE` schemas. Those CSVs prefill **Use real CSV data** for Full Pipeline, and that panel accepts multi-file drag-and-drop.

**Schema import UX** — Import dialect is auto-detected only (dropdown removed). The schema tab is a full drop zone for DDL/JSON/YAML/SQLite/CSV.

**Shell result tabs** — Large `getCollection(…).find()` runs that hit the output cap still open a named collection tab, salvaging complete documents from truncated EJSON.

---

## hvyMETL 8.0.4

**Full-width studio banner** — The header spans above the left nav rail so the hvyMETL logo sits top-left with Database directly under it.

---

## hvyMETL 8.0.3

**Studio sidebar inspectors** — Before SQL: **SQL tables** (and the selected table inspector) sit under **Time Series Overrides**. After MongoDB: the selected collection inspector sits under **MongoDB collections**.

**Schema node field names** — Expanding nested fields widens the collection card so names and types stay on one line instead of wrapping letter-by-letter.

**Atlas max disk chart** — Recommended tier storage caps match Atlas: M50 up to 4 TB; M50–M300 and M400/M600/M700 at 4 TB (starred for M400+).

---

## hvyMETL 8.0.2

**Studio layout** — Left nav puts **Database** above **Schema**. On the After (MongoDB) sidebar, **Transformation Summary** sits under **MongoDB Target Schema**, and the canvas list is titled **MongoDB collections** directly under that summary.

---

## hvyMETL 8.0.1

**Studio chrome** — Developer/Manager, workload profile, and Copilot controls are only on the left nav rail. The header no longer repeats role or custom-workload UI, and the floating Copilot launcher is gone.

---

## hvyMETL 8.0.0

**MongoDB Shell in Studio** — A left-rail **Shell** view runs real `mongosh` against a URI saved in the browser. Connections stay local to the machine; the studio server spawns `mongosh --file` for each Run. The editor has JavaScript highlighting, context-aware autocomplete (collections and sample fields after **Refresh schema**, method signatures, find query operators, aggregation stages), and script library / history / save-load. Results open in closable tabs (named collection tabs for `find` / `getCollection` output, including empty `[]`), with a Key / Value / Type tree, pagination, resizable columns, and a default **50% / 50%** editor–results split.

**Studio nav rail** — Schema, database import, sizing, shell, copilot, roles, and settings sit on a far-left icon rail instead of only in scattered chrome.

**Agent TLS** — The downloadable agent uses the computer’s certificate store when it calls the studio, so hosted `hvymetl.studio` (Cloudflare Gateway) works without bundling extra public roots.

**Live import copy command** — Copy command can include `--server` when needed; **Import live data** always runs the import path instead of only copying.

---

## hvyMETL 7.7.0

**Agent downloads** — Connect Live Database picks the macOS, Windows, or Linux agent when the browser says which computer it is, and offers the other builds in a menu. Copy command puts the full command on the clipboard.

---

## hvyMETL 7.6.0

**Downloadable agent** — Connect Live Database on the hosted site offers a macOS Apple silicon download. Run that file with the command the form prints. The connection string stays on your computer. PostgreSQL and MySQL from the website still use a studio on that computer.

---

## hvyMETL 7.5.0

**Schema import paths** — The schema dialog splits paste/upload and live connect into two tabs. Try with a sample schema sits at the top. The dialect is a dropdown above the text box, and a schema file can be dropped on that box. The live tab shows a connection-string example for MongoDB, PostgreSQL, or MySQL. Progress and errors for that connection show in the form.

---

## hvyMETL 7.4.0

**Live pipeline read** — After a schema is on the canvas, the pipeline can read from the same kind of connection instead of CSV or mock rows. PostgreSQL and MySQL write at most 1,000 rows per table and still load through csvToAtlas. MongoDB JSON samples 50 documents per collection and still loads through mongoimport. The connection string is used for that run and is not saved. The hosted studio refuses the read.

---

## hvyMETL 7.3.0

**Desktop shell** — `npm run desktop` opens the existing studio in a Tauri window at `http://127.0.0.1:3847`. The shell starts `node dist/server/index.js` when that port is free, and leaves an already running studio alone. Rust and a built UI are required. The import path is the same local server as the browser studio.

---

## hvyMETL 7.2.0

**Outbound agent** — On the hosted studio, Import live data does not open a database connection. It shows `npx hvymetl agent --token … --uri …`. That process dials the studio, reads the database on the machine where it runs, and returns the schema. The connection string stays in the command on your computer. A local studio still connects directly.

---

## hvyMETL 7.1.0

**PostgreSQL and MySQL live import** — The same Import live data form accepts a `postgresql://` or `mysql://` URI. The studio server reads `information_schema` into the existing structural model. Row counts are catalog estimates, and relationship sizes stay unknown until CSV or a later pipeline read. Other SQL dialects stay on DDL paste. SQLite stays a file upload.

---

## hvyMETL 7.0.0

**Import live data** — Next to Import schema, the studio can sample a MongoDB database and infer the same structural model as a MongoDB JSON paste. The studio server opens the connection. Up to 50 documents are read from each collection. The hosted website refuses the request, because it cannot reach a database on your computer. Paste, file upload, and SQLite file import are unchanged. Pipeline load still uses CSV or mongoimport.

---

## hvyMETL 6.0.3

**Cookie consent** — The studio asks on the first visit before optional browser storage is used. Strictly necessary storage stays on. Functional, analytics, and marketing stay off until accepted, except a US browser language or time zone, which starts them on so they can be opted out. Global Privacy Control keeps analytics and marketing off. Cookie Preferences in the footer reopens the choice.

---

## hvyMETL 6.0.2

**JSON Schema enum refs** — A `$ref` to a string enum in `$defs`, such as `UserRole` or `PostStatus`, stays a string column. A `$ref` to an object schema, such as a post author pointing at `User`, stays a foreign key.

---

## hvyMETL 6.0.1

**mongoimport for JSON sources** — The full pipeline loads MongoDB JSON, JSON Schema, and DynamoDB with `mongoimport` from [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools). SQL dialects still load through csvToAtlas. JSON Schema and DynamoDB still shape CSV, then write NDJSON. MongoDB JSON writes the documents themselves. Set `MONGOIMPORT_PATH`, or put `mongoimport` on `PATH`. The CLI `etl` command is unchanged.

---

## hvyMETL 6.0.0

**MongoDB JSON input** — Canonical and Relaxed Extended JSON, a JSON array, or NDJSON infer the same structural model SQL already uses. One document shape is one table. A JSON object whose values are arrays of documents becomes one table per array (`authors`, `categories`, `mediaAssets`, `posts`). Nested objects and arrays stay on that table. A field that has two BSON types stays, with `bsonType` `mixed` and the types that were seen. The import panel accepts paste and file upload. When the source dialect is MongoDB JSON, a pasted collection map bulk-writes with `insertMany`, one collection per array. A collection-map file path still loads as one collection. A bad line is counted and the rest continue, unless strict mode is on. SQL sources still load through csvToAtlas.

**JSON Schema collection export** — A draft 2020-12 document whose root properties are arrays of `$ref`s into `$defs` or `definitions` imports as one table per array, using those property names. Nested objects (`dimensions`, `meta`) and arrays (`content`, `tags`) stay columns. `blocks` is not a table, and string refs such as `authorRef` are not foreign keys. That paste is JSON Schema even when the studio dialect is already MongoDB JSON. A Mongo document that only has a `properties` field stays MongoDB JSON.

**Diagram** — MongoDB collection field types are right-aligned, matching Before SQL.

Phased implementation notes: [docs/hvymetl-6.0-json-plan.md](docs/hvymetl-6.0-json-plan.md).

---

## hvyMETL 5.1.39

**After · MongoDB nested embeds** — An embedded child's own embed fields are copied onto the parent item schema, so the After diagram can expand them. For the Sites example, expanding `devices` shows `sensors`, `sensorReadings`, and `deviceAlerts`.

---

## hvyMETL 5.1.38

**Hosted tenant isolation** — Copilot inspect ignores `x-hvymetl-db-prefix`. Each request keeps its own Atlas client, cached by URI. Hosted `?mongoUri=` is ignored, and a request cannot point the server at loopback or a link-local address. A hosted process with no `HVYMETL_DEFAULT_ROLE` grants no role. Copilot rate limits key on the Auth0 user id. New databases use that user-id hash. Pipeline run folders no longer share one directory when two runs start in the same millisecond.

**Studio** — Collection field JSON uses one Shiki block. Canvas double-click uses the diagram library's double-click event. A split canvas stays split after design, import, and pipeline load. CSV design uses the same 10-minute timeout as JSON design.

---

## hvyMETL 5.1.37

**Hosted design hang** — Missing ONNX critic no longer triggers dozens of parallel `onnxruntime-node` loads (Oracle-sized plans). Atlas migration-log writes fail fast (4s connect timeout, skip after first SSL/network error). Design status shows elapsed seconds; client timeout 10 minutes.

---

## hvyMETL 5.1.36

**After · MongoDB on hosted Studio** — Switching to After or finishing design now sets the diagram to **MDB** view (no more After sidebar with SQL canvas). Session restore fixes `after` + `REL` mismatch. Nginx template adds **600s** timeouts for `/api/design` so large schemas are less likely to 504 before the plan returns.

---

## hvyMETL 5.1.35

**Version dialog** — Release notes show a **5.x summary** (all entries from [RELEASE.md](RELEASE.md) for the current major line). Double-click the leaf in the dialog header to play the hvyMETL logo animation.

---

## hvyMETL 5.1.34

**Collection plan graph footer** — The collection plan popup includes a link to [GitHub releases](https://github.com/7erry/hvyMETL/releases).

---

## hvyMETL 5.1.33

**Migration export Shiki highlighting** — **Export migration** tabs (plan JSON, design report, prompts, generated repos, Atlas JSON) use **Shiki** for read-only and editable artifact panes, with Prism only as a brief fallback until grammars load.

---

## hvyMETL 5.1.32

**Collection inspector JSON default + Shiki** — **Fields** view defaults to **JSON** (`$jsonSchema`) with **Shiki** syntax highlighting (lazy-loaded); **Table** remains one click away. Sessions that explicitly chose Table stay on Table.

---

## hvyMETL 5.1.31

**Collection plan graph dialog** — Removed “JSON Crack” branding from the header; dialog defaults to **80%** of the viewport and is **resizable** from the bottom-right corner (expand button removed).

---

## hvyMETL 5.1.30

**After-view collection selection** — SQL table → collection sync still runs when you switch to **After · MongoDB** (or change the selected SQL table), but no longer overrides manual collection clicks or pane deselect on the Mongo canvas.

---

## hvyMETL 5.1.29

**Knowledge doc links in plans** — Pattern `knowledgeSource` values are full GitHub URLs (`github.com/7erry/hvyMETL/blob/main/knowledge/…`) so JSON Crack and exports no longer treat filenames like `embed-vs-reference.md` as broken `https://embed-vs-reference.md` links. Existing saved plans are normalized in the UI.

---

## hvyMETL 5.1.28

**JSON Crack dialog sizing** — Default dialog is **80%** of the viewport; use **Expand** (⤢) in the header to go nearly full screen and **Restore** (⤡) to return.

---

## hvyMETL 5.1.27

**JSON Crack + collection selection fix** — Collection graph uses the **jsoncrack-react** component (no third-party iframe/postMessage). Single-click selection on the Mongo canvas works again; double-click still opens the JSON Crack dialog.

---

## hvyMETL 5.1.26

**JSON Crack dialog** — Double-click a MongoDB collection to open an in-app dialog with the [JSON Crack](https://jsoncrack.com/) widget loaded with the collection plan JSON (replaces the blank blob-tab approach).

---

## hvyMETL 5.1.25

**JSON Crack on collection double-click** — Double-click a MongoDB collection on the canvas (or in the collection list) to open a new tab with the full collection plan in [JSON Crack](https://jsoncrack.com/) graph view (dark theme).

---

## hvyMETL 5.1.24

**Collection inspector Table / JSON scope** — **Table | JSON** toggles only the **Fields** block (field tree vs colorized **$jsonSchema**). **Patterns**, indexes, **Embedded arrays**, **Computed fields**, and other plan sections stay visible in both modes.

---

## hvyMETL 5.1.23

**SQL table → Mongo collection selection sync** — When you switch to **After · MongoDB** (or use split view), the highlighted SQL table maps to the matching collection, or the **parent collection** when that table is embedded or folded into another document.

---

## hvyMETL 5.1.22

**Richer collection JSON coloring** — Prism JSON highlighting with MongoDB-themed token colors; property keys vs string values, punctuation, and literals are easier to scan in the sidebar inspector.

---

## hvyMETL 5.1.21

**Customer-centric schema modeling** — Full **`loyalty`** embed (no subset overflow for loyalty joins), cleaner **`recentAddresses`** / **`totalAddresses`** naming, **Extended Reference** metadata when denormalizing **customers** onto tickets/orders, **query-path indexes** (unique email, name compound, country multikey), and stricter **$jsonSchema** `required` on roots and address embed items.

---

## hvyMETL 5.1.20

**Collection inspector Table / JSON toggle** — Restore Patterns, indexes, embeds, and field table view; switch to colorized plan JSON when needed. Inspector mode persists in session.

---

## hvyMETL 5.1.19

**Fix blank UI when selecting a MongoDB collection** — Cache per-collection schema trees so selection no longer retriggers React Flow layout on every node; normalize partial plans; wrap the collection inspector in an error boundary.

---

## hvyMETL 5.1.18

**Fix collection JSON inspector crash** — Replaced Prism highlighting in the sidebar collection view with a lightweight highlighter and safe serialization so selecting a collection no longer blanks the UI.

---

## hvyMETL 5.1.17

**Collection inspector JSON** — MongoDB **after** view: selecting a collection in the left pane shows a **syntax-highlighted JSON** migration-plan slice (replaces the Field/BSON table).

---

## hvyMETL 5.1.16

**Sizing slider UI** — Removed the **4 TB** pivot label under the dataset scale tier ruler (piecewise mapping unchanged).

---

## hvyMETL 5.1.15

**Piecewise dataset scale slider** — **Sizing Cost Projection** maps **1 GB→4 TB** across the **left half** of the track and **4 TB→50 TB** across the **right half** (**4 TB at center**). Tier ruler marks use the same scale so M10–M60 labels spread out.

---

## hvyMETL 5.1.14

**MongoDB diagram & schema modeling cleanup** — Subset embeds use semantic caps (addresses **5**, loyalty **3**, default **10**). Address array items nest under **`address`** with top-level **`addressId`**. Money/country columns get **Decimal128** / **ISO country** hints; computed counters clarify **$inc** vs capped **`recent*`** arrays. Collection nodes stack field names and types to avoid mid-word wraps (e.g. `recentCustomerAddresses`).

---

## hvyMETL 5.1.13

**Dataset scale slider cap** — **Sizing Cost Projection** raw data slider maximum is **50 TB** (was 100 TB).

---

## hvyMETL 5.1.12

**Sizing tier ladder (M10–M600)** — Dataset scale uses **1 GB** slider steps and tier markers for every dedicated class. Recommendations follow **planning storage** plus WiredTiger **hot-set** fit (no M10→M60 RAM cliffs). Atlas **max connections** chart in Recommended Tier; matrix adds **M600** and Atlas storage caps.

---

## hvyMETL 5.1.11

**Collection JSON download** — On the MongoDB canvas, the selected-collection sidebar shows a **{ }** control next to the collection name to download that collection’s migration-plan slice as `<name>.json`.

---

## hvyMETL 5.1.10

**Sidebar sizing on MongoDB canvas** — **Sizing Cost Projection**, **Recommended Tier**, and **High Availability** stay visible after design (MongoDB / `after` workflow), not only on the SQL import canvas.

---

## hvyMETL 5.1.9

**Tier sizing fix (multi-TB + many indexes)** — Index RAM uses **aggregate** overhead (not indexCount × full corpus). Hot footprint is a capped % of **raw** GB; planning storage ignores index-inflated active totals; tier pick uses RAM ceiling by dataset size. Fixes erroneous **M700** at ~6 TB raw.

---

## hvyMETL 5.1.8

**Sizing UI cleanup** — Removed tier marker row and anchor copy from **Sizing Cost Projection**. **Target workload profile** and Atlas decision-matrix summary live under **Recommended Tier** (with max connections and matrix workload text).

---

## hvyMETL 5.1.7

**Target workload profile & tier slider** — Sizing adds **Target workload profile** (Auto, M0, Flex, M10–M700 decision matrix). Dataset scale slider spans **M10→M700** anchors (1 GB–100 TB) with tier markers; recommendations use the full **M10–M700** guardrail matrix.

---

## hvyMETL 5.1.6

**Atlas tier decision matrix** — Recommended Tier now steps **M30→M300** using Atlas guardrails: **2× (index + hot footprint)** on **10–25% of raw data** (not full on-cluster volume), **60:1 / 120:1 disk:RAM** limits, extended storage caps, and WiredTiger cache fit. Eliminates erroneous jumps to **M700**; M400/M700 remain available manually in HA only.

---

## hvyMETL 5.1.5

**Release notes on the logo** — Double-click the MongoDB **leaf** in the header to open a dialog with a large leaf mark, version, and the current release notes from `RELEASE.md`. Triple-click the logo still plays the hvyMETL video easter egg.

---

## hvyMETL 5.1.4

**Recommended Tier vs dataset scale** — Tier selection uses Atlas-aligned **2× (index + active working set)** RAM, **12-month planning storage** `max(hot, raw on-disk) × growth`, and tracks the Dataset scale slider. Recommended Tier panel shows target RAM and planning storage; write-heavy preset is **20/80**.

---

## hvyMETL 5.1.3

**Sidebar panel typography** — Unified **0.875rem** body text (`--sidebar-panel-font-size`) across Sizing Cost Projection, High Availability, embed overrides, and other sidebar panels.

---

## hvyMETL 5.1.2

**Sizing workload highlight** — Workload type buttons in **Sizing Cost Projection** show a clear selected state in Developer view (same styling as Manager).

---

## hvyMETL 5.1.1

**Dataset scale slider** — **Sizing Cost Projection** raw data slider now scales up to **100 TB** (was 21 TB).

---

## hvyMETL 5.1.0

**HA Agent UX & cost** — Instance size syncs to sizing recommended tier (unless locked). Per-slot **primary/secondary region** selectors for 3/5/7 layouts. **Est. Atlas compute** badge, segmented node picker, **REST/Terraform payload** drawer (validate + deploy curl). Developer sidebar padding fix for sizing intro text.

---

## hvyMETL 5.0.0

**High Availability Agent** — Developer **High Availability** panel (cloud provider, 3/5/7 electable nodes, read-only replicas per region, Atlas tier) plus Copilot **HA** tab. **AI Migration Export** adds `atlas-ha-provisioning-guide.md` and `atlas-cluster-create.json` (Atlas Admin API `replicationSpecs` templates). See [docs/23-high-availability-agent.md](docs/23-high-availability-agent.md).

### Test plan

- Unit: `npm test -- src/atlas/atlasClusterTopology.test.ts`
- `cd web && npm run build`
- Manual: import DDL → configure HA → Copilot HA tab → AI Migration Export → Download all includes HA files

---

## hvyMETL 4.3.14

**Sharding stays on Developer** — **Sharding Recommended** is only in the Developer sizing sidebar (not Manager Configure). Sharding panel styles apply in Developer view.

---

## hvyMETL 4.3.13

**Split sizing vs manager cost panels** — Developer sidebar keeps **Sizing Cost Projection**, **Recommended Tier**, and **Sharding Recommended** when applicable. Manager **Configure** shows **Estimated Manpower Eliminated**, **Monthly Cost**, and the estimates legal disclaimer only.

---

## hvyMETL 4.3.12

**Sizing Cost Projection in Developer sidebar** — Renamed **Migration Cost Projection** to **Sizing Cost Projection** and placed it directly under **Instant Schema Import** in Developer view. After a successful schema import, the import panel collapses and sizing opens automatically. Manager Configure tab no longer duplicates the panel.

### Verification

- Developer view → import DDL → **Sizing Cost Projection** opens with dataset scale slider.
- `cd web && npm run build`

---

## hvyMETL 4.3.11

**MongoDB visualizer: nested embed schemas and diagram polish** — After-view collection boxes and the sidebar inspector expand embedded documents and `array<object>` fields using migration-plan `$jsonSchema`. Design now fills embed array `items.properties` from child SQL tables. ER relationship lines render behind collection/table nodes. Design refresh continues when MongoDB Atlas is unreachable (lessons/logs skipped with a warning).

### Highlights

- **Nested schema tree** — `schemaFieldsFromCollection` walks `$jsonSchema`; chevron expand in **Collection details** and on diagram nodes (collapsed by default).
- **Embed item schemas** — `patternSelector` populates embedded array element properties; client fallback hydrates from sibling collections in older plans.
- **Diagram z-order** — FK/embed edges stay under node boxes; selected nodes stay above edges.
- **Mongo connectivity** — design does not fail on TLS/server-selection errors when persisting lessons or migration logs.

### Verification

- `npm test -- web/src/schema/schemaFields.test.ts src/design/patternSelector.test.ts`
- `cd web && npm run build`
- Import schema → **Generate schema** → After view: expand an embed field (e.g. `orders`) in sidebar and on a collection node.

---

## hvyMETL 4.3.10

**Schema import: JSON Schema nested documents and MSSQL SSMS DDL** — single-document JSON Schema imports now promote nested objects and array-of-object fields into child tables with foreign keys (instead of one table with `_id` / `data` / `meta` blob columns). SSMS-style MSSQL scripts with bracket identifiers and `ALTER TABLE` foreign keys import correctly. ALL_CAPS SQL identifiers map to lowercase collection names (`REGIONS` → `regions`).

### Highlights

- **JSON Schema nested expansion** — monolithic document schemas decompose into `Document`, `Document_data`, `Document_data_ClassificationReferences`, etc., with `{Parent}_id` FK columns.
- **MSSQL bracket identifiers** — `[dbo].[Customer]`, clustered PK constraints, computed columns skipped, `ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY` parsed.
- **`toCamelCase` ALL_CAPS fix** — identifiers like `REGIONS` no longer become `rEGIONS`.

### Verification

- `npm test -- src/utilities/jsonSchemaParser.test.ts src/utilities/ddlParser.test.ts src/utilities/naming.test.ts`
- Paste a nested JSON Schema (draft-07/2020-12 root object) with dialect **json-schema** → multiple tables in the ER diagram.
- Paste AdventureWorks SSMS `CREATE TABLE` script with dialect **mssql** → 12 tables imported.

---

## hvyMETL 4.3.9

**Relationship cardinality percentiles for Architecture Review** — CSV/SQLite enrichment and Embed Overrides now supply min, avg, p95, p99, and max children-per-parent to Copilot (replacing "Unavailable" in §2 when data exists). Design-with-CSV returns measured stats into the session model.

### Highlights

- **`relationshipCardinalityStats`** — shared percentile computation from per-parent child counts.
- **Embed Overrides Max** — derives estimated min/avg/p95/p99 when CSV/.db stats are missing.
- **Copilot schema context** — applies embed overrides before sending relationships; Architecture Review prompt uses numeric stats from the Relationships section.
- **CSV design** — `measuredModel` in design API response merges row counts and relationship stats into the canvas session.

### Verification

- `npm test -- src/utilities/relationshipCardinalityStats.test.ts src/utilities/csvModelEnrichment.test.ts src/copilot/formatRelationshipCardinality.test.ts web/src/cardinalityOverrides.test.ts web/src/mergeMeasuredModelStats.test.ts`
- Import ledger DDL → set Embed Overrides Max=100 on `fx_rates · from_currency` → **Architecture Review** §2 should show estimated min/p95/p99/max (not Unavailable).
- **Choose CSVs** + **Refresh design** → §2 should show `[csv]` measured percentiles.

---

## hvyMETL 4.3.7

**Copilot 504 timeout fixes** — Architecture Review Grove calls now use 5-minute client/server timeouts, disable premature HTTP socket timeouts, and show accurate errors (`npm run dev:ui`, not a generic “start API server” message).

### Verification

- `npm run dev:ui` → run **Architecture Review** (long runs should not 504 at 60s)
- `npm test -- src/copilot/groveChat.test.ts`

---

## hvyMETL 4.3.6

**Architecture Review §9 deployment options** — collective reviews now include a collapsible **Atlas deployment options** section aligned to the MongoDB Well-Architected Framework: multi-region HA, dual auto-scaling, private endpoints, RBAC/SSO, encryption (TLS 1.3, CMK, CSFLE/Queryable Encryption), and a gold-standard operations table.

### Verification

- `npm test -- src/copilot/architectureReviewDeploymentSection.test.ts src/copilot/copilotArchitecturePrompt.test.ts`
- Run **Architecture Review** — output includes §9 with Well-Architected deployment guidance.

---

## hvyMETL 4.3.5

**Copilot Architecture Review message limits** — fixes `Message content exceeds 16384 characters` when a prior Architecture Review reply stays in LLM history. Assistant messages now allow up to 131 KB; tool payloads truncate instead of failing; starting a new Architecture Review clears prior LLM history.

### Verification

- `npm test -- src/copilot/copilotRequestGuard.test.ts`
- Run **Architecture Review** twice in the same session — second run should not 413.

---

## hvyMETL 4.3.4

**Architecture Review doc link fixes** — updates all MongoDB Manual, Search, and Vector Search URLs to current paths (e.g. `group-data/subset-pattern`, `/docs/search/`, `/docs/vector-search/`) so Google Docs exports no longer link to 404 pages.

### Verification

- `npm test -- tests/copilot/architectureReviewDocLinks.test.ts tests/copilot/copilotArchitecturePrompt.test.ts`
- Run **Architecture Review** → **Save to Google Docs** — pattern and search links resolve on mongodb.com.

---

## hvyMETL 4.3.3

**Architecture Review depth & MongoDB doc links** — copilot reviews now require the Review domain checklist (data model, performance, infrastructure, operations), ESR/explain/shard-key/HA coverage, and hyperlinks to official MongoDB docs for Atlas Search, Vector Search, RRF (`$rankFusion`), design patterns, and schema validation. Google Docs export renders markdown links as clickable anchors.

### Verification

- `npm test -- src/copilot/copilotArchitecturePrompt.test.ts tests/copilot/architectureReviewDocLinks.test.ts tests/copilot/architectureReviewHtml.test.ts`
- Run **Architecture Review** → **Save to Google Docs** — §1 includes Review domain table; §6 links Atlas Search / Vector Search / RRF docs.

---

## hvyMETL 4.3.2

**Architecture Review Google Docs** — **Save to Google Docs** now embeds a **Collections diagrams** section with one Migration Studio-style card per collection (fields, BSON types, pattern tags) from the loaded migration plan.

### Verification

- `npm test -- tests/copilot/architectureReviewCollectionDiagram.test.ts tests/copilot/architectureReviewHtml.test.ts`
- Run **Optimize Schema** or **Architecture Review**, then **Save to Google Docs** — each collection appears under **Collections diagrams** below the review title.

---

## hvyMETL 4.3.1

**MongoDB inspect workspace scoping** — fixes false "database is outside your workspace" errors when creating autoEmbed vector indexes (and other inspect tools) on shared Atlas clusters.

### Highlights

- **Tenant discovery** — pipeline history no longer claims another tenant's `{prefix}__{logical}` database when the logical name matches but the prefix does not.
- **Physical DB resolution** — inspect only returns Atlas database candidates the signed-in user owns; clearer errors when the workspace database is missing.
- **Index dialogs** — autoEmbed and Atlas Search index pickers no longer fall back to an unverified pipeline target when `listMongoDatabases` fails.

### Verification

- `npm test -- src/copilot/mongoInspectScope.test.ts src/copilot/mongoInspectService.test.ts`
- Open **Create autoEmbed vector index…** after **Run Full Pipeline** — database dropdown should list only your tenant databases.

---

## hvyMETL 4.3.0

**Copilot LLM security guardrails (Phase 0)** — validates Grove chat requests, caps schema context, rate-limits copilot/sizing/inspect routes, and adds structured audit logging plus a system-prompt injection preamble.

### Highlights

- **`copilotRequestGuard`** — rejects client `system` messages and orphan `tool` turns; enforces message/size limits; bounds `schemaContext`.
- **`copilotRateLimit`** — per-IP sliding window limits (chat 30/min, inspect 120/min, sizing chat 30/min; configurable via env).
- **Audit logs** — JSON `copilot-guard` events for chat, inspect, index, and validation failures (no message bodies).
- **Docs** — [docs/25-copilot-security.md](docs/25-copilot-security.md) threat model, limits, and verification.

### Verification

- `npm test -- src/copilot/copilotRequestGuard.test.ts src/server/copilotRateLimit.test.ts src/server/copilotRoutes.test.ts`
- POST forged `system` message to `/api/copilot/chat` → HTTP 400

---

## hvyMETL 4.2.20

**Grove API documentation** — new [docs/24-grove-api.md](docs/24-grove-api.md) audit covering Migration Studio Grove usage (Copilot + sizing), security, error handling, test coverage, and hardening recommendations. Cross-linked from [docs/19-llm-and-models.md](docs/19-llm-and-models.md), [docs/20-agent-copilot.md](docs/20-agent-copilot.md), and [docs/21-sizing-assistant.md](docs/21-sizing-assistant.md).

---

## hvyMETL 4.2.19

**Run Full Pipeline dialect label** — the pipeline environment banner now shows the imported schema dialect (MySQL, Oracle, DynamoDB, etc.) instead of always defaulting to PostgreSQL when the session dialect was never changed from its initial value.

### Highlights

- **`dialectFromModelSource`** — reads dialect from `ddl:{id}` and `example:…` model source labels.
- **`inferSchemaDialect`** — prefers the imported model source over the UI session default.
- **Migration Studio** — pipeline panel uses the resolved dialect for the `{dialect} → Atlas` banner and CSV hints.

### Verification

- `npm test -- src/dialects.test.ts`
- Load a non-PostgreSQL example (e.g. MySQL or DynamoDB) and open **Run Full Pipeline** — banner should match the import dialect.

---

## hvyMETL 4.2.18

**Examples catalog documentation** — [`examples/README.md`](examples/README.md) now documents all four Amazon DynamoDB CloudFormation Load examples (IoT, CMS Platform, Ecommerce Catalog, Orders), fixes the enterprise example count (11), and links GSI migration guidance from the pattern matrix and coverage tables.

### Highlights

- **Amazon DynamoDB section** — resource names, GSI counts, suggested profiles, and CLI load commands.
- **Pattern matrix** — bucket/time-series/polymorphic rows for DynamoDB and dialect demos.
- **Cross-links** — [`docs/10-examples.md`](docs/10-examples.md) quick reference for DynamoDB picker entries.

### Verification

- `npm test -- src/server/builtinExamples.test.ts`
- Confirm [`examples/README.md`](examples/README.md) Load example catalog matches `listBuiltinExamples()` (42 entries)

---

## hvyMETL 4.2.17

**DynamoDB GSI → MongoDB migration helpers** — new utility maps `INCLUDE` GSI projections to MongoDB compound indexes (covered queries) and Atlas Search `storedSource` definitions, with PascalCase → camelCase field renaming aligned to migration plans.

### Highlights

- **`dynamoGsiMongoMigration`** — `buildMongoCompoundIndexFromGsi`, `buildMongoCoveredFindFromGsi`, `buildAtlasSearchIndexFromGsi` for CloudFormation GSI metadata.
- **CMS moderation example** — `GSI2-Author-Moderation-Index` covered in unit tests and [docs/20-dynamodb-gsi-mongodb-migration.md](docs/20-dynamodb-gsi-mongodb-migration.md).
- **Load example naming** — all DynamoDB picker entries use the `Amazon DynamoDB (CloudFormation) - …` prefix; legacy Mobile dialect label removed.
- **MongoDB diagram UX** — compact single-line collection field rows with larger type; duplicate-table controls removed from Before SQL canvas.

### Verification

- `npm test -- src/utilities/dynamoGsiMongoMigration.test.ts`
- `npm test -- src/server/builtinExamples.test.ts`
- `npm run build:ui`

---

## hvyMETL 4.2.16

**MongoDB collection diagram readability** — field rows stack name above BSON type with nowrap types and wider cards, fixing broken `string | null` wrapping on long DynamoDB GSI field names.

---

## hvyMETL 4.2.15

**Pipeline import applies DynamoDB field renaming** — flat DynamoDB collections now pass through the CSV shaper before csvToAtlas, mapping `PK`/`GSI1PK` source columns to `partitionKey`/`gSI1CategoryPriceIndex` (etc.) so Atlas documents match the MongoDB diagram.

### Verification

- `npx vitest run src/utilities/csvShaper.test.ts -t "renames DynamoDB"`

---

## hvyMETL 4.2.14

**Auto-refresh stale DynamoDB migration plans** — switching to After · MongoDB (or re-importing DynamoDB YAML) now regenerates plans that still expose legacy `gSI1PK`/`pK` fields instead of semantic GSI index names. Design API always re-parses CloudFormation DDL with the resolved dialect.

### Verification

- `npx vitest run src/utilities/dynamoPlanStale.test.ts src/design/patternSelector.test.ts -t DynamoDB`

---

## hvyMETL 4.2.13

**DynamoDB GSI fields use index names in MongoDB plans** — GSI hash keys map to camelCased GSI index names (e.g. `GSI1-Category-Price-Index` → `gSI1CategoryPriceIndex`) instead of generic `gSI1PK`; range keys append `SortKey`. Table PK/SK become `partitionKey` / `sortKey`.

### Verification

- `npx vitest run src/utilities/mongoFieldNaming.test.ts src/design/patternSelector.test.ts -t DynamoDB`

---

## hvyMETL 4.2.12

**DynamoDB CloudFormation diagram layout** — DynamoDB imports now render grouped primary-key, GSI, and TTL sections with capability chips (billing mode, streams, PITR, SSE) instead of squeezing long `(GSI … HASH)` labels into SQL-style rows.

### Highlights

- **Structured parser metadata** — GSIs include projection type and `NonKeyAttributes`; table-level billing, stream, TTL, PITR, and SSE settings attach to `table.dynamoDb`.
- **Readable table cards** — wider DynamoDB nodes with grid rows (`attribute | type | HASH/RANGE`) and section headers per index.
- **SQL tables unchanged** — column-type wrapping improved so long SQL types no longer force character-by-character name breaks.

### Verification

- `npx vitest run src/utilities/dynamodbCloudFormationParser.test.ts web/src/dynamoTableDisplay.test.ts`

---

## hvyMETL 4.2.11

**Custom workload modal seeds from active profile** — opening Custom Workload now pre-fills read/write ratio, RPM, growth, and driver tuning from the currently selected preset (e.g. E-commerce Catalog 95:5) instead of a fixed 80:20 default.

### Verification

- `npx vitest run web/src/customProfileShared.test.ts`

---

## hvyMETL 4.2.10

**Architecture Review production checklist + schema type enrichment** — collective reviews now require cardinality tables, multikey index warnings, concurrency/pagination guidance, and inspect schema merges migration-plan `$jsonSchema` types instead of showing `unknown`.

### Highlights

- **BSON type unknown fix** — `describeMongoCollectionSchema` merges migration-plan field types when MCP inference returns empty/unknown definitions; supports analyzer `fields[]` payloads.
- **Production readiness prompt** — parallel array multikey warning, document size projections, Extended Reference refresh, `maxItems`/`additionalProperties`, optimistic locking, security/pagination/shard contingency.
- **Richer schema context** — relationships include avg/max cardinality and embed-direction flags for review grounding.

### Verification

- `npx vitest run src/copilot/mongoSchemaFormat.test.ts src/copilot/copilotArchitecturePrompt.test.ts`

---

## hvyMETL 4.2.9

**Reverse-embedded lookup objects omit absorbed collection primary keys** — when a lookup table is eliminated (e.g. `paints → cars`), nested `paint` payloads no longer include `paintId`; only semantic fields (`colorName`, `paintCode`, etc.) remain.

### Highlights

- **Migration plan schema** — `$jsonSchema` on reverse-embedded objects excludes the absorbed table's PK columns.
- **CSV + ETL shaping** — nested JSON objects and SQLite `json_object` expressions drop the lookup id for reverse embeds.
- **Host document** — the FK scalar (`paintId` on `cars`) was already omitted; nested objects now match that shape.

### Verification

- `npx vitest run src/design/patternSelector.test.ts src/utilities/csvShaper.test.ts src/etl/shaper.test.ts -t reverse-embed`

---

## hvyMETL 4.2.8

**Architecture Review export restored after inspect tools** — collective post-import reviews are no longer suppressed as duplicate inspect listings, so **Save to Google Docs** and **Download markdown** appear again on the full review response.

### Highlights

- **Never suppress architecture reviews** — comparison and index tables in `# {db} — Architecture Review` responses no longer match inspect-echo heuristics.
- **Heading detection** — accepts em dash, en dash, and hyphen title variants for export buttons.
- **Tool-loop headroom** — copilot tool iterations increased to 10 for inspect-heavy review turns; shows a recovery hint if the written review still does not appear.

### Verification

- `npx vitest run web/src/copilot/inspectCommandRouting.test.ts src/copilot/architectureReviewExport.test.ts`

---

## hvyMETL 4.2.7

**Entity tables with multiple FKs no longer collapse as junction links** — `cars` and similar hosts stay as top-level collections when they reference several lookups, so reverse embed overrides (`paints → cars`, `wheels → cars`, `lights → cars`) produce a `cars` collection instead of folding everything into `manufacturers`.

### Highlights

- **Junction detection fix** — empty payload no longer vacuously marks every two-FK table as a junction; link tables like `page_tags` still fold, but entity tables like `cars` do not.
- **Reverse-embed host guard** — tables that host developer reverse-embedded documents are never absorbed into a parent via force-embed, bounded embed, or junction folding.
- **Reversed relationship skip** — parent-side planning ignores `embedDirectionReversed` relationships so lookups embed into the host (`cars.paint`) rather than the host folding into the lookup.
- **Nested CSV shaping** — reverse-embedded lookup objects resolve correctly when intermediate tables remain nested in shaped CSV output.

### Verification

- `npx vitest run src/design/patternSelector.test.ts src/utilities/csvShaper.test.ts`

---

## hvyMETL 4.2.6

**Reverse-embedded objects include nested field schema** — `paint`, `wheel`, and similar reverse-embed fields now carry full `$jsonSchema` properties (`colorName`, `paintCode`, `finishType`, etc.) instead of a bare `object` type.

### Verification

- `npx vitest run src/design/patternSelector.test.ts`

---

## hvyMETL 4.2.5

**Reverse-embedded lookup tables are absorbed** — when you flip embed direction so lookups nest inside the host (e.g. `paints → cars`), standalone `paints` / `wheels` / `lights` collections are no longer emitted.

### Highlights

- **Absorb embedded parent** — reverse force-embed marks the guest lookup table as absorbed, same as forward embed absorbs the child; only the host collection (`cars`) is imported.
- **Multi-lookup hosts** — reversing several FKs into one host (paint, wheel, light into cars) yields a single collection with nested objects.

### Verification

- `npx vitest run src/design/patternSelector.test.ts src/server/runDesign.test.ts`

---

## hvyMETL 4.2.4

**Reversed embed produces full nested documents** — flipping embed direction on lookup FKs (e.g. `paints → cars`) now embeds the parent object instead of keeping a scalar id plus Extended Reference fields.

### Highlights

- **Full reverse embed** — when embed direction is reversed, the FK column is omitted from the host document and the referenced parent is emitted as a nested object (`paint`, `model`, etc.).
- **No duplicate Extended Reference** — reverse-embedded FKs skip the partial `paint.colorName` dotted-column pattern so the document shape matches a true embed.
- **ETL + CSV pipeline** — SQLite shaper and CSV shaper both drop the FK scalar and emit the nested JSON object.

### Verification

- `npx vitest run src/design/patternSelector.test.ts src/etl/shaper.test.ts src/server/runDesign.test.ts`

---

## hvyMETL 4.2.3

**Copilot Architecture Review resilience** — pre-flight Atlas collection checks and safe JSON parsing so reviews complete when plan collections are folded or the Grove gateway returns HTML.

### Highlights

- **Collection pre-flight** — Mongo inspect tools verify the collection exists in the target physical database before `collection-indexes` / schema / aggregate calls; errors list live Atlas collections and migration-plan hints when a name was folded.
- **Safe Grove/API parsing** — `groveChat` and `sendCopilotChat` parse response bodies as text first so HTML error pages (502/gateway) surface clear errors instead of `Unexpected token '<'`.
- **Architecture Review prompts** — Copilot is instructed to call `listMongoCollections` once and only inspect live collections; continue the review when a single inspect call fails.

### Verification

- `npx vitest run src/copilot/groveChat.test.ts src/copilot/mongoInspectService.test.ts src/copilot/copilotArchitecturePrompt.test.ts`

---

## hvyMETL 4.2.2

**Embed direction toggle** — flip which collection hosts a forced embed in **Embed Overrides**.

### Highlights

- **Arrow control** — click **→** between linked tables to reverse embed direction (e.g. embed parent `cars` inside child `paints` instead of folding `paints` into `cars`).
- **Design + pipeline** — reversed embeds emit a nested document on the child collection via `reverseJoin` in the migration plan and ETL shaper.

### Verification

- `npm test -- web/src/cardinalityOverrides.test.ts src/design/patternSelector.test.ts src/server/runDesign.test.ts`

---

## hvyMETL 4.2.1

**Fix hosted Swagger** — [https://hvymetl.studio/api/docs](https://hvymetl.studio/api/docs) no longer lands on a blank SPA after login.

### Highlights

- **Same-tab return** — unauthenticated HTML visits redirect to `/?swaggerAuthReturn=…`; the studio bootstraps the swagger session cookie and navigates back to `/api/docs` (popup fallback if blocked).
- **Platform OpenAPI fallback** — Swagger always renders; tenants without design/pipeline artifacts see the Studio platform API spec via [`studioPlatformOpenApi.ts`](src/server/studioPlatformOpenApi.ts).

### Verification

- `npm test -- src/server/apiArtifactRoutes.test.ts src/server/auth.test.ts src/server/studioPlatformOpenApi.test.ts`

---

## hvyMETL 4.2.0

**Studio scheduled reflection jobs** — Manager View UI to create, start, stop, and destroy hourly/daily/weekly ML reflection schedules on the API server.

### Highlights

- **`/api/reflection-jobs`** — tenant-scoped CRUD + start/stop; jobs persist in `hvymetl_reflection_jobs`.
- **In-process scheduler** — hydrates running jobs on API startup; each tick reflects `pending_reflection` logs after job soak (`reflectPendingMigrationLogs`).
- **Manager UI** — **Configure → Lessons learned — scheduled reflection** ([`ManagerReflectionJobsPanel.tsx`](web/src/components/ManagerReflectionJobsPanel.tsx)).

### Verification

- `npm test -- src/ml_engine/reflectionJobs.test.ts src/routes/reflectionJobRoutes.test.ts`

---

## hvyMETL 4.1.0

Release **4.0 Phase 3** — **live Atlas metrics** for the ML lessons-learned feedback loop.

### Highlights

- **`AtlasApiMetricsConnector`** — Performance Advisor slow query counts, process cache/IOPS measurements, `source: atlas-api` ([`atlasApiMetrics.ts`](src/ml_engine/atlasApiMetrics.ts)).
- **Bootstrap** — API server and CLI register the live connector when `ATLAS_CLIENT_ID` / `ATLAS_CLIENT_SECRET` / `ATLAS_GROUP_ID` and `HVYMETL_ATLAS_CLUSTER_ID` are set; `HVYMETL_ATLAS_STUB_MODE` still forces stub metrics for local dev.
- **Migration log correlation** — optional `atlasCorrelation` on `hvymetl_migration_logs` (target database/collection, project id, process id, observation window).
- **Deferred reflection** — `HVYMETL_REFLECTION_DELAY_MS` soak before pipeline `scheduleReflection`; **`hvymetl reflect --migration-id`** for cron operators.

### Verification

- `npm test -- src/ml_engine/atlasApiMetrics.test.ts src/ml_engine/feedback_loop.test.ts`

---

## hvyMETL 4.0.9

Architecture reviews recommend **Atlas Search** vs **Atlas Vector Search** from migration-plan field names, with hybrid search guidance in §6.

### Highlights

- **Field heuristics** — `product_name`, `title`, `sku` → Atlas Search **autocomplete**; `description`, `summary`, `body` → **Vector Search (autoEmbed)**; category/brand/tags → faceted lexical search ([`architectureReviewSearchRecommendations.ts`](src/copilot/architectureReviewSearchRecommendations.ts)).
- **Copilot context** — after **Refresh design**, **Search field hints** inject into the system prompt from each collection’s string fields.
- **§6 template** — Atlas Search vs Vector Search use cases, per-collection **Search strategy** tables, and **hybrid** `$search` + `$vectorSearch` / RRF when both field classes exist ([`docs/20-agent-copilot.md`](docs/20-agent-copilot.md)).

### Verification

- `npm test -- src/copilot/architectureReviewSearchRecommendations.test.ts src/copilot/copilotArchitecturePrompt.test.ts web/src/copilot/schemaContext.test.ts`

---

## hvyMETL 4.0.8

Structured **§8 MongoDB Atlas cluster sizing** in architecture reviews (working set, M40 vs M50, storage table, replica set & backup, sharding verdict, validation) grounded in Manager dataset scale.

### Verification

- `npm test -- src/copilot/copilotArchitecturePrompt.test.ts`

---

## hvyMETL 4.0.7

Schema import **supported dialects** list uses a two-column **hover popover** instead of a long inline list.

---

## hvyMETL 4.0.6

Schema import removes the manual **dialect dropdown**; dialect is **auto-detected** from pasted DDL with a read-only supported-dialects reference in the UI.

---

## hvyMETL 4.0.5

- **`detectDialect()`** — automatic SQL dialect detection on schema import (22 dialects).
- **Atlas Sizing assistant** — multi-cloud provider context and **`oplogRecommendation`** on tier tool output.

### Verification

- `npm test -- src/utilities/detectDialect.test.ts`

---

## hvyMETL 4.0.4

**Atlas Sizing** recommendation replies support **Save to Google Docs** and **Download markdown** (same export pattern as architecture reviews).

---

## hvyMETL 4.0.3

Fix **Atlas Sizing** studio seed module import and TypeScript build for `SizingAssistantSession`.

---

## hvyMETL 4.0.2

**Atlas Sizing** tab can seed session parameters from Migration Studio **Manager** sliders, workload profile, and Atlas inspect context.

---

## hvyMETL 4.0.1

Fix Atlas Sizing assistant parameter persistence when the model sends aliases, string numbers, or nested `parameters` objects.

- **`parseSizingParameterUpdate`** — maps `cluster_data_size_gb`, `peak_read_qps`, etc. to canonical engine fields; coerces `"5,000"` strings.
- **Chat supplement** — `find_optimal_cluster_tier` / `update_sizing_parameters` backfill missing required fields from recent user messages (e.g. `5,000 GB`, `400 qts` typo).
- **Tool responses** — include `missingFields` and `X/4 required fields set` for clearer LLM turns.

### Verification

- `npm test -- src/copilot/sizingAssistantParameterParse.test.ts src/copilot/sizingAssistantTools.test.ts`

---

## hvyMETL 4.0.0

Release **4.0** ships the **Atlas cluster sizing assistant** runtime (engine, tools, API, Migration Studio tab). Multi-phase work continues for connectivity architect runtime and production lessons learned — see [`docs/22-release-4.0-roadmap.md`](docs/22-release-4.0-roadmap.md).

### Highlights

- **Sizing engine** — Logic Abstract tier catalog (M30–M300), shard/secondary math, ranking ([`src/copilot/sizingEngine.ts`](src/copilot/sizingEngine.ts)).
- **API** — `/api/sizing-assistant` session, tools, and Grove chat with pricing stripped from client payloads.
- **Studio** — Agent Copilot → **Atlas Sizing** tab ([`web/src/components/sizing/SizingAssistantPanel.tsx`](web/src/components/sizing/SizingAssistantPanel.tsx)).
- **Prompts (Phase 1)** — Sizing assistant + connectivity architect system prompts.

### Verification

- `npm test -- src/copilot/sizingEngine.test.ts src/copilot/sizingAssistantTools.test.ts src/routes/sizingAssistantRoute.test.ts`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 4.0.0 (in development)

<details>
<summary>Earlier 4.0 development notes (superseded by release above)</summary>

Multi-phase release: **Atlas sizing assistant**, **connectivity & security architect**, and **production ML lessons learned**. Full plan: [`docs/22-release-4.0-roadmap.md`](docs/22-release-4.0-roadmap.md).

</details>

---

## hvyMETL 3.2.4

Diagram **View** control for comparing **Before · SQL** and **After · MongoDB** on one screen.

### Highlights

- **View dock (canvas top-left):** pill selector with **stacked split** (SQL above MongoDB), **side-by-side split** (SQL left, MongoDB right), **REL** (SQL-only), and **MDB** (MongoDB-only).
- **Resizable splits:** drag the divider between panes; sizes persist in session (`diagramDualSplitBottomHeight`, `diagramDualSplitLeftWidth`).
- **Workflow integration:** **Import DDL → Before · SQL** / **After · MongoDB** steps switch to **REL** / **MDB**; split modes auto-run **Refresh design** when a migration plan is missing.
- **Session:** `diagramViewMode` restored on refresh alongside existing `schemaPhase`.

### Verification

- `npm test -- web/src/diagramViewMode.test.ts`
- `npm run build --prefix web` (after `npm install --prefix web`)

---

## hvyMETL 3.2.3

Full-text search chat commands open a **field picker dialog** (like vector search) instead of letting the LLM guess indexed fields.

- **NL routing:** `create full text search index on products` → studio dialog with database, collection, pattern, and explicit field selection (no auto-selected fields).
- **Inspect cards:** **Create full-text search index…** button alongside autoEmbed vector index.
- **LLM guardrails:** `createMongoAtlasSearchIndex` tool instructions require confirmed field paths or the dialog flow.

---

## hvyMETL 3.2.2

Adds **Atlas MongoDB Search (lexical)** index creation and query samples—keyword, autocomplete, and faceted patterns—alongside existing autoEmbed vector search.

### Highlights

- **`createMongoAtlasSearchIndex` copilot tool** and **`POST /api/copilot/mongo/atlas-search-index`**: build [Search index definitions](https://www.mongodb.com/docs/search/index/index-definitions/) with `mappings.fields` and create indexes via the MongoDB driver (`type: "search"`).
- **Patterns:** **keyword** (`$search.text`), **autocomplete** (`$search.autocomplete` + fuzzy), **faceted** (`$searchMeta` facet buckets for `stringFacet` / `numberFacet` fields).
- **Architecture context:** session-recorded lexical indexes inject sample aggregations and JSON definitions into copilot prompts and **design-report.md** exports (with vector search sections).
- **Unit tests:** index builders, sample pipelines, tool registration, and API route coverage.

### Verification

- `npm test -- src/copilot/mongoAtlasSearchIndex.test.ts src/copilot/copilotAtlasSearchContext.test.ts src/server/copilotAtlasSearchIndexRoutes.test.ts`

---

## hvyMETL 3.2.1

Patch release that completes **autoEmbed vector index** studio UX and copilot routing on top of 3.1.2 Phase 3.

### Highlights

- **Database → collection → field pickers:** the **Create autoEmbed vector index…** dialog loads logical databases and collections from inspect, then describes schema for the selected target—no more dead ends on placeholder `database` / `collection` hints.
- **Multi-database collections:** when a collection name exists in more than one logical database, a **Database** picker appears instead of a blocking error.
- **Field list quality:** all inferred schema fields (with BSON types) appear in the dropdown; migration-plan `jsonSchema` types fill in when MCP sampling returns `unknown` (e.g. `description` as `string | null`, matching the After Mongo canvas).
- **Pipeline context:** after a successful **Run Full Pipeline**, copilot remembers the import **target database** and uses it when opening the vector index dialog or calling `createMongoAutoEmbedVectorIndex` without an explicit database.
- **Natural-language targets:** chat phrases like `create vector search index on Vectors.products` parse as **database.collection**; `products.description` still means collection + text field.
- **Stability:** single portal dialog, one schema fetch per open, and fixes for copilot tab freezes from modal effect loops; vector search chat routing works when MCP probe messaging differs.

### Copilot vector search (quick reference)

- Studio button or chat: `create vector search on products`, `create vector search on products.description`, `create vector search index on my_db.products`.
- Requires MongoDB inspect enabled (`HVYMETL_MCP_MONGODB_ENABLED`); index creation uses the MongoDB driver + tenant URI (not read-only MCP).

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 3.1.2

Minor release adding **Agent Copilot Phase 3**: create Atlas Vector Search **autoEmbed** indexes from inspect results, with full Automated Embeddings options (Voyage model, quantization, dimensions, similarity).

### Highlights

- **autoEmbed vector index dialog:** after `describeMongoCollectionSchema` or `listMongoCollectionIndexes`, use **Create autoEmbed vector index…** to pick the text field, model (`voyage-4-lite`, `voyage-4`, `voyage-4-large`, `voyage-code-3`), quantization (`float`, `scalar`, `binary`, `binaryNoRescore`), dimensions (256–2048), and similarity (`cosine`, `dotProduct`, `euclidean`).
- **`POST /api/copilot/mongo/vector-index`:** server creates the index via the MongoDB driver (tenant URI, logical database names) so options match [Atlas autoEmbed index fields](https://www.mongodb.com/docs/vector-search/index/vector-search-type/?deployment-type=atlas&embedding=auto&interface=driver&language=python#std-label-avs-types-vector-search). Read-only MCP inspect/analyze is unchanged.
- **`createMongoAutoEmbedVectorIndex` copilot tool:** chat can create autoEmbed indexes (not only the inspect-card dialog); the model is instructed to call `describeMongoCollectionSchema` when the text field is unknown.

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 2.1.0

Minor release focused on **Query Translator execution**, **aggregate result UX**, **Manager ↔ Copilot sizing context**, **Google Docs export**, and **studio build reliability** since 2.0.0.

### Highlights

- **Query Translator Run Code:** execute translated aggregation pipelines against Atlas directly from the translator tab; results use the same tool-card layout as chat (summary, collapsible paginated table, total/returned counts).
- **Aggregate & analyze results UI:** collapsible scrollable tables with sticky headers, Previous/Next pagination (10 rows per page), explicit **total matched** vs **returned in preview** labels, and truncation hints when Atlas inspect byte limits apply.
- **SQL translator fixes:** comparison operators in `WHERE` (`>`, `>=`, `<`, `<=`, `!=`) map to MongoDB `$match` predicates; literal case preserved (no lowercasing `'ACTIVE'`); empty Run Code results fixed when match count was present but previews were truncated.
- **Manager dataset scale → Copilot:** Manager **Dataset scale — raw data** slider feeds copilot `schemaContext` for sizing and sharding guidance when CSV row counts are unavailable.
- **Copilot polish:** collection schema tables in chat, **Available Commands** chip, architecture review **Save to Google Docs** (Drive API + OAuth), migration workflow bar on export view, clickable next-step buttons, and custom profile `readPreference` patch when applied to migration plans.
- **Pipeline reliability:** fix first-run pipeline failure from SSE stream parsing.
- **Studio build (`build:ui`):** replace `react-syntax-highlighter` (594 grammars) with selective Prism highlighting; split Vite chunks, raise Node heap for minification, and add step progress via `scripts/build-ui.mjs` — builds complete in ~1s (~643 modules vs ~1444).

### Configuration

Google Docs export for architecture reviews requires a server OAuth Web client ID:

```bash
GOOGLE_DRIVE_CLIENT_ID=your_google_oauth_web_client_id
```

See [docs/20-agent-copilot.md](docs/20-agent-copilot.md).

### Verification

- `npm test`
- `npm run build`
- `npm run -s build:ui`

---

## hvyMETL 2.0.0

Major release focused on **guided migration workflow in Agent Copilot**, MongoDB inspect/analyze maturity, schema import breadth, and studio polish since 1.9.0.

### Highlights

- **Copilot migration workflow:** new tools to run each studio step — `clearSession`, `importSchemaDdl`, `importBuiltinExample`, `refreshDesign`, `runPipeline` — plus `listMongoCollections` to verify Atlas data. **Migration steps** quick chip and slash commands (`/clear-session`, `/refresh-design`, `/run-pipeline`).
- **Copilot help:** asking *how can you help?* returns a capability overview with **Guide me through the migration workflow** as the suggested next prompt.
- **MongoDB inspect & analyze (Phase 2):** `aggregateMongoCollection`, `explainMongoOperation`, and `compareMongoCollectionToPlan` via MCP, with structured UI tables for aggregation, explain, and plan comparison results.
- **Inspect reliability:** tenant logical-database discovery (client prefix + hash/legacy names), large-database listing fixes, and duplicate listing suppression (no echoed markdown tables after tool cards).
- **Agent Copilot UX:** markdown responses, typing indicator, chat input auto-focus, Query Translator layout (results-first split), SQL translation visible in tool cards, and tool calling always enabled.
- **Query Translator:** `ORDER BY … DESC` maps to MongoDB sort `-1`; qualified column names (`o.status`) normalized in `$match` / `$sort`.
- **Schema import:** 10 additional DDL dialects (22 total): Snowflake, BigQuery, Redshift, Databricks/Spark SQL, MariaDB, YugabyteDB, SingleStore, SAP HANA, Teradata, Firebird; dialect dropdown sorted A→Z.
- **Design & embeds:** unchecking **Force embed** keeps child as a separate collection; default ER edge labels use **cardinality** notation (`N → 1`); time-series and multi-parent FK children excluded from default embed.
- **Artifacts:** generated repositories download as a single `hvymetl-repositories-{language}.zip`.
- **Hosted studio fixes:** custom workload telemetry **Apply profile** uses authenticated API calls; Atlas import DB names respect shared-tier length limits.

### Copilot workflow (typical path)

1. Clear session and import SQL (paste DDL or built-in example)
2. **Refresh design** — ML/RAG MongoDB target schema
3. **Run pipeline** — load CSV/SQLite into Atlas
4. **List collections** — confirm imported data in a logical database

Say *Guide me through the migration workflow* in copilot chat to walk through these steps interactively.

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 1.9.0

Minor release adding **MongoDB inspect tools** to Agent Copilot (Phase 1) via a co-hosted MongoDB MCP HTTP server, plus wider resizable copilot/sidebar panels.

### Highlights

- **Agent Copilot MongoDB inspect (Phase 1):** read-only tools to list databases/collections, infer collection schema, list indexes, and run capped `find` queries against imported Atlas data.
- **Server-side MCP proxy:** `POST /api/copilot/mongo/inspect` calls the co-hosted MongoDB MCP server; tenant database prefixes are applied server-side and **never shown** to users or the LLM (logical names only).
- **Graceful degradation:** when the MCP service is unavailable, copilot shows a clear offline message and inspect tool calls return HTTP 503 without breaking chat or canvas tools.
- **Wider panels:** left sidebar and Agent Copilot dividers expand up to 960px.

### Configuration

Add to `.env` on the studio host (MCP co-located on localhost):

```bash
HVYMETL_MCP_MONGODB_URL=http://127.0.0.1:3000/mcp
HVYMETL_MCP_MONGODB_ENABLED=1
# Optional shared secret headers (must match MCP server MDB_MCP_HTTP_HEADERS)
# HVYMETL_MCP_MONGODB_HEADERS={"x-api-key":"shared-secret"}
```

See [docs/20-agent-copilot.md](docs/20-agent-copilot.md) and [docs/20-agent-copilot-mongodb-inspect.md](docs/20-agent-copilot-mongodb-inspect.md).

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 1.8.0

Minor release introducing the **Agent Copilot** — an AI-assisted migration assistant in Migration Studio — plus schema UX improvements, new examples, and studio polish since 1.7.1.

### Highlights

- **Agent Copilot sidebar:** collapsible cyberpunk-themed drawer (`⌘K` / `Ctrl+K`) with chat, tool execution cards, slash commands (`/fold`, `/guardrails`, `/translate`, `/clear-overrides`, `/highlight`), and quick-action chips.
- **Grove LLM integration:** server-side proxy to OpenAI-compatible Grove chat completions (`GROVE_API_KEY`, default model `gpt-5.6-luna`); schema-aware system prompt and multi-turn tool-calling loop without exposing API keys to the browser.
- **Canvas agent tools:** `foldTable`, `detachTable`, `setEmbedOverride`, `highlightNodes`, `runGuardrailCheck`, and `translateSQLToMongo` wired to live embed overrides and ERD state.
- **Guardrail engine:** migration risk analysis (unbounded arrays, 16 MB document size, missing PKs, orphan FKs) with interactive warning badges on table nodes; badge clicks open the copilot with an optimization prompt.
- **Query Translator tab:** paste T-SQL / PostgreSQL and get aggregation pipeline JSON, Mongoose script, and shell code with copy and index recommendations.
- **Pipeline self-healing:** failed pipeline runs report errors to the copilot with heuristic fix suggestions and **Apply Fix & Re-run**.
- **Schema UX:** built-in **Load example** picker for repo DDL examples; default ER diagram edges use curved bezier paths; Transformation Summary cross-links to Embed Overrides (and back) for DDL-only imports.
- **Examples & docs:** Financial Ledger PostgreSQL example; knowledge-base pattern example mapping and coverage tests.
- **API artifacts:** OpenAPI and JSON Schema outputs stay aligned with the current migration plan after embed override changes.
- **Auth:** redirect unauthenticated browser visits to `/api/docs` through hosted Swagger login.

### Configuration

Add to `.env` for LLM-powered copilot chat (optional — offline heuristics and slash commands work without it):

```bash
GROVE_API_KEY=your_grove_api_key
# GROVE_API_URL=https://grove-gateway-prod.azure-api.net/grove-foundry-prod/openai/v1/chat/completions
# GROVE_MODEL=gpt-5.6-luna
```

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 1.7.1

Patch release for hosted Migration Studio CSV uploads, pipeline reliability, Atlas Logs, and studio UX fixes since 1.7.0.

### Highlights

- **CSV pipeline uploads:** clearer errors when API responses are HTML instead of JSON; validate CSV filenames against imported SQL tables (e.g. warn on non-table exports).
- **HTTP 413 fixes:** upload CSVs one file at a time; auto-split files over ~900 KB into `*.chunkN.csv` parts before upload (fits common 1 MB reverse-proxy limits).
- **MongoDB Atlas Logs** in Manager View via Atlas Admin API (snapshot, project events, log download) with egress IP and hostname validation guidance.
- **Auth UX:** friendlier session-expired re-login flow; Swagger UI auth fixes on Express 5 and new-tab `access_token` links.
- **Pipeline dialog:** fix config refresh loop / endless loading; keep **Done** label after success; hide csvToAtlas path when configured in server `.env`; per-user pipeline secrets and downloadable zip results on hosted studio.
- **Design:** more aggressive SQL child-table embedding; diagram footer legend icons aligned with collection field glyphs; inline collapsible legends.
- **Dialects:** SAP ASE (Sybase) DDL import support.

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 1.7.0

Hosted Migration Studio release: Auth0 login on [hvymetl.studio](https://hvymetl.studio), per-user tenant isolation, and production auth fallbacks when Auth0 Login Actions are still being wired up.

### Highlights

- Auth0 SPA login with developer/manager/admin roles, Terms page, and mobile-friendly layout.
- Multi-tenant isolation: per-user uploads, artifacts, workspace settings, and pipeline history scoped by Auth0 `sub`.
- Hosted auth config via `GET /api/auth/config` and `GET /api/auth/me` (no build-time `VITE_AUTH0_*` required when `AUTH0_SPA_CLIENT_ID` is set on the server).
- Server role fallbacks: default `developer` for signed-in users without JWT role claims; `HVYMETL_ADMIN_SUBS` bootstrap for admins.
- Auth0 setup walkthrough in `web/README.md`; Atlas egress IP guidance for hosted pipeline runs.
- Fix pipeline settings inputs (MongoDB URI, csvToAtlas path) resetting after each keystroke.

### Verification

- `npm test`
- `npm run build`
- `npm run build --prefix web`

---

## hvyMETL 1.0.0

The 1.0 release formalizes hvyMETL Migration Studio as a complete SQL-to-MongoDB migration planning and execution workflow.

### Highlights

- Visual schema import, Before/After diagrams, manager review, cost projection, and migration readiness workflows.
- Pattern-driven design engine with RAG/ML-enhanced reports, API artifacts, and repository generation.
- Full pipeline execution through mock or exported CSV data, CSV shaping for embedded arrays, csvToAtlas import, MongoDB persistence, and feedback logging.
- Developer Embed Overrides for DDL-only design: max cardinality hints and explicit force-embed controls for linked FK relationships.
- Manager cost center with Atlas sizing, storage/archive savings, and manpower savings estimates.

### Verification

- `npm test -- web/src/cardinalityOverrides.test.ts src/design/patternSelector.test.ts src/server/runDesign.test.ts`
- `npm run build`
- `npm run build --prefix web`
