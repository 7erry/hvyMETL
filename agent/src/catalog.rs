use mongodb::bson::Document;
use mongodb::sync::Client as MongoClient;
use mysql_async::prelude::Queryable;
use mysql_async::Pool;
use rusqlite::Connection as SqliteConnection;
use serde_json::{json, Value};
use tiberius::{AuthMethod, Client as MssqlClient, Config as MssqlConfig};
use tokio::net::TcpStream;
use tokio_util::compat::TokioAsyncWriteCompatExt;

use crate::engine::{database_name, schema_name, sqlite_path, Engine};
use crate::oracle;
use crate::pg;
use crate::schema::{documentdb_schema_payload, sample_limit, schema_payload, table_from_documents};

pub async fn introspect(uri: &str, database: &str, engine: Engine) -> Result<Value, String> {
    match engine {
        Engine::Mongodb => introspect_mongo(uri, database),
        Engine::Postgresql => introspect_postgres(uri, database).await,
        Engine::Mysql => introspect_mysql(uri, database).await,
        Engine::Mssql => introspect_mssql(uri, database).await,
        Engine::Sqlite => introspect_sqlite(uri).await,
        Engine::Oracle => introspect_oracle(uri).await,
    }
}

async fn introspect_oracle(uri: &str) -> Result<Value, String> {
    let database = database_name(uri, None, Engine::Oracle)?;
    let catalog = oracle::read_catalog(uri).await?;
    model_payload(Engine::Oracle, &database, catalog.columns, catalog.foreign_keys, catalog.sizes)
}

fn introspect_mongo(uri: &str, database: &str) -> Result<Value, String> {
    let document_db = crate::engine::is_documentdb_uri(uri);
    let uri = crate::engine::prepare_mongo_uri(uri)?;
    let client = MongoClient::with_uri_str(&uri).map_err(public_error)?;
    let db = client.database(database);
    let names = db.list_collection_names().run().map_err(public_error)?;
    let mut tables = Vec::new();
    for name in names {
        if name.starts_with("system.") {
            continue;
        }
        let collection = db.collection::<Document>(&name);
        let cursor = collection
            .find(Document::new())
            .limit(sample_limit())
            .run()
            .map_err(public_error)?;
        let mut documents = Vec::new();
        for document in cursor {
            documents.push(document.map_err(public_error)?);
            if documents.len() as i64 >= sample_limit() {
                break;
            }
        }
        if documents.is_empty() {
            continue;
        }
        tables.push(table_from_documents(&name, &documents));
    }
    if tables.is_empty() {
        return Err(if document_db {
            "DocumentDB database has no documents to infer a schema from.".to_string()
        } else {
            "MongoDB database has no documents to infer a schema from.".to_string()
        });
    }
    Ok(if document_db {
        documentdb_schema_payload(database, tables)
    } else {
        schema_payload(database, tables)
    })
}

