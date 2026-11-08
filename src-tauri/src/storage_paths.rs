use crate::error::CoreError;
#[cfg(any(test, not(windows)))]
use std::path::Path;
use std::path::PathBuf;

// Resolve Windows packaged-app redirection before handing a path to a child
// process. Python/Node may otherwise see a different DB at the logical path.
#[cfg(any(test, not(windows)))]
pub(crate) fn canonical(path: &Path) -> Result<PathBuf, CoreError> {
    let resolved = std::fs::canonicalize(path)?;
    #[cfg(windows)]
    {
        let value = resolved.to_str().ok_or(CoreError::Storage)?;
        if let Some(unc) = value.strip_prefix(r"\\?\UNC\") {
            return Ok(PathBuf::from(format!(r"\\{unc}")));
        }
        if let Some(local) = value.strip_prefix(r"\\?\") {
            return Ok(PathBuf::from(local));
        }
    }
    Ok(resolved)
}

// SQLite's Win32 VFS and Rust filesystem calls can have different packaged-app
// redirection behavior. Resolve the actual SQLite HANDLE, not another open of
// the same logical filename through std::fs.
pub(crate) fn database_file(connection: &rusqlite::Connection) -> Result<PathBuf, CoreError> {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::{
            Foundation::HANDLE, Storage::FileSystem::GetFinalPathNameByHandleW,
        };
        let mut handle: HANDLE = std::ptr::null_mut();
        let code = rusqlite::ffi::sqlite3_file_control(
            connection.handle(),
            c"main".as_ptr(),
            rusqlite::ffi::SQLITE_FCNTL_WIN32_GET_HANDLE,
            (&mut handle as *mut HANDLE).cast(),
        );
        if code != rusqlite::ffi::SQLITE_OK || handle.is_null() {
            return Err(CoreError::Storage);
        }
        let mut buffer = vec![0u16; 32768];
        let count = GetFinalPathNameByHandleW(handle, buffer.as_mut_ptr(), buffer.len() as u32, 0);
        if count == 0 || count as usize >= buffer.len() {
            return Err(CoreError::Storage);
        }
        let value =
            String::from_utf16(&buffer[..count as usize]).map_err(|_| CoreError::Storage)?;
        if let Some(unc) = value.strip_prefix(r"\\?\UNC\") {
            return Ok(PathBuf::from(format!(r"\\{unc}")));
        }
        Ok(PathBuf::from(value.strip_prefix(r"\\?\").unwrap_or(&value)))
    }
    #[cfg(not(windows))]
    canonical(Path::new(connection.path().ok_or(CoreError::Storage)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn canonical_paths_are_real_absolute_paths_usable_by_child_sqlite() {
        let temp = tempfile::tempdir().unwrap();
        let file = temp.path().join("inbox.sqlite3");
        let original = rusqlite::Connection::open(&file).unwrap();
        original
            .execute_batch("CREATE TABLE sentinel(value INTEGER);INSERT INTO sentinel VALUES(42)")
            .unwrap();
        let resolved = canonical(&file).unwrap();
        assert!(resolved.is_absolute());
        assert!(!resolved.to_string_lossy().starts_with(r"\\?\"));
        let second = rusqlite::Connection::open_with_flags(
            &resolved,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )
        .unwrap();
        assert_eq!(
            second
                .query_row("SELECT value FROM sentinel", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            42
        );
        let actual = database_file(&original).unwrap();
        let actual_db = rusqlite::Connection::open_with_flags(
            actual,
            rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
        )
        .unwrap();
        assert_eq!(
            actual_db
                .query_row("SELECT value FROM sentinel", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            42
        );
    }
}
