use crate::{database::Database, error::CoreError};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

pub const MAX_BYTES: u64 = 20 * 1024 * 1024;
const THUMBNAIL_PREFIX: &str = "thumb-v1-";
#[derive(Clone)]
pub struct MediaStore {
    root: PathBuf,
}
pub(crate) struct MediaRead {
    path: PathBuf,
    metadata: MediaFile,
}

fn touch_media(db: &Database, id: &str, last_used: i64) -> Result<(), CoreError> {
    if last_used < unix_seconds() - 60 {
        db.connection.execute(
            "UPDATE media_files SET last_used=unixepoch() WHERE id=?1",
            [id],
        )?;
    }
    Ok(())
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFile {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub kind: String,
    pub size: i64,
}
pub fn valid_id(id: &str) -> bool {
    uuid::Uuid::parse_str(id).is_ok()
}
pub fn safe_name(name: &str) -> String {
    let name = name.rsplit(['/', '\\']).next().unwrap_or("attachment");
    let result: String = name
        .chars()
        .filter(|c| !c.is_control() && !"<>:\"|?*".contains(*c))
        .take(180)
        .collect();
    let result = result.trim_matches([' ', '.']);
    let stem = result.split('.').next().unwrap_or("").to_ascii_uppercase();
    if result.is_empty()
        || [
            "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
            "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
        ]
        .contains(&stem.as_str())
    {
        "attachment".into()
    } else {
        result.into()
    }
}
pub fn detect(bytes: &[u8], name: &str) -> (String, String) {
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = if bytes.starts_with(b"%PDF-") {
        "application/pdf".into()
    } else if let Some(kind) = infer::get(bytes) {
        kind.mime_type().to_string()
    } else if ext == "txt" && std::str::from_utf8(bytes).is_ok() {
        "text/plain".into()
    } else {
        "application/octet-stream".into()
    };
    let mime = if ext == "m4a" && mime == "video/mp4" {
        "audio/mp4".into()
    } else {
        mime
    };
    let kind = if ["image/png", "image/jpeg", "image/webp", "image/gif"].contains(&mime.as_str()) {
        "image"
    } else if mime.starts_with("video/") {
        "video"
    } else if mime.starts_with("audio/") {
        "audio"
    } else {
        "file"
    };
    (mime, kind.into())
}
pub fn detected_name(name: &str, mime: &str) -> String {
    let extension = match mime {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        "video/mp4" => "mp4",
        "audio/mp4" => "m4a",
        "video/webm" | "audio/webm" => "webm",
        "audio/ogg" => "ogg",
        "audio/mpeg" => "mp3",
        "application/pdf" => "pdf",
        _ => "bin",
    };
    let safe = safe_name(name);
    let path = Path::new(&safe);
    let current = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let known_image = ["image/png", "image/jpeg", "image/webp", "image/gif"].contains(&mime);
    if current.is_empty() {
        return format!("{safe}.{extension}");
    }
    if (current == "bin" && extension != "bin")
        || (known_image && current != extension && !(current == "jpeg" && extension == "jpg"))
    {
        return path
            .with_extension(extension)
            .to_string_lossy()
            .into_owned();
    }
    safe
}
impl MediaStore {
    pub fn free_bytes(&self) -> Option<u64> {
        #[cfg(windows)]
        {
            use std::os::windows::ffi::OsStrExt;
            let path: Vec<u16> = self.root.as_os_str().encode_wide().chain(Some(0)).collect();
            let mut available = 0;
            if unsafe {
                windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
                    path.as_ptr(),
                    &mut available,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                )
            } != 0
            {
                return Some(available);
            }
        }
        None
    }
    pub fn ensure_space(&self, bytes: u64) -> Result<(), CoreError> {
        if self.free_bytes().is_some_and(|free| free < bytes) {
            Err(CoreError::DiskFull)
        } else {
            Ok(())
        }
    }
    pub fn new(root: PathBuf) -> Result<Self, CoreError> {
        fs::create_dir_all(&root)?;
        Ok(Self {
            root: fs::canonicalize(root)?,
        })
    }
    pub fn path(&self, id: &str) -> Result<PathBuf, CoreError> {
        if !valid_id(id) {
            return Err(CoreError::Invalid);
        }
        Ok(self.root.join(id))
    }
    pub fn import(&self, db: &mut Database, path: &Path) -> Result<MediaFile, CoreError> {
        let file = fs::File::open(path)?;
        if !file.metadata()?.is_file() {
            return Err(CoreError::Invalid);
        }
        if file.metadata()?.len() > MAX_BYTES {
            return Err(CoreError::Invalid);
        }
        let mut bytes = Vec::new();
        file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
        self.stage(
            db,
            path.file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("attachment"),
            &bytes,
            "upload",
        )
    }
    pub fn stage(
        &self,
        db: &mut Database,
        name: &str,
        bytes: &[u8],
        purpose: &str,
    ) -> Result<MediaFile, CoreError> {
        if bytes.is_empty()
            || bytes.len() as u64 > MAX_BYTES
            || !["upload", "cache", "thumbnail"].contains(&purpose)
        {
            return Err(CoreError::Invalid);
        }
        self.cleanup(db, false)?;
        self.ensure_space(bytes.len() as u64)?;
        let id = uuid::Uuid::new_v4().to_string();
        let name = safe_name(name);
        let (mime, kind) = detect(bytes, &name);
        let hash = format!("{:x}", Sha256::digest(bytes));
        let mut temporary = tempfile::NamedTempFile::new_in(&self.root)?;
        temporary.write_all(bytes)?;
        temporary.as_file().sync_all()?;
        temporary
            .persist(self.path(&id)?)
            .map_err(|error| CoreError::from(error.error))?;
        if let Err(error) = db.connection.execute(
            "INSERT INTO media_files VALUES(?1,?2,?3,?4,?5,?6,unixepoch(),unixepoch(),?7)",
            params![id, name, mime, kind, bytes.len() as i64, hash, purpose],
        ) {
            let _ = fs::remove_file(self.path(&id)?);
            return Err(error.into());
        }
        Ok(MediaFile {
            id,
            name,
            mime,
            kind,
            size: bytes.len() as i64,
        })
    }
    pub fn metadata(&self, db: &Database, id: &str) -> Result<MediaFile, CoreError> {
        self.path(id)?;
        db.connection
            .query_row(
                "SELECT id,name,mime,kind,size FROM media_files WHERE id=?1",
                [id],
                |r| {
                    Ok(MediaFile {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        mime: r.get(2)?,
                        kind: r.get(3)?,
                        size: r.get(4)?,
                    })
                },
            )
            .map_err(Into::into)
    }
    pub fn verify(&self, db: &Database, id: &str) -> Result<MediaFile, CoreError> {
        let metadata = self.metadata(db, id)?;
        let path = self.path(id)?;
        let opened = fs::File::open(path)?;
        if opened.metadata()?.len() != metadata.size as u64 || metadata.size > MAX_BYTES as i64 {
            return Err(CoreError::Invalid);
        }
        let mut bytes = Vec::new();
        opened.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
        let bytes = crate::image_decode::browser_image(&bytes)?;
        let hash: String =
            db.connection
                .query_row("SELECT sha256 FROM media_files WHERE id=?1", [id], |r| {
                    r.get(0)
                })?;
        if format!("{:x}", Sha256::digest(&bytes)) != hash {
            return Err(CoreError::Invalid);
        }
        Ok(metadata)
    }
    pub fn finish_download(
        &self,
        db: &mut Database,
        attachment: &str,
        temporary_id: &str,
    ) -> Result<MediaFile, CoreError> {
        let row: Option<(String, String, String)> = db
            .connection
            .query_row(
                "SELECT filename,state,kind FROM attachments WHERE id=?1",
                [attachment],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let (mut name, state, expected_kind) = row.ok_or(CoreError::Invalid)?;
        if state == "recalled" {
            return Err(CoreError::Invalid);
        }
        let opened = fs::File::open(self.path(temporary_id)?)?;
        if opened.metadata()?.len() > MAX_BYTES {
            return Err(CoreError::Invalid);
        }
        let mut bytes = Vec::new();
        opened.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
        let (mut mime, mut kind) = detect(&bytes, &name);
        if (expected_kind == "image" || expected_kind == "sticker") && kind != "image" {
            let _ = fs::remove_file(self.path(temporary_id)?);
            return Err(CoreError::Invalid);
        }
        if expected_kind == "audio" {
            match mime.as_str() {
                "video/mp4" => {
                    mime = "audio/mp4".into();
                    kind = "audio".into();
                }
                "video/webm" => {
                    mime = "audio/webm".into();
                    kind = "audio".into();
                }
                _ => {}
            }
        }
        name = detected_name(&name, &mime);
        let mut file = self.stage(db, &name, &bytes, "cache")?;
        file.mime = mime;
        file.kind = kind;
        db.connection.execute(
            "UPDATE media_files SET mime=?2,kind=?3 WHERE id=?1",
            params![file.id, file.mime, file.kind],
        )?;
        let attachment_kind = if expected_kind == "sticker" && file.kind == "image" {
            "sticker"
        } else {
            file.kind.as_str()
        };
        db.connection.execute("UPDATE attachments SET cache_key=?2,mime=?3,size=?4,state='ready',updated_at=unixepoch(),kind=?5,filename=?6 WHERE id=?1",params![attachment,file.id,file.mime,file.size,attachment_kind,file.name])?;
        let _ = fs::remove_file(self.path(temporary_id)?);
        Ok(file)
    }
    pub fn cleanup(&self, db: &mut Database, clear: bool) -> Result<u64, CoreError> {
        let cutoff = if clear {
            i64::MAX
        } else {
            let days = db.retention_days()?;
            if days == 0 {
                0
            } else {
                unix_seconds() - days * 86400
            }
        };
        let mut q=db.connection.prepare("SELECT f.id,f.size FROM media_files f WHERE f.last_used<?1 AND NOT EXISTS(SELECT 1 FROM operations o WHERE o.state IN ('queued','sending') AND instr(o.payload,f.id)>0)")?;
        let rows = q
            .query_map([cutoff], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as u64))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(q);
        let mut freed = 0;
        for (id, size) in rows {
            let path = self.path(&id)?;
            match fs::remove_file(path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => continue,
            }
            db.connection.execute("UPDATE attachments SET cache_key=NULL,state=CASE WHEN state='recalled' THEN state ELSE 'pending' END WHERE cache_key=?1",[&id])?;
            db.connection
                .execute("DELETE FROM media_files WHERE id=?1", [&id])?;
            freed += size;
            let thumbnail = self.root.join(format!("{THUMBNAIL_PREFIX}{id}"));
            if let Ok(meta) = fs::metadata(&thumbnail)
                && fs::remove_file(thumbnail).is_ok()
            {
                freed += meta.len();
            }
        }
        // Partial files never become visible assets. Keep active downloads and collect abandoned ones.
        for entry in fs::read_dir(&self.root)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().to_string();
            if let Some(id) = name.strip_prefix(THUMBNAIL_PREFIX)
                && valid_id(id)
                && !self.path(id)?.is_file()
            {
                let _ = fs::remove_file(entry.path());
                continue;
            }
            if !valid_id(&name) {
                continue;
            }
            let known:bool=db.connection.query_row("SELECT EXISTS(SELECT 1 FROM media_files WHERE id=?1) OR EXISTS(SELECT 1 FROM operations WHERE state IN ('queued','sending') AND instr(payload,?1)>0)",[&name],|r|r.get(0))?;
            if !known
                && entry
                    .metadata()?
                    .modified()
                    .ok()
                    .and_then(|m| m.elapsed().ok())
                    .is_some_and(|age| age.as_secs() > 3600)
            {
                let _ = fs::remove_file(self.path(&name)?);
            }
        }
        Ok(freed)
    }

    pub(crate) fn thumbnail_response(
        db: &Mutex<Database>,
        id: &str,
        attachment_id: &str,
    ) -> Result<tauri::http::Response<Vec<u8>>, CoreError> {
        let authorize = |db: &Database| {
            let (size, last_used) = db
                .connection
                .query_row(
                    "SELECT f.size,f.last_used FROM attachments a
                 JOIN messages m ON m.id=a.message_id
                 JOIN media_files f ON f.id=a.cache_key
                 WHERE a.id=?1 AND f.id=?2 AND a.state='ready' AND m.recalled=0
                   AND a.kind IN ('image','sticker') AND f.kind='image'",
                    params![attachment_id, id],
                    |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)),
                )
                .optional()?
                .filter(|(size, _)| (1..=MAX_BYTES as i64).contains(size))
                .ok_or(CoreError::Invalid)?;
            touch_media(db, id, last_used)?;
            Ok::<_, CoreError>(size as u64)
        };
        let (store, size) = {
            let db = db.lock().map_err(|_| CoreError::Storage)?;
            let store = db.media_store.clone().ok_or(CoreError::Storage)?;
            (store, authorize(&db)?)
        };
        let path = store.root.join(format!("{THUMBNAIL_PREFIX}{id}"));
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                let original = fs::File::open(store.path(id)?)?;
                let mut input = Vec::new();
                original.take(size + 1).read_to_end(&mut input)?;
                if input.len() as u64 != size {
                    return Err(CoreError::Invalid);
                }
                let bytes = crate::image_decode::attachment_thumbnail(&input)?;
                let mut temp = tempfile::NamedTempFile::new_in(&store.root)?;
                temp.write_all(&bytes)?;
                {
                    let db = db.lock().map_err(|_| CoreError::Storage)?;
                    // Retention or recall may have removed access while the image was decoding.
                    authorize(&db)?;
                }
                if let Err(e) = temp.persist_noclobber(path)
                    && e.error.kind() != std::io::ErrorKind::AlreadyExists
                {
                    return Err(e.error.into());
                }
                bytes
            }
            Err(e) => return Err(e.into()),
        };
        // Recheck access after disk work, including a concurrent recall of a cached thumbnail.
        {
            let db = db.lock().map_err(|_| CoreError::Storage)?;
            authorize(&db)?;
        }
        tauri::http::Response::builder()
            .header("Content-Type", "image/webp")
            .header("Content-Length", bytes.len())
            .header("X-Content-Type-Options", "nosniff")
            .header("Cache-Control", "no-store")
            .header("Content-Security-Policy", "default-src 'none'")
            .header("Access-Control-Allow-Origin", "*")
            .body(bytes)
            .map_err(|_| CoreError::Storage)
    }

    pub(crate) fn prepare_read(&self, db: &Database, id: &str) -> Result<MediaRead, CoreError> {
        let last_used: i64 = db.connection.query_row("SELECT f.last_used FROM media_files f WHERE f.id=?1 AND (f.purpose IN ('upload','thumbnail') OR EXISTS(SELECT 1 FROM attachments a WHERE a.cache_key=f.id AND a.state='ready') OR EXISTS(SELECT 1 FROM avatar_cache a WHERE a.file_id=f.id))",[id],|r|r.get(0)).optional()?.ok_or(CoreError::Invalid)?;
        let metadata = self.metadata(db, id)?;
        if !["image", "video", "audio"].contains(&metadata.kind.as_str()) {
            return Err(CoreError::Invalid);
        }
        let size = metadata.size as u64;
        if size == 0 || size > MAX_BYTES {
            return Err(CoreError::Invalid);
        }
        touch_media(db, id, last_used)?;
        Ok(MediaRead {
            path: self.path(id)?,
            metadata,
        })
    }
}