async fn introspect_postgres(uri: &str, database: &str) -> Result<Value, String> {
    let schema = schema_name(uri, Engine::Postgresql);
    let connection_uri = rewrite_database(uri, database)?;
    let client = pg::connect(&connection_uri).await.map_err(public_error)?;

    let columns = client
        .query(
            "SELECT c.table_name, c.column_name, c.data_type, c.is_nullable, c.ordinal_position
             FROM information_schema.columns c
             JOIN information_schema.tables t
               ON t.table_schema = c.table_schema AND t.table_name = c.table_name
             WHERE c.table_schema = $1 AND t.table_type = 'BASE TABLE'
             ORDER BY c.table_name, c.ordinal_position",
            &[&schema],
        )
        .await
        .map_err(public_error)?;
    let keys = client
        .query(
            "SELECT kcu.table_name, kcu.column_name, kcu.ordinal_position
             FROM information_schema.table_constraints tc
             JOIN information_schema.key_column_usage kcu
               ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
             WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = $1",
            &[&schema],
        )
        .await
        .map_err(public_error)?;
    // information_schema.constraint_column_usage hides FKs the role does not own;
    // pg_constraint/pg_attribute still returns them for SELECT-capable catalog users.
    let foreign_keys = client
        .query(
            "SELECT src.relname AS table_name,
                    src_att.attname AS column_name,
                    tgt.relname AS foreign_table,
                    tgt_att.attname AS foreign_column
             FROM pg_constraint con
             JOIN pg_class src ON src.oid = con.conrelid
             JOIN pg_namespace nsp ON nsp.oid = src.relnamespace
             JOIN pg_class tgt ON tgt.oid = con.confrelid
             JOIN LATERAL unnest(con.conkey, con.confkey) AS cols(src_attnum, tgt_attnum) ON true
             JOIN pg_attribute src_att
               ON src_att.attrelid = con.conrelid
              AND src_att.attnum = cols.src_attnum
              AND NOT src_att.attisdropped
             JOIN pg_attribute tgt_att
               ON tgt_att.attrelid = con.confrelid
              AND tgt_att.attnum = cols.tgt_attnum
              AND NOT tgt_att.attisdropped
             WHERE con.contype = 'f' AND nsp.nspname = $1",
            &[&schema],
        )
        .await
        .map_err(public_error)?;
    let sizes = client
        .query(
            "SELECT c.relname AS table_name, GREATEST(c.reltuples, 0)::bigint AS row_count
             FROM pg_class c
             JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = $1 AND c.relkind = 'r'",
            &[&schema],
        )
        .await
        .map_err(public_error)?;

    let mut pk = std::collections::HashMap::new();
    for row in &keys {
        let table: String = row.get(0);
        let column: String = row.get(1);
        let ordinal: i32 = row.get(2);
        pk.insert(format!("{table}.{column}"), ordinal);
    }
    let mut size_map = std::collections::HashMap::new();
    for row in &sizes {
        let table: String = row.get(0);
        let count: i64 = row.get(1);
        size_map.insert(table, count);
    }
    let mut by_table: std::collections::BTreeMap<String, Vec<Value>> = std::collections::BTreeMap::new();
    for row in &columns {
        let table: String = row.get(0);
        let name: String = row.get(1);
        let sql_type: String = row.get(2);
        let nullable: String = row.get(3);
        let ordinal: i32 = row.get(4);
        let key = format!("{table}.{name}");
        let is_pk = pk.contains_key(&key);
        by_table.entry(table).or_default().push(json!({
            "name": name,
            "sqlType": sql_type,
            "bsonType": sql_to_bson(&sql_type),
            "nullable": nullable == "YES" && !is_pk,
            "isPrimaryKey": is_pk,
            "ordinal": ordinal,
            "pkOrdinal": pk.get(&key).copied().unwrap_or(0),
        }));
    }
    let mut fk_by_table: std::collections::HashMap<String, Vec<Value>> = std::collections::HashMap::new();
    for row in &foreign_keys {
        let table: String = row.get(0);
        let column: String = row.get(1);
        let references_table: String = row.get(2);
        let references_column: String = row.get(3);
        fk_by_table.entry(table).or_default().push(json!({
            "column": column,
            "referencesTable": references_table,
            "referencesColumn": references_column,
        }));
    }
    model_payload(
        Engine::Postgresql,
        database,
        by_table,
        fk_by_table,
        size_map,
    )
}

async fn introspect_mysql(uri: &str, database: &str) -> Result<Value, String> {
    let connection_uri = rewrite_database(uri, database)?;
    let pool = Pool::new(connection_uri.as_str());
    let mut conn = pool.get_conn().await.map_err(public_error)?;
    let columns: Vec<(String, String, String, String, u32)> = conn
        .exec_map(
            "SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, ORDINAL_POSITION
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME, ORDINAL_POSITION",
            (database,),
            |(table, name, sql_type, nullable, ordinal)| (table, name, sql_type, nullable, ordinal),
        )
        .await
        .map_err(public_error)?;
    let keys: Vec<(String, String, u32)> = conn
        .exec_map(
            "SELECT TABLE_NAME, COLUMN_NAME, ORDINAL_POSITION
             FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = ? AND CONSTRAINT_NAME = 'PRIMARY'",
            (database,),
            |(table, name, ordinal)| (table, name, ordinal),
        )
        .await
        .map_err(public_error)?;
    let foreign_keys: Vec<(String, String, String, String)> = conn
        .exec_map(
            "SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
             FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL",
            (database,),
            |(table, column, ref_table, ref_column)| (table, column, ref_table, ref_column),
        )
        .await
        .map_err(public_error)?;
    let sizes: Vec<(String, Option<u64>)> = conn
        .exec_map(
            "SELECT TABLE_NAME, TABLE_ROWS
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'",
            (database,),
            |(table, rows)| (table, rows),
        )
        .await
        .map_err(public_error)?;
    drop(conn);
    pool.disconnect().await.map_err(public_error)?;

    let mut pk = std::collections::HashMap::new();
    for (table, name, ordinal) in &keys {
        pk.insert(format!("{table}.{name}"), *ordinal as i32);
    }
    let mut size_map = std::collections::HashMap::new();
    for (table, rows) in &sizes {
        size_map.insert(table.clone(), rows.unwrap_or(0) as i64);
    }
    let mut by_table: std::collections::BTreeMap<String, Vec<Value>> = std::collections::BTreeMap::new();
    for (table, name, sql_type, nullable, ordinal) in &columns {
        let key = format!("{table}.{name}");
        let is_pk = pk.contains_key(&key);
        by_table.entry(table.clone()).or_default().push(json!({
            "name": name,
            "sqlType": sql_type,
            "bsonType": sql_to_bson(sql_type),
            "nullable": nullable == "YES" && !is_pk,
            "isPrimaryKey": is_pk,
            "ordinal": ordinal,
            "pkOrdinal": pk.get(&key).copied().unwrap_or(0),
        }));
    }
    let mut fk_by_table: std::collections::HashMap<String, Vec<Value>> = std::collections::HashMap::new();
    for (table, column, references_table, references_column) in &foreign_keys {
        fk_by_table.entry(table.clone()).or_default().push(json!({
            "column": column,
            "referencesTable": references_table,
            "referencesColumn": references_column,
        }));
    }
    model_payload(
        Engine::Mysql,
        database,
        by_table,
        fk_by_table,
        size_map,
    )
}

