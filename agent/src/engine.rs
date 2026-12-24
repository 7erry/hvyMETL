use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Engine {
    Mongodb,
    Postgresql,
    Mysql,
    Mssql,
    Sqlite,
    Oracle,
}

impl Engine {
    pub fn dialect(self) -> &'static str {
        match self {
            Engine::Mongodb => "mongodb-json",
            Engine::Postgresql => "postgresql",
            Engine::Mysql => "mysql",
            Engine::Mssql => "mssql",
            Engine::Sqlite => "sqlite",
            Engine::Oracle => "oracle",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Engine::Mongodb => "MongoDB",
            Engine::Postgresql => "PostgreSQL",
            Engine::Mysql => "MySQL",
            Engine::Mssql => "Microsoft SQL Server",
            Engine::Sqlite => "SQLite",
            Engine::Oracle => "Oracle",
        }
    }
}

pub fn detect_engine(uri: &str) -> Result<Engine, String> {
    let trimmed = uri.trim();
    if trimmed.starts_with("mongodb://") || trimmed.starts_with("mongodb+srv://") {
        return Ok(Engine::Mongodb);
    }
    if trimmed.starts_with("postgres://") || trimmed.starts_with("postgresql://") {
        return Ok(Engine::Postgresql);
    }
    if trimmed.starts_with("mysql://") {
        return Ok(Engine::Mysql);
    }
    if trimmed.starts_with("oracle://") {
        return Ok(Engine::Oracle);
    }
    if trimmed.starts_with("mssql://") || trimmed.starts_with("sqlserver://") {
        return Ok(Engine::Mssql);
    }
    if trimmed.starts_with("sqlite://") || trimmed.ends_with(".db") || trimmed.ends_with(".sqlite") || trimmed.ends_with(".sqlite3") {
        return Ok(Engine::Sqlite);
    }
    // Bare filesystem path for SQLite.
    if !trimmed.contains("://") && (trimmed.starts_with('/') || trimmed.starts_with('.')) {
        return Ok(Engine::Sqlite);
    }
    Err("Unsupported URI. Use mongodb, postgresql, mysql, mssql/sqlserver, sqlite, or oracle. DocumentDB uses a mongodb:// URI.".to_string())
}

pub fn database_name(uri: &str, explicit: Option<&str>, engine: Engine) -> Result<String, String> {
    if let Some(name) = explicit.map(str::trim).filter(|name| !name.is_empty()) {
        return Ok(name.to_string());
    }
    match engine {
        Engine::Sqlite => Ok(sqlite_path(uri)?),
        Engine::Oracle => oracle_service_name(uri),
        Engine::Mongodb => {
            let after_scheme = uri.split_once("://").ok_or("MongoDB URI is not valid.")?.1;
            let path = after_scheme.split_once('/').map(|(_, path)| path).unwrap_or("");
            let database = path.split('?').next().unwrap_or("").trim();
            if database.is_empty() {
                return Err("Database name is required.".to_string());
            }
            Ok(database.to_string())
        }
        _ => {
            let url = Url::parse(uri).map_err(|_| "Database URI is not valid.".to_string())?;
            let database = url.path().trim_start_matches('/');
            let database = percent_decode(database);
            if database.is_empty() {
                return Err("Database name is required.".to_string());
            }
            Ok(database)
        }
    }
}

pub fn schema_name(uri: &str, engine: Engine) -> String {
    let Ok(url) = Url::parse(uri) else {
        return default_schema(engine, "");
    };
    if let Some(schema) = url.query_pairs().find(|(key, _)| key == "schema").map(|(_, value)| value.into_owned()) {
        if !schema.trim().is_empty() {
            return if engine == Engine::Oracle {
                schema.trim().to_ascii_uppercase()
            } else {
                schema
            };
        }
    }
    default_schema(engine, url.username())
}

fn default_schema(engine: Engine, username: &str) -> String {
    match engine {
        Engine::Postgresql => "public".to_string(),
        Engine::Mssql => "dbo".to_string(),
        Engine::Mysql | Engine::Sqlite | Engine::Mongodb => "public".to_string(),
        Engine::Oracle => {
            let name = username.trim();
            if name.is_empty() {
                "USER".to_string()
            } else {
                name.to_ascii_uppercase()
            }
        }
    }
}

fn oracle_service_name(uri: &str) -> Result<String, String> {
    let url = Url::parse(uri).map_err(|_| "Database URI is not valid.".to_string())?;
    let service = percent_decode(url.path().trim_start_matches('/'));
    if !service.is_empty() {
        return Ok(service);
    }
    if let Some((_, sid)) = url.query_pairs().find(|(key, _)| key == "sid") {
        let sid = sid.trim();
        if !sid.is_empty() {
            return Ok(sid.to_string());
        }
    }
    Err("Oracle service name or SID is required.".to_string())
}

pub fn sqlite_path(uri: &str) -> Result<String, String> {
    let trimmed = uri.trim();
    if let Some(rest) = trimmed.strip_prefix("sqlite://") {
        let path = rest.trim_start_matches('/');
        if path.is_empty() {
            return Err("SQLite path is required.".to_string());
        }
        if trimmed.starts_with("sqlite:///") {
            return Ok(format!("/{}", path));
        }
        return Ok(path.to_string());
    }
    Ok(trimmed.to_string())
}

fn percent_decode(value: &str) -> String {
    Url::parse(&format!("http://localhost/{value}"))
        .ok()
        .map(|url| url.path().trim_start_matches('/').to_string())
        .unwrap_or_else(|| value.to_string())
}

