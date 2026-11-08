use crate::error::CoreError;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use zeroize::Zeroizing;

// No Debug implementation: checkpoint payloads must never enter diagnostics.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredSession {
    version: u8,
    revision: u64,
    payload: serde_json::Value,
}
pub struct Vault {
    root: PathBuf,
}
impl Vault {
    pub(crate) fn directory(&self) -> PathBuf {
        self.root.clone()
    }
    pub fn new(root: PathBuf) -> Result<Self, CoreError> {
        fs::create_dir_all(&root).map_err(|_| CoreError::Vault)?;
        Ok(Self { root })
    }
    fn path(&self, key: &str) -> Result<PathBuf, CoreError> {
        if key.is_empty()
            || key.len() > 100
            || !key
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err(CoreError::Invalid);
        }
        Ok(self.root.join(format!("{key}.dpapi")))
    }
    pub fn revision(&self, key: &str) -> Result<Option<u64>, CoreError> {
        Ok(self.load(key)?.map(|s| s.revision))
    }
    pub(crate) fn restore(&self, key: &str) -> Result<Option<(u64, serde_json::Value)>, CoreError> {
        Ok(self.load(key)?.map(|s| (s.revision, s.payload)))
    }
    pub(crate) fn attachment(&self, reference: &str) -> Result<serde_json::Value, CoreError> {
        if let Some((key, id)) = reference.split_once('@') {
            if !key.starts_with("mobile-batch-") || uuid::Uuid::parse_str(id).is_err() {
                return Err(CoreError::Invalid);
            }
            let stored = self.load(key)?.ok_or(CoreError::Vault)?;
            if stored.payload["type"] != "mobile_attachment_batch" {
                return Err(CoreError::Vault);
            }
            return stored.payload["descriptors"]
                .get(id)
                .filter(|v| v.is_object())
                .cloned()
                .ok_or(CoreError::Vault);
        }
        self.restore(reference)?
            .map(|(_, value)| value)
            .ok_or(CoreError::Vault)
    }
    pub(crate) fn forget(&self, key: &str) -> Result<(), CoreError> {
        let path = self.path(key)?;
        match fs::remove_file(path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err(CoreError::Vault),
        }
    }
    fn load(&self, key: &str) -> Result<Option<StoredSession>, CoreError> {
        let path = self.path(key)?;
        if !path.exists() {
            return Ok(None);
        }
        let data = fs::read(path).map_err(|_| CoreError::Vault)?;
        let plain = protect(&data, false)?;
        let stored: StoredSession = serde_json::from_slice(&plain).map_err(|_| CoreError::Vault)?;
        if stored.version != 1 {
            return Err(CoreError::Vault);
        };
        Ok(Some(stored))
    }
    pub fn checkpoint(
        &mut self,
        key: &str,
        revision: u64,
        payload: serde_json::Value,
    ) -> Result<(), CoreError> {
        let path = self.path(key)?;
        if revision == 0 || self.revision(key)?.is_some_and(|n| revision <= n) {
            return Err(CoreError::Invalid);
        }
        let plain = Zeroizing::new(
            serde_json::to_vec(&StoredSession {
                version: 1,
                revision,
                payload,
            })
            .map_err(|_| CoreError::Vault)?,
        );
        if plain.len() > 8 * 1024 * 1024 {
            return Err(CoreError::Invalid);
        }
        let encrypted = protect(&plain, true)?;
        atomic_write(&self.root, &path, &encrypted)
    }
    #[cfg(test)]
    pub fn healthcheck(&self) -> Result<(), CoreError> {
        let plain = Zeroizing::new(vec![42_u8; 1024 * 1024]);
        let sealed = protect(&plain, true)?;
        let opened = protect(&sealed, false)?;
        if *plain != *opened {
            return Err(CoreError::Vault);
        };
        Ok(())
    }
}
fn atomic_write(root: &Path, path: &Path, data: &[u8]) -> Result<(), CoreError> {
    let mut file = tempfile::NamedTempFile::new_in(root).map_err(|_| CoreError::Vault)?;
    file.write_all(data).map_err(|_| CoreError::Vault)?;
    file.as_file().sync_all().map_err(|_| CoreError::Vault)?;
    file.persist(path).map_err(|_| CoreError::Vault)?;
    Ok(())
}

#[cfg(windows)]
pub(crate) fn protect(input: &[u8], encrypt: bool) -> Result<Zeroizing<Vec<u8>>, CoreError> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{
            CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
        },
    };
    let blob = CRYPT_INTEGER_BLOB {
        cbData: input.len().try_into().map_err(|_| CoreError::Vault)?,
        pbData: input.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // DPAPI CurrentUser, no machine-scope flag and no interactive prompts.
    let ok = unsafe {
        if encrypt {
            CryptProtectData(
                &blob,
                null(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &blob,
                null_mut(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        }
    };
    if ok == 0 {
        return Err(CoreError::Vault);
    }
    let result = unsafe {
        Zeroizing::new(std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec())
    };
    // Erase the unmanaged plaintext before releasing Windows-owned memory.
    unsafe {
        if !encrypt {
            for i in 0..output.cbData as usize {
                std::ptr::write_volatile(output.pbData.add(i), 0)
            }
        };
        LocalFree(output.pbData.cast());
    }
    Ok(result)
}
#[cfg(not(windows))]
pub(crate) fn protect(_input: &[u8], _encrypt: bool) -> Result<Zeroizing<Vec<u8>>, CoreError> {
    Err(CoreError::Vault)
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    #[test]
    fn durable_private_checkpoint_and_monotonic_revision() {
        let dir = tempfile::tempdir().unwrap();
        let mut vault = Vault::new(dir.path().to_path_buf()).unwrap();
        vault.healthcheck().unwrap();
        vault
            .checkpoint(
                "test",
                1,
                serde_json::json!({"secret":"fixture-private-session"}),
            )
            .unwrap();
        let bytes = fs::read(dir.path().join("test.dpapi")).unwrap();
        assert!(!bytes.windows(23).any(|x| x == b"fixture-private-session"));
        let mut reopened = Vault::new(dir.path().to_path_buf()).unwrap();
        assert_eq!(reopened.revision("test").unwrap(), Some(1));
        assert!(
            reopened
                .checkpoint("test", 1, serde_json::json!({}))
                .is_err()
        );
        reopened
            .checkpoint("test", 2, serde_json::json!({"new":true}))
            .unwrap();
        assert_eq!(reopened.revision("test").unwrap(), Some(2));
        assert!(reopened.revision("../test").is_err());
        fs::write(dir.path().join("test.dpapi"), b"corrupt").unwrap();
        assert!(reopened.revision("test").is_err());
    }
}