async fn introspect_mssql(uri: &str, database: &str) -> Result<Value, String> {
    let schema = schema_name(uri, Engine::Mssql);
    let (config, host, port) = mssql_config(uri, database)?;
    let tcp = TcpStream::connect((host.as_str(), port))
        .await
        .map_err(public_error)?;
    tcp.set_nodelay(true).map_err(public_error)?;
    let mut client = MssqlClient::connect(config, tcp.compat_write())
        .await
        .map_err(public_error)?;

    let columns = client
        .query(
            "SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE, ORDINAL_POSITION
             FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_CATALOG = @P1 AND TABLE_SCHEMA = @P2
             ORDER BY TABLE_NAME, ORDINAL_POSITION",
            &[&database, &schema],
        )
        .await
        .map_err(public_error)?
        .into_first_result()
        .await
        .map_err(public_error)?;

    let keys = client
        .query(
            "SELECT kcu.TABLE_NAME, kcu.COLUMN_NAME, kcu.ORDINAL_POSITION
             FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
             JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
               ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
             WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY' AND tc.TABLE_CATALOG = @P1 AND tc.TABLE_SCHEMA = @P2",
            &[&database, &schema],
        )
        .await
        .map_err(public_error)?
        .into_first_result()
        .await
        .map_err(public_error)?;

    let foreign_keys = client
        .query(
            "SELECT kcu.TABLE_NAME, kcu.COLUMN_NAME, ccu.TABLE_NAME, ccu.COLUMN_NAME
             FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS rc
             JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
               ON rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
             JOIN INFORMATION_SCHEMA.CONSTRAINT_COLUMN_USAGE ccu
               ON rc.UNIQUE_CONSTRAINT_NAME = ccu.CONSTRAINT_NAME
             WHERE kcu.TABLE_CATALOG = @P1 AND kcu.TABLE_SCHEMA = @P2",
            &[&database, &schema],
        )
        .await
        .map_err(public_error)?
        .into_first_result()
        .await
        .map_err(public_error)?;

    let sizes = client
        .query(
            "SELECT t.name, SUM(p.rows)
             FROM sys.tables t
             JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
             JOIN sys.schemas s ON t.schema_id = s.schema_id
             WHERE s.name = @P1
             GROUP BY t.name",
            &[&schema],
        )
        .await
        .map_err(public_error)?
        .into_first_result()
        .await
        .map_err(public_error)?;

    let mut pk = std::collections::HashMap::new();
    for row in &keys {
        let table = row.get::<&str, usize>(0).unwrap_or("");
        let column = row.get::<&str, usize>(1).unwrap_or("");
        let ordinal = row.get::<i32, usize>(2).unwrap_or(0);
        pk.insert(format!("{table}.{column}"), ordinal);
    }
    let mut size_map = std::collections::HashMap::new();
    for row in &sizes {
        let table = row.get::<&str, usize>(0).unwrap_or("").to_string();
        let count = row.get::<i64, usize>(1).unwrap_or(0);
        size_map.insert(table, count);
    }
    let mut by_table: std::collections::BTreeMap<String, Vec<Value>> = std::collections::BTreeMap::new();
    for row in &columns {
        let table = row.get::<&str, usize>(0).unwrap_or("").to_string();
        let name = row.get::<&str, usize>(1).unwrap_or("").to_string();
        let sql_type = row.get::<&str, usize>(2).unwrap_or("").to_string();
        let nullable = row.get::<&str, usize>(3).unwrap_or("").to_string();
        let ordinal = row.get::<i32, usize>(4).unwrap_or(0);
        let key = format!("{table}.{name}");
        let is_pk = pk.contains_key(&key);
        by_table.entry(table).or_default().push(json!({
            "name": name,
            "sqlType": sql_type,
            "bsonType": sql_to_bson(&sql_type),
            "nullable": nullable.eq_ignore_ascii_case("YES") && !is_pk,
            "isPrimaryKey": is_pk,
            "ordinal": ordinal,
            "pkOrdinal": pk.get(&key).copied().unwrap_or(0),
        }));
    }
    let mut fk_by_table: std::collections::HashMap<String, Vec<Value>> = std::collections::HashMap::new();
    for row in &foreign_keys {
        let table = row.get::<&str, usize>(0).unwrap_or("").to_string();
        fk_by_table.entry(table).or_default().push(json!({
            "column": row.get::<&str, usize>(1).unwrap_or(""),
            "referencesTable": row.get::<&str, usize>(2).unwrap_or(""),
            "referencesColumn": row.get::<&str, usize>(3).unwrap_or(""),
        }));
    }
    model_payload(
        Engine::Mssql,
        database,
        by_table,
        fk_by_table,
        size_map,
    )
}