pub const WAVE_A_ENGINES: &[&str] = &["mongodb", "documentdb", "postgresql", "mysql", "mssql", "sqlite", "oracle"];

fn mongo_host(uri: &str) -> Option<String> {
    let trimmed = uri.trim();
    let rest = trimmed
        .strip_prefix("mongodb+srv://")
        .or_else(|| trimmed.strip_prefix("mongodb://"))?;
    let hostport = rest.rsplit_once('@').map(|(_, host)| host).unwrap_or(rest);
    let host = hostport.split(['/', '?']).next().unwrap_or("");
    let host = host.rsplit_once(':').map(|(name, _)| name).unwrap_or(host);
    if host.is_empty() {
        None
    } else {
        Some(host.to_ascii_lowercase())
    }
}

/** Amazon DocumentDB cluster and elastic hosts. */
pub fn is_documentdb_uri(uri: &str) -> bool {
    let Some(host) = mongo_host(uri) else {
        return false;
    };
    host.ends_with(".docdb.amazonaws.com")
        || host.ends_with(".docdb-elastic.amazonaws.com")
        || host.ends_with(".docdb.amazonaws.com.cn")
        || host.ends_with(".docdb-elastic.amazonaws.com.cn")
}

fn set_query_param(uri: &str, key: &str, value: &str) -> String {
    let (without_hash, hash) = match uri.split_once('#') {
        Some((base, suffix)) => (base, format!("#{suffix}")),
        None => (uri, String::new()),
    };
    let (base, query) = match without_hash.split_once('?') {
        Some((base, query)) => (base, query),
        None => (without_hash, ""),
    };
    let mut pairs: Vec<(String, String)> = query
        .split('&')
        .filter(|part| !part.is_empty())
        .map(|part| match part.split_once('=') {
            Some((k, v)) => (k.to_string(), v.to_string()),
            None => (part.to_string(), String::new()),
        })
        .collect();
    if let Some(existing) = pairs.iter_mut().find(|(k, _)| k == key) {
        existing.1 = value.to_string();
    } else {
        pairs.push((key.to_string(), value.to_string()));
    }
    let encoded = pairs
        .into_iter()
        .map(|(k, v)| if v.is_empty() { k } else { format!("{k}={v}") })
        .collect::<Vec<_>>()
        .join("&");
    format!("{base}?{encoded}{hash}")
}

/** DocumentDB requires TLS and retryWrites=false. replicaSet=rs0 is added when missing. */
pub fn prepare_mongo_uri(uri: &str) -> Result<String, String> {
    let trimmed = uri.trim();
    if trimmed.starts_with("mongodb+srv://") && is_documentdb_uri(trimmed) {
        return Err("DocumentDB needs a mongodb:// URI. mongodb+srv:// is not supported.".to_string());
    }
    if !is_documentdb_uri(trimmed) {
        return Ok(trimmed.to_string());
    }
    let mut next = set_query_param(trimmed, "tls", "true");
    next = set_query_param(&next, "retryWrites", "false");
    if !next.contains("replicaSet=") {
        next = set_query_param(&next, "replicaSet", "rs0");
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_wave_a_uris() {
        assert_eq!(detect_engine("mongodb://localhost/shop").unwrap(), Engine::Mongodb);
        assert!(is_documentdb_uri(
            "mongodb://user:pass@docs.cluster-abc.us-east-1.docdb.amazonaws.com:27017/shop"
        ));
        let prepared = prepare_mongo_uri(
            "mongodb://user:pass@docs.cluster-abc.us-east-1.docdb.amazonaws.com:27017/shop",
        )
        .unwrap();
        assert!(prepared.contains("tls=true"));
        assert!(prepared.contains("retryWrites=false"));
        assert!(prepared.contains("replicaSet=rs0"));
        assert_eq!(
            prepare_mongo_uri("mongodb://localhost/shop").unwrap(),
            "mongodb://localhost/shop"
        );
        assert_eq!(detect_engine("postgresql://localhost/shop").unwrap(), Engine::Postgresql);
        assert_eq!(detect_engine("mysql://localhost/shop").unwrap(), Engine::Mysql);
        assert_eq!(detect_engine("mssql://localhost/shop").unwrap(), Engine::Mssql);
        assert_eq!(detect_engine("sqlserver://localhost/shop").unwrap(), Engine::Mssql);
        assert_eq!(detect_engine("sqlite:///tmp/shop.db").unwrap(), Engine::Sqlite);
        assert_eq!(detect_engine("/tmp/shop.db").unwrap(), Engine::Sqlite);
        assert_eq!(detect_engine("oracle://hr:secret@db.example:1521/FREEPDB1").unwrap(), Engine::Oracle);
        assert_eq!(
            database_name("oracle://hr:secret@db.example:1521/FREEPDB1", None, Engine::Oracle).unwrap(),
            "FREEPDB1"
        );
        assert_eq!(
            database_name("oracle://hr:secret@db.example:1521/?sid=ORCL", None, Engine::Oracle).unwrap(),
            "ORCL"
        );
        assert_eq!(schema_name("oracle://hr:secret@db.example:1521/FREEPDB1", Engine::Oracle), "HR");
        assert_eq!(
            schema_name("oracle://hr:secret@db.example:1521/FREEPDB1?schema=sales", Engine::Oracle),
            "SALES"
        );
    }
}