impl MediaRead {
    // This owned request contains no database reference or mutex guard.
    pub(crate) fn response(
        self,
        range: Option<&str>,
    ) -> Result<tauri::http::Response<Vec<u8>>, CoreError> {
        let size = self.metadata.size as u64;
        let (start, end, partial) = parse_range(range, size)?;
        let mut file = fs::File::open(self.path)?;
        if file.metadata()?.len() != size {
            return Err(CoreError::Invalid);
        }
        file.seek(SeekFrom::Start(start))?;
        let mut bytes = Vec::new();
        file.take(end - start + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 != end - start + 1 {
            return Err(CoreError::Invalid);
        }
        let mut response = tauri::http::Response::builder()
            .status(if partial { 206 } else { 200 })
            .header("Content-Type", self.metadata.mime)
            .header("Accept-Ranges", "bytes")
            .header("Content-Length", bytes.len())
            .header("X-Content-Type-Options", "nosniff")
            .header("Cache-Control", "no-store")
            .header("Content-Security-Policy", "default-src 'none'")
            .header("Access-Control-Allow-Origin", "*");
        if partial {
            response = response.header("Content-Range", format!("bytes {start}-{end}/{size}"));
        }
        response.body(bytes).map_err(|_| CoreError::Storage)
    }
}
pub fn unix_seconds() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}
#[cfg(debug_assertions)]
pub fn binary_diagnostics(db: &Database) {
    let result = (|| -> Result<Vec<serde_json::Value>, CoreError> {
        let Some(store) = &db.media_store else {
            return Ok(vec![]);
        };
        let mut query=db.connection.prepare("SELECT a.kind,a.mime,a.state,a.cache_key,m.content_type FROM attachments a JOIN messages m ON m.id=a.message_id JOIN conversations c ON c.id=m.conversation_id JOIN accounts p ON p.id=c.account_id WHERE p.platform='zalo' AND lower(a.filename) LIKE '%.bin' LIMIT 30")?;
        let rows = query
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, Option<String>>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, Option<String>>(3)?,
                    r.get::<_, String>(4)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows.into_iter().map(|(kind,mime,state,id,content)|{
            let mut header=[0u8;4096];
            let n=id.and_then(|id|store.path(&id).ok()).and_then(|p|fs::File::open(p).ok()).and_then(|mut f|f.read(&mut header).ok()).unwrap_or(0);
            let detected=if n>0 {Some(detect(&header[..n],"data.bin").0)}else{None};
            let format=if n>=12 && &header[4..8]==b"ftyp" {match &header[8..12]{b"avif"|b"avis"=>"avif",b"heic"|b"heix"|b"mif1"=>"heif",_=>"iso_media"}}else if n>0&&header[0]==b'<'{"markup"}else{"other"};
            serde_json::json!({"kind":kind,"mime":mime,"state":state,"messageKind":content,"detectedMime":detected,"format":format,"cached":n>0})
        }).collect())
    })();
    let value = match result {
        Ok(rows) => {
            serde_json::json!({"pid":std::process::id(),"storageError":false,"samples":rows})
        }
        Err(_) => serde_json::json!({"pid":std::process::id(),"storageError":true}),
    };
    let _ = fs::write(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/binary-media-runtime.json"),
        value.to_string(),
    );
}
fn parse_range(range: Option<&str>, size: u64) -> Result<(u64, u64, bool), CoreError> {
    if size == 0 {
        return Err(CoreError::Invalid);
    }
    let Some(range) = range else {
        return Ok((0, size - 1, false));
    };
    let value = range.strip_prefix("bytes=").ok_or(CoreError::Invalid)?;
    if value.contains(',') {
        return Err(CoreError::Invalid);
    }
    let (a, b) = value.split_once('-').ok_or(CoreError::Invalid)?;
    if a.is_empty() {
        let length: u64 = b.parse().map_err(|_| CoreError::Invalid)?;
        if length == 0 {
            return Err(CoreError::Invalid);
        }
        return Ok((size.saturating_sub(length), size - 1, true));
    }
    let start: u64 = a.parse().map_err(|_| CoreError::Invalid)?;
    let end = if b.is_empty() {
        size - 1
    } else {
        b.parse::<u64>()
            .map_err(|_| CoreError::Invalid)?
            .min(size - 1)
    };
    if start >= size || end < start {
        return Err(CoreError::Invalid);
    }
    Ok((start, end, true))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::ImageEncoder;

    #[test]
    fn media_reads_finish_while_database_is_locked_and_preserve_ranges() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.db")).unwrap();
        let store = db.media_store.clone().unwrap();
        let mut original = Vec::new();
        image::codecs::png::PngEncoder::new(&mut original)
            .write_image(&[127; 16], 2, 2, image::ExtendedColorType::Rgba8)
            .unwrap();
        let file = store
            .stage(&mut db, "test.png", &original, "upload")
            .unwrap();
        let full = store.prepare_read(&db, &file.id).unwrap();
        let range = store.prepare_read(&db, &file.id).unwrap();
        let db = Mutex::new(db);
        let guard = db.lock().unwrap();
        let (send, receive) = std::sync::mpsc::channel();
        let reader = std::thread::spawn(move || {
            send.send((full.response(None), range.response(Some("bytes=2-5"))))
                .unwrap();
        });
        // Both disk reads and response construction must finish while another caller owns SQLite.
        let result = receive.recv_timeout(std::time::Duration::from_secs(2));
        guard
            .connection
            .execute(
                "INSERT INTO app_settings VALUES('media-read-test','ok')",
                [],
            )
            .unwrap();
        drop(guard);
        reader.join().unwrap();
        let (full, range) = result.expect("media read waited for the database");
        let full = full.unwrap();
        assert_eq!(full.status(), 200);
        assert_eq!(full.headers()["Content-Type"], "image/png");
        assert_eq!(full.headers()["Cache-Control"], "no-store");
        assert_eq!(full.body(), &original);
        let range = range.unwrap();
        assert_eq!(range.status(), 206);
        assert_eq!(
            range.headers()["Content-Range"],
            format!("bytes 2-5/{}", original.len())
        );
        assert_eq!(range.body(), &original[2..6]);

        let mut db = db.lock().unwrap();
        let stale = store.prepare_read(&db, &file.id).unwrap();
        fs::write(store.path(&file.id).unwrap(), b"short").unwrap();
        assert!(stale.response(None).is_err());
        let missing = store.prepare_read(&db, &file.id).unwrap();
        fs::remove_file(store.path(&file.id).unwrap()).unwrap();
        assert!(missing.response(None).is_err());
        let private = store
            .stage(&mut db, "private.png", &original, "cache")
            .unwrap();
        assert!(store.prepare_read(&db, &private.id).is_err());
    }

    #[test]
    fn repeated_media_reads_only_touch_stale_metadata() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.db")).unwrap();
        let store = db.media_store.clone().unwrap();
        let mut original = Vec::new();
        image::codecs::png::PngEncoder::new(&mut original)
            .write_image(&[127; 16], 2, 2, image::ExtendedColorType::Rgba8)
            .unwrap();
        let file = store
            .stage(&mut db, "test.png", &original, "upload")
            .unwrap();
        db.connection
            .execute("UPDATE media_files SET last_used=0 WHERE id=?1", [&file.id])
            .unwrap();
        let changes = db.connection.total_changes();
        store
            .prepare_read(&db, &file.id)
            .unwrap()
            .response(Some("bytes=0-7"))
            .unwrap();
        assert_eq!(db.connection.total_changes(), changes + 1);
        for _ in 0..10 {
            store
                .prepare_read(&db, &file.id)
                .unwrap()
                .response(None)
                .unwrap();
        }
        assert_eq!(db.connection.total_changes(), changes + 1);
    }

    #[test]
    fn attachment_thumbnail_is_bounded_cached_and_scoped_to_ready_media() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.db")).unwrap();
        db.seed_fixture().unwrap();
        let store = db.media_store.clone().unwrap();
        let mut original = Vec::new();
        image::codecs::png::PngEncoder::new(&mut original)
            .write_image(
                &vec![127; 1024 * 512 * 4],
                1024,
                512,
                image::ExtendedColorType::Rgba8,
            )
            .unwrap();
        let file = store
            .stage(&mut db, "test.png", &original, "cache")
            .unwrap();
        let attachment = uuid::Uuid::new_v4().to_string();
        db.connection
            .execute(
                "INSERT INTO attachments(id,message_id,kind,filename,state,cache_key)
             VALUES(?1,'fixture-m-user-message','image','test.png','ready',?2)",
                params![attachment, file.id],
            )
            .unwrap();
        let db = Mutex::new(db);
        assert!(MediaStore::thumbnail_response(&db, &file.id, "other-attachment").is_err());
        let response = MediaStore::thumbnail_response(&db, &file.id, &attachment).unwrap();
        assert_eq!(response.headers()["Content-Type"], "image/webp");
        let thumbnail = image::load_from_memory(response.body())
            .unwrap()
            .into_rgba8();
        assert_eq!(thumbnail.dimensions(), (512, 256));
        assert_eq!(thumbnail.get_pixel(0, 0).0, [127; 4]);
        let sidecar = store.root.join(format!("{THUMBNAIL_PREFIX}{}", file.id));
        assert_eq!(fs::read(&sidecar).unwrap(), *response.body());
        assert_eq!(fs::read(store.path(&file.id).unwrap()).unwrap(), original);
        let changes = db.lock().unwrap().connection.total_changes();
        let cached = MediaStore::thumbnail_response(&db, &file.id, &attachment).unwrap();
        assert_eq!(db.lock().unwrap().connection.total_changes(), changes);
        assert_eq!(cached.body(), response.body());
        let connection = db.lock().unwrap();
        connection
            .connection
            .execute(
                "UPDATE attachments SET state='recalled' WHERE id=?1",
                [&attachment],
            )
            .unwrap();
        drop(connection);
        assert!(MediaStore::thumbnail_response(&db, &file.id, &attachment).is_err());
        let mut connection = db.lock().unwrap();
        assert_eq!(
            store.cleanup(&mut connection, true).unwrap(),
            original.len() as u64 + response.body().len() as u64
        );
        assert!(!sidecar.exists());
    }
    #[test]
    fn ranges_and_names_reject_unsafe_inputs() {
        assert_eq!(parse_range(Some("bytes=2-5"), 10).unwrap(), (2, 5, true));
        assert_eq!(parse_range(Some("bytes=-4"), 10).unwrap(), (6, 9, true));
        for range in [
            "bytes=11-",
            "bytes=5-2",
            "bytes=0-1,4-5",
            "bytes=-0",
            "other=1-2",
        ] {
            assert!(parse_range(Some(range), 10).is_err());
        }
        assert!(parse_range(None, 0).is_err());
        assert_eq!(safe_name("../../CON.txt"), "attachment");
        assert_eq!(safe_name("C:\\private\\photo.png"), "photo.png");
    }
    #[test]
    fn cache_hash_limits_ttl_and_active_content() {
        let root = tempfile::tempdir().unwrap();
        let mut db = Database::open(&root.path().join("inbox.db")).unwrap();
        let store = db.media_store.clone().unwrap();
        assert!(store.path("../private").is_err());
        assert!(store.stage(&mut db, "empty", b"", "upload").is_err());
        assert!(
            store
                .stage(&mut db, "large", &vec![0; MAX_BYTES as usize + 1], "upload")
                .is_err()
        );
        let file = store
            .stage(&mut db, "test.txt", b"hello", "upload")
            .unwrap();
        assert_eq!(file.kind, "file");
        assert!(store.verify(&db, &file.id).is_ok());
        fs::write(store.path(&file.id).unwrap(), b"other").unwrap();
        assert!(store.verify(&db, &file.id).is_err());
        assert_eq!(detect(b"<svg onload='alert(1)'/>", "test.svg").1, "file");
        db.connection
            .execute("UPDATE media_files SET last_used=0", [])
            .unwrap();
        store.cleanup(&mut db, false).unwrap();
        assert!(store.path(&file.id).unwrap().exists());
        db.set_retention_days(7).unwrap();
        store.cleanup(&mut db, false).unwrap();
        assert!(!store.path(&file.id).unwrap().exists());
    }
}