async fn introspect_sqlite(uri: &str) -> Result<Value, String> {
    let path = sqlite_path(uri)?;
    let database = database_name(uri, None, Engine::Sqlite).unwrap_or_else(|_| path.clone());
    tokio::task::spawn_blocking(move || {
        let conn = SqliteConnection::open(&path).map_err(public_error)?;
        let mut table_stmt = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
            .map_err(public_error)?;
        let table_names: Vec<String> = table_stmt
            .query_map([], |row| row.get(0))
            .map_err(public_error)?
            .collect::<Result<_, _>>()
            .map_err(public_error)?;

        let mut by_table: std::collections::BTreeMap<String, Vec<Value>> = std::collections::BTreeMap::new();
        let mut size_map = std::collections::HashMap::new();
        for table in table_names {
            let pragma = format!("PRAGMA table_info({})", quote_ident(&table));
            let mut stmt = conn.prepare(&pragma).map_err(public_error)?;
            let columns: Vec<(i32, String, String, i32, i32)> = stmt
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(5)?)))
                .map_err(public_error)?
                .collect::<Result<_, _>>()
                .map_err(public_error)?;
            for (ordinal, name, sql_type, notnull, pk) in columns {
                let is_pk = pk > 0;
                by_table.entry(table.clone()).or_default().push(json!({
                    "name": name,
                    "sqlType": sql_type,
                    "bsonType": sql_to_bson(&sql_type),
                    "nullable": notnull == 0 && !is_pk,
                    "isPrimaryKey": is_pk,
                    "ordinal": ordinal + 1,
                    "pkOrdinal": pk,
                }));
            }
            let count: i64 = conn
                .query_row(&format!("SELECT COUNT(*) FROM {}", quote_ident(&table)), [], |row| row.get(0))
                .unwrap_or(0);
            size_map.insert(table, count);
        }
        model_payload(
            Engine::Sqlite,
            &database,
            by_table,
            std::collections::HashMap::new(),
            size_map,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

fn model_payload(
    engine: Engine,
    database: &str,
    by_table: std::collections::BTreeMap<String, Vec<Value>>,
    fk_by_table: std::collections::HashMap<String, Vec<Value>>,
    size_map: std::collections::HashMap<String, i64>,
) -> Result<Value, String> {
    if by_table.is_empty() {
        return Err(format!("{} database has no tables to import.", engine.label()));
    }
    let mut tables = Vec::new();
    let mut relationships = Vec::new();
    for (name, mut columns) in by_table {
        columns.sort_by_key(|column| column["ordinal"].as_i64().unwrap_or(0));
        let mut primary_key: Vec<Value> = columns
            .iter()
            .filter(|column| column["isPrimaryKey"].as_bool().unwrap_or(false))
            .collect::<Vec<_>>()
            .into_iter()
            .map(|column| column.clone())
            .collect();
        primary_key.sort_by_key(|column| column["pkOrdinal"].as_i64().unwrap_or(0));
        let primary_key_names: Vec<String> = if primary_key.is_empty() {
            columns
                .first()
                .and_then(|column| column["name"].as_str().map(str::to_string))
                .into_iter()
                .collect()
        } else {
            primary_key
                .iter()
                .filter_map(|column| column["name"].as_str().map(str::to_string))
                .collect()
        };
        let foreign_keys = fk_by_table.get(&name).cloned().unwrap_or_default();
        for key in &foreign_keys {
            relationships.push(json!({
                "parentTable": key["referencesTable"],
                "childTable": name,
                "fkColumn": key["column"],
                "avgChildrenPerParent": 0,
                "maxChildrenPerParent": 0,
                "isBounded": false,
            }));
        }
        let clean_columns: Vec<Value> = columns
            .into_iter()
            .map(|mut column| {
                column.as_object_mut().map(|object| {
                    object.remove("ordinal");
                    object.remove("pkOrdinal");
                });
                column
            })
            .collect();
        tables.push(json!({
            "name": name,
            "columns": clean_columns,
            "primaryKey": primary_key_names,
            "foreignKeys": foreign_keys,
            "rowCount": size_map.get(&name).copied().unwrap_or(0),
        }));
    }
    Ok(json!({
        "model": {
            "source": format!("ddl:{}", engine.dialect()),
            "tables": tables,
            "relationships": relationships,
        },
        "ddl": format!("// Live {} database {}. Schema read from the catalog.\n", engine.label(), database),
        "dialect": engine.dialect(),
    }))
}

fn rewrite_database(uri: &str, database: &str) -> Result<String, String> {
    let mut url = url::Url::parse(uri).map_err(|_| "Database URI is not valid.".to_string())?;
    url.set_path(&format!("/{database}"));
    Ok(url.to_string())
}

fn mssql_config(uri: &str, database: &str) -> Result<(MssqlConfig, String, u16), String> {
    let url = url::Url::parse(uri).map_err(|_| "Database URI is not valid.".to_string())?;
    let host = url.host_str().unwrap_or("localhost").to_string();
    let port = url.port().unwrap_or(1433);
    let mut config = MssqlConfig::new();
    config.host(&host);
    config.port(port);
    config.database(database);
    let user = url::form_urlencoded::parse(url.username().as_bytes())
        .next()
        .map(|(key, _)| key.into_owned())
        .unwrap_or_else(|| url.username().to_string());
    let password = url.password().unwrap_or("").to_string();
    config.authentication(AuthMethod::sql_server(user, password));
    config.encryption(tiberius::EncryptionLevel::Required);
    config.trust_cert();
    Ok((config, host, port))
}

pub(crate) fn sql_to_bson(sql_type: &str) -> &'static str {
    let lower = sql_type.to_ascii_lowercase();
    if lower.contains("int") || lower.contains("serial") {
        "int"
    } else if lower.contains("bool") || lower.contains("bit") {
        "bool"
    } else if lower.contains("double") || lower.contains("float") || lower.contains("real") {
        "double"
    } else if lower.contains("decimal") || lower.contains("numeric") || lower.contains("money") {
        "decimal"
    } else if lower.contains("date") || lower.contains("time") {
        "date"
    } else if lower.contains("json") || lower.contains("xml") {
        "object"
    } else if lower.contains("number") {
        "decimal"
    } else if lower.contains("blob") || lower.contains("binary") || lower.contains("bytea") || lower.contains("raw") {
        "binData"
    } else {
        "string"
    }
}

fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

pub fn public_error(error: impl ToString + std::fmt::Debug) -> String {
    let message = error.to_string();
    let debug = format!("{error:?}");
    if message.contains("UnknownIssuer") || message.contains("invalid peer certificate") {
        return "Could not reach the studio because its TLS certificate is not trusted.".to_string();
    }
    // Kind PF often resets mid-TLS; Display is opaque "error performing TLS handshake".
    if message.contains("TLS handshake")
        || debug.contains("tls handshake eof")
        || debug.contains("UnexpectedEof")
    {
        return "database connection dropped (is kubectl port-forward still running?)".to_string();
    }
    // tokio-postgres Display for a missing password is "invalid configuration"; Debug has the cause.
    if message == "invalid configuration" && debug.contains("password missing") {
        return "PostgreSQL requires a password. Add the user and password to the connection URI, for example postgresql://USER:PASSWORD@127.0.0.1:5432/database.".to_string();
    }
    if message == "invalid connection string" {
        return "The connection URI was rejected. Percent-encode reserved characters in the password (for example = { } ^ ,), then re-run.".to_string();
    }
    if message == "authentication error"
        || (message == "db error"
            && (debug.contains("password authentication") || debug.contains("authentication failed")))
    {
        return "PostgreSQL rejected the user or password in the connection URI.".to_string();
    }
    // Kind::Connect Display is always "error connecting to server". Refused, reset, and timeout are only in Debug.
    let refused = debug.contains("ConnectionRefused")
        || debug.contains("os error 61")
        || debug.contains("os error 111")
        || message.contains("Connection refused")
        || message.contains("os error 61")
        || message.contains("os error 111");
    if refused {
        return "Could not connect to the database (connection refused). Nothing is listening on the URI host:port — start kubectl port-forward to 127.0.0.1:5432, then re-run.".to_string();
    }
    let connect_wrapper = message.contains("error connecting to server") || debug.contains("kind: Connect");
    let dropped = debug.contains("ConnectionReset")
        || debug.contains("BrokenPipe")
        || debug.contains("ConnectionAborted")
        || debug.contains("TimedOut")
        || debug.contains("timed out")
        || debug.contains("os error 54")
        || debug.contains("os error 104")
        || debug.contains("os error 32");
    if connect_wrapper && dropped {
        return "database connection dropped (is kubectl port-forward still running?)".to_string();
    }
    if connect_wrapper || (message.contains("error communicating with the server") && dropped) {
        return "Could not connect to the database. The port is not closed — check the connection URI, password encoding, and TLS.".to_string();
    }
    if message.contains("/api/agent/") || message.contains("HTTP error:") {
        return "Could not reach the studio over WebSocket.".to_string();
    }
    for scheme in ["mongodb://", "mongodb+srv://", "postgres://", "postgresql://", "mysql://", "mssql://", "sqlserver://", "oracle://"] {
        if message.contains(scheme) {
            return "Could not connect to the database.".to_string();
        }
    }
    message
}

