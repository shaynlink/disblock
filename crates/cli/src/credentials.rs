//! The tokens of the signed-in account, one per server, in a file only its
//! owner can read.

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

use crate::error::CliError;

const FILE_NAME: &str = "credentials.json";

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Credential {
    /// A personal token, created on the account's page.
    Personal { token: String },
    /// What the browser sign-in gave.
    Oauth {
        access_token: String,
        refresh_token: String,
        #[serde(with = "time::serde::rfc3339")]
        expires_at: OffsetDateTime,
    },
}

/// `$DISBLOCK_CONFIG_DIR`, or a `disblock` folder where the system keeps the
/// configuration of applications.
pub fn default_dir() -> Result<PathBuf, CliError> {
    let folder = |name: &str| {
        std::env::var_os(name)
            .map(PathBuf::from)
            .filter(|path| path.is_absolute())
    };
    if let Some(dir) = folder("DISBLOCK_CONFIG_DIR") {
        return Ok(dir);
    }
    let base = if cfg!(windows) {
        folder("APPDATA")
    } else {
        folder("XDG_CONFIG_HOME").or_else(|| folder("HOME").map(|home| home.join(".config")))
    };
    Ok(base.ok_or(CliError::NoConfigDir)?.join("disblock"))
}

pub struct Store<'a> {
    dir: &'a Path,
}

impl<'a> Store<'a> {
    pub const fn new(dir: &'a Path) -> Self {
        Self { dir }
    }

    fn path(&self) -> PathBuf {
        self.dir.join(FILE_NAME)
    }

    fn load(&self) -> Result<BTreeMap<String, Credential>, CliError> {
        let path = self.path();
        let text = match fs::read(&path) {
            Ok(text) => text,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(BTreeMap::new()),
            Err(source) => return Err(CliError::Read { path, source }),
        };
        serde_json::from_slice(&text).map_err(|source| CliError::NotJson { path, source })
    }

    pub fn get(&self, server: &str) -> Result<Option<Credential>, CliError> {
        Ok(self.load()?.remove(server))
    }

    pub fn set(&self, server: &str, credential: Credential) -> Result<(), CliError> {
        let mut credentials = self.load()?;
        credentials.insert(server.to_owned(), credential);
        self.save(&credentials)
    }

    pub fn remove(&self, server: &str) -> Result<(), CliError> {
        let mut credentials = self.load()?;
        if credentials.remove(server).is_none() {
            return Ok(());
        }
        self.save(&credentials)
    }

    /// Replace the file at once, so that a command running at the same time
    /// never reads half of it. A temporary file is readable by its owner only.
    fn save(&self, credentials: &BTreeMap<String, Credential>) -> Result<(), CliError> {
        let write = || -> io::Result<()> {
            fs::create_dir_all(self.dir)?;
            let mut file = tempfile::NamedTempFile::new_in(self.dir)?;
            serde_json::to_writer_pretty(&mut file, credentials)?;
            file.flush()?;
            file.persist(self.path())?;
            Ok(())
        };
        write().map_err(|source| CliError::Write {
            path: self.path(),
            source,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_one_credential_per_server_for_its_owner_only() {
        let dir = tempfile::tempdir().expect("folder");
        let nested = dir.path().join("disblock");
        let store = Store::new(&nested);
        let personal = |token: &str| Credential::Personal {
            token: token.to_owned(),
        };
        assert!(store.get("https://a.test").expect("empty").is_none());
        store.set("https://a.test", personal("a")).expect("saved");
        store.set("https://b.test", personal("b")).expect("saved");
        assert!(store.get("https://a.test").expect("read") == Some(personal("a")));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            let mode = fs::metadata(store.path())
                .expect("file")
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        store.remove("https://a.test").expect("removed");
        assert!(store.get("https://a.test").expect("read").is_none());
        assert!(store.get("https://b.test").expect("read").is_some());
    }
}