#[cfg(test)]
mod public_error_tests {
    use super::public_error;

    #[test]
    fn maps_postgres_password_missing() {
        struct Opaque;
        impl std::fmt::Display for Opaque {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("invalid configuration")
            }
        }
        impl std::fmt::Debug for Opaque {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("Error { kind: Config, cause: Some(\"password missing\") }")
            }
        }
        let msg = public_error(Opaque);
        assert!(msg.contains("password"), "{msg}");
        assert!(msg.contains("postgresql://USER:PASSWORD@"), "{msg}");
    }

    #[test]
    fn maps_postgres_connect_refused() {
        struct Refused;
        impl std::fmt::Display for Refused {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("error connecting to server")
            }
        }
        impl std::fmt::Debug for Refused {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("Error { kind: Connect, cause: Some(Os { code: 61, kind: ConnectionRefused, message: \"Connection refused\" }) }")
            }
        }
        let msg = public_error(Refused);
        assert!(msg.contains("Nothing is listening"), "{msg}");
        assert!(public_error("Connection refused").contains("Nothing is listening"));
    }

    #[test]
    fn does_not_call_every_connect_error_a_closed_port() {
        struct Reset;
        impl std::fmt::Display for Reset {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("error connecting to server")
            }
        }
        impl std::fmt::Debug for Reset {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("Error { kind: Connect, cause: Some(Os { code: 54, kind: ConnectionReset, message: \"Connection reset by peer\" }) }")
            }
        }
        let reset = public_error(Reset);
        assert!(!reset.contains("Nothing is listening"), "{reset}");
        assert!(reset.contains("port-forward"), "{reset}");

        let bare = public_error("error connecting to server");
        assert!(!bare.contains("Nothing is listening"), "{bare}");
        assert!(!bare.contains("connection refused"), "{bare}");

        let uri = public_error("invalid connection string");
        assert!(uri.contains("Percent-encode"), "{uri}");
        assert!(!uri.contains("Nothing is listening"), "{uri}");
    }

    #[test]
    fn maps_tls_handshake_eof() {
        let msg = public_error("error performing TLS handshake");
        assert!(msg.contains("port-forward"), "{msg}");
    }

    #[test]
    fn maps_studio_tls() {
        assert!(public_error("invalid peer certificate: UnknownIssuer").contains("TLS"));
    }

    #[test]
    fn maps_wss_http_error() {
        assert!(public_error("HTTP error: 401 Unauthorized").contains("WebSocket"));
    }
}
