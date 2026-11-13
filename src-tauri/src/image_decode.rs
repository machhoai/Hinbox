use crate::{
    database::Database,
    error::CoreError,
    media_store::{MAX_BYTES, MediaStore},
};
use image::{DynamicImage, ImageDecoder, ImageEncoder};
use rusqlite::{OptionalExtension, params};
use std::{
    borrow::Cow,
    io::{Cursor, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

pub fn is_jxl(bytes: &[u8]) -> bool {
    infer::get(bytes).is_some_and(|f| f.mime_type() == "image/jxl")
}

pub(crate) fn attachment_thumbnail(bytes: &[u8]) -> Result<Vec<u8>, CoreError> {
    let mut reader = image::ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(16384);
    limits.max_image_height = Some(16384);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|_| CoreError::Invalid)?;
    let (width, height) = decoder.dimensions();
    if width == 0
        || height == 0
        || u64::from(width) * u64::from(height) > 32_000_000
        || decoder.total_bytes() > 128 * 1024 * 1024
    {
        return Err(CoreError::Invalid);
    }
    let orientation = decoder.orientation().map_err(|_| CoreError::Invalid)?;
    let image = DynamicImage::from_decoder(decoder).map_err(|_| CoreError::Invalid)?;
    let mut thumbnail = if width > 512 || height > 512 {
        image.thumbnail(512, 512)
    } else {
        image
    };
    thumbnail.apply_orientation(orientation);
    let mut bytes = Vec::new();
    let encoder = image::codecs::webp::WebPEncoder::new_lossless(&mut bytes);
    // RGBA8 also supports transparency in 16-bit PNGs and animated sticker previews.
    let pixels = thumbnail.into_rgba8();
    encoder
        .write_image(
            &pixels,
            pixels.width(),
            pixels.height(),
            image::ExtendedColorType::Rgba8,
        )
        .map_err(|_| CoreError::Invalid)?;
    Ok(bytes)
}
struct PngBuffer(Vec<u8>);
fn decode_error(stage: &str, error: impl std::fmt::Display) -> CoreError {
    #[cfg(debug_assertions)]
    let _ = std::fs::write(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/image-decode-error.json"),
        serde_json::json!({"stage":stage,"reason":error.to_string()}).to_string(),
    );
    #[cfg(not(debug_assertions))]
    let _ = (stage, error);
    CoreError::Invalid
}
impl Write for PngBuffer {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        if self.0.len().saturating_add(bytes.len()) > MAX_BYTES as usize {
            return Err(std::io::Error::other("converted_image_too_large"));
        }
        self.0.extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}
pub fn browser_image(bytes: &[u8]) -> Result<Cow<'_, [u8]>, CoreError> {
    if !is_jxl(bytes) {
        return Ok(Cow::Borrowed(bytes));
    }
    if bytes.len() > MAX_BYTES as usize {
        return Err(CoreError::Invalid);
    }
    // Keep decompression bounded and serial across downloads/cache repair.
    static DECODE: Mutex<()> = Mutex::new(());
    let _guard = DECODE.lock().map_err(|_| CoreError::Storage)?;
    let mut decoder = jxl_oxide::integration::JxlDecoder::new(Cursor::new(bytes))
        .map_err(|e| decode_error("header", e))?;
    let (width, height) = decoder.dimensions();
    if width == 0
        || height == 0
        || u64::from(width) * u64::from(height) > 32_000_000
        || decoder.total_bytes() > 128 * 1024 * 1024
    {
        return Err(decode_error("dimensions", format!("{width}x{height}")));
    }
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(16384);
    limits.max_image_height = Some(16384);
    limits.max_alloc = Some(256 * 1024 * 1024);
    decoder.set_limits(limits).map_err(|_| CoreError::Invalid)?;
    let icc = decoder.icc_profile().map_err(|_| CoreError::Invalid)?;
    let image = DynamicImage::from_decoder(decoder).map_err(|e| decode_error("pixels", e))?;
    let image = if matches!(
        image.color(),
        image::ColorType::Rgb32F | image::ColorType::Rgba32F
    ) {
        DynamicImage::ImageRgba16(image.to_rgba16())
    } else {
        image
    };
    let mut bytes = PngBuffer(vec![]);
    let mut encoder = image::codecs::png::PngEncoder::new(&mut bytes);
    if let Some(icc) = icc {
        encoder
            .set_icc_profile(icc)
            .map_err(|_| CoreError::Invalid)?;
    }
    image
        .write_with_encoder(encoder)
        .map_err(|e| decode_error("png", e))?;
    Ok(Cow::Owned(bytes.0))
}
pub fn normalize_file(path: &Path) -> Result<(), CoreError> {
    if std::fs::metadata(path)?.len() > MAX_BYTES {
        return Err(CoreError::Invalid);
    }
    let bytes = std::fs::read(path)?;
    if let Cow::Owned(png) = browser_image(&bytes)? {
        std::fs::write(path, png)?;
    }
    Ok(())
}
impl Database {
    pub fn download_image_path(
        &self,
        account: &str,
        operation: &str,
    ) -> Result<Option<PathBuf>, CoreError> {
        let payload:Option<String>=self.connection.query_row("SELECT o.payload FROM operations o JOIN conversations c ON c.id=o.conversation_id WHERE o.id=?1 AND c.account_id=?2 AND o.operation='download' AND o.state='sending'",params![operation,account],|r|r.get(0)).optional()?;
        let Some(payload) = payload else {
            return Ok(None);
        };
        let value: serde_json::Value =
            serde_json::from_str(&payload).map_err(|_| CoreError::Storage)?;
        let id = value["temporaryId"].as_str().ok_or(CoreError::Storage)?;
        Ok(Some(
            self.media_store
                .as_ref()
                .ok_or(CoreError::Storage)?
                .path(id)?,
        ))
    }
}
pub fn repair_cache(db: Arc<Mutex<Database>>) {
    tauri::async_runtime::spawn_blocking(move || {
        let result = (|| -> Result<(usize, usize), CoreError> {
            let (store, rows) = {
                let db = db.lock().map_err(|_| CoreError::Storage)?;
                let store = db.media_store.clone().ok_or(CoreError::Storage)?;
                let mut q=db.connection.prepare("SELECT id,cache_key,filename FROM attachments WHERE state='ready' AND cache_key IS NOT NULL AND (mime='image/jxl' OR lower(filename) LIKE '%.bin')")?;
                let rows = q
                    .query_map([], |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    })?
                    .collect::<Result<Vec<_>, _>>()?;
                (store, rows)
            };
            let mut repaired = 0;
            let mut failed = 0;
            #[cfg(debug_assertions)]
            let mut remaining = rows.len();
            for (attachment, original, name) in rows {
                match repair_one(&db, &store, &attachment, &original, &name) {
                    Ok(true) => repaired += 1,
                    Ok(false) => {}
                    Err(error) => {
                        failed += 1;
                        #[cfg(debug_assertions)]
                        let _ = std::fs::write(
                            Path::new(env!("CARGO_MANIFEST_DIR"))
                                .join("../.g2/bin-image-repair-error.json"),
                            serde_json::json!({"error":error.to_string(),"cachedFileExists":store.path(&original).is_ok_and(|p|p.is_file())}).to_string(),
                        );
                        #[cfg(not(debug_assertions))]
                        let _ = error;
                    }
                }
                #[cfg(debug_assertions)]
                {
                    remaining -= 1;
                    let _=std::fs::write(Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/bin-image-repair.json"),serde_json::json!({"pid":std::process::id(),"complete":false,"repaired":repaired,"failed":failed,"remaining":remaining}).to_string());
                }
            }
            Ok((repaired, failed))
        })();
        #[cfg(debug_assertions)]
        {
            let value = match result {
                Ok((repaired, failed)) => {
                    serde_json::json!({"pid":std::process::id(),"complete":true,"repaired":repaired,"failed":failed})
                }
                Err(_) => serde_json::json!({"pid":std::process::id(),"complete":false}),
            };
            let _ = std::fs::write(
                Path::new(env!("CARGO_MANIFEST_DIR")).join("../.g2/bin-image-repair.json"),
                value.to_string(),
            );
        }
        #[cfg(not(debug_assertions))]
        let _ = result;
    });
}
fn repair_one(
    db: &Arc<Mutex<Database>>,
    store: &MediaStore,
    attachment: &str,
    original: &str,
    name: &str,
) -> Result<bool, CoreError> {
    let path = store.path(original)?;
    let metadata = match std::fs::metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            // A missing cache file is recoverable through the normal scoped download queue.
            let db = db.lock().map_err(|_| CoreError::Storage)?;
            db.connection.execute("UPDATE attachments SET cache_key=NULL,state='pending',updated_at=unixepoch() WHERE id=?1 AND cache_key=?2 AND state='ready'", params![attachment,original])?;
            return Ok(false);
        }
        Err(error) => return Err(error.into()),
    };
    if metadata.len() > MAX_BYTES {
        return Err(CoreError::Invalid);
    }
    let raw = std::fs::read(path)?;
    let bytes = browser_image(&raw)?;
    let (mime, kind) = crate::media_store::detect(&bytes, name);
    if kind != "image" {
        return Ok(false);
    }
    let mut db = db.lock().map_err(|_| CoreError::Storage)?;
    let current: bool = db.connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM attachments WHERE id=?1 AND cache_key=?2 AND state='ready')",
        params![attachment, original],
        |r| r.get(0),
    )?;
    if !current {
        return Ok(false);
    }
    let name = crate::media_store::detected_name(name, &mime);
    let file = if matches!(bytes, Cow::Owned(_)) {
        store.stage(&mut db, &name, &bytes, "cache")?
    } else {
        let mut f = store.metadata(&db, original)?;
        f.name = name.clone();
        f.kind = kind;
        f.mime = mime;
        f
    };
    db.connection.execute(
        "UPDATE media_files SET name=?2,mime=?3,kind='image' WHERE id=?1",
        params![file.id, name, file.mime],
    )?;
    db.connection.execute("UPDATE attachments SET cache_key=?2,filename=?3,mime=?4,kind=CASE WHEN kind='sticker' THEN kind ELSE 'image' END,size=?5,updated_at=unixepoch() WHERE id=?1 AND cache_key=?6 AND state='ready'",params![attachment,file.id,name,file.mime,file.size,original])?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    const JXL: &[u8] = include_bytes!("../../tests/g3/fixtures/square.jxl");
    #[test]
    fn actual_jxl_is_decoded_to_browser_png_without_using_the_filename() {
        assert!(is_jxl(JXL));
        let png = browser_image(JXL).unwrap();
        assert_eq!(
            crate::media_store::detect(&png, "photo.bin"),
            ("image/png".into(), "image".into())
        );
        let image = image::load_from_memory_with_format(&png, image::ImageFormat::Png).unwrap();
        assert!(image.width() > 0 && image.height() > 0);
        assert!(matches!(browser_image(&png).unwrap(), Cow::Borrowed(_)));
        assert!(browser_image(&JXL[..20]).is_err());
    }
    struct Case {
        _temp: tempfile::TempDir,
        db: Arc<Mutex<Database>>,
        store: MediaStore,
        account: String,
        cid: String,
        mid: String,
        attachment: String,
    }
    fn setup() -> Case {
        let temp = tempfile::tempdir().unwrap();
        let mut db = Database::open(&temp.path().join("inbox.sqlite3")).unwrap();
        let account = db.provider_account("zalo", "owner", "Owner").unwrap();
        let row:crate::rich::RichMessage=serde_json::from_value(serde_json::json!({
            "message":{"threadId":"chat","sourceId":"photo","kind":"user","title":"Chat","body":"[Hình ảnh]","contentType":"image","sourceTime":100,"selfSent":false,"historical":true},
            "attachments":[{"sourceKey":"0","kind":"file","name":"[Hình ảnh].bin","mime":null,"size":null,"descriptor":{"type":"url","url":"https://files.zalo.me/image"}},{"sourceKey":"1","kind":"file","name":"document.pdf","mime":null,"size":null,"descriptor":{"type":"url","url":"https://files.zalo.me/document"}}]
        })).unwrap();
        db.ingest_live(
            &account,
            &uuid::Uuid::new_v4().to_string(),
            std::slice::from_ref(&row.message),
        )
        .unwrap();
        let mut vault = crate::vault::Vault::new(temp.path().join("sessions")).unwrap();
        db.ingest_rich_metadata(&account, &[row], &mut vault)
            .unwrap();
        let (cid,mid,attachment)=db.connection.query_row("SELECT m.conversation_id,m.id,a.id FROM messages m JOIN attachments a ON a.message_id=m.id WHERE a.source_key='0'",[],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).unwrap();
        let store = db.media_store.clone().unwrap();
        Case {
            _temp: temp,
            db: Arc::new(Mutex::new(db)),
            store,
            account,
            cid,
            mid,
            attachment,
        }
    }
    #[test]
    fn cached_bin_is_repaired_without_redownload_or_losing_original_bytes() {
        let c = setup();
        let original = {
            let mut db = c.db.lock().unwrap();
            let file = c
                .store
                .stage(&mut db, "[Hình ảnh].bin", JXL, "cache")
                .unwrap();
            db.connection.execute("UPDATE attachments SET cache_key=?2,mime='image/jxl',state='ready' WHERE id=?1",params![c.attachment,file.id]).unwrap();
            file.id
        };
        assert!(repair_one(&c.db, &c.store, &c.attachment, &original, "[Hình ảnh].bin").unwrap());
        let db = c.db.lock().unwrap();
        let messages = db.messages(&c.cid).unwrap();
        let file = messages[0]
            .rich
            .attachments
            .iter()
            .find(|a| a.id == c.attachment)
            .unwrap();
        assert_eq!(file.kind, "image");
        assert_eq!(file.mime.as_deref(), Some("image/png"));
        assert_eq!(file.name, "[Hình ảnh].png");
        let png = file.file_id.as_ref().unwrap();
        assert_ne!(png, &original);
        assert_eq!(
            c.store
                .prepare_read(&db, png)
                .unwrap()
                .response(None)
                .unwrap()
                .headers()["Content-Type"],
            "image/png"
        );
        assert_eq!(
            std::fs::read(c.store.path(&original).unwrap()).unwrap(),
            JXL
        );
        assert_eq!(db.messages(&c.cid).unwrap().len(), 1);
    }
    #[test]
    fn missing_cache_file_becomes_downloadable_again() {
        let c = setup();
        let original = {
            let mut db = c.db.lock().unwrap();
            let file = c.store.stage(&mut db, "photo.bin", JXL, "cache").unwrap();
            db.connection
                .execute(
                    "UPDATE attachments SET cache_key=?2,state='ready' WHERE id=?1",
                    params![c.attachment, file.id],
                )
                .unwrap();
            std::fs::remove_file(c.store.path(&file.id).unwrap()).unwrap();
            file.id
        };
        assert!(!repair_one(&c.db, &c.store, &c.attachment, &original, "photo.bin").unwrap());
        let db = c.db.lock().unwrap();
        let (state, key): (String, Option<String>) = db
            .connection
            .query_row(
                "SELECT state,cache_key FROM attachments WHERE id=?1",
                params![c.attachment],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(state, "pending");
        assert!(key.is_none());
        assert_eq!(db.messages(&c.cid).unwrap().len(), 1);
    }
    #[test]
    fn shared_media_pages_skip_text_and_scope_cursor_to_conversation() {
        let c = setup();
        let db = c.db.lock().unwrap();
        db.connection
            .execute(
                "UPDATE attachments SET kind='image' WHERE id=?1",
                params![c.attachment],
            )
            .unwrap();
        db.connection.execute("INSERT INTO messages(id,conversation_id,source_id,body,source_time,received_time,updated_time,self_sent,content_type,fixture,sender_name,sender_source) SELECT 'new-text',conversation_id,'new-text','text',999999,999999,999999,0,'text',0,'','' FROM messages WHERE id=?1",params![c.mid]).unwrap();
        let page = db.shared_media_page(&c.cid, None, "image").unwrap();
        assert_eq!(page.len(), 1);
        assert_eq!(page[0].id, c.mid);
        assert!(
            db.shared_media_page(&c.cid, Some(&c.mid), "image")
                .unwrap()
                .is_empty()
        );
        assert!(
            db.shared_media_page("other", None, "image")
                .unwrap()
                .is_empty()
        );
        assert!(
            db.shared_media_page("other", Some(&c.mid), "image")
                .unwrap()
                .is_empty()
        );
        assert!(db.shared_media_page(&c.cid, None, "unknown").is_err());
    }
    #[test]
    fn bin_is_automatically_queued_and_downloaded_as_a_displayable_png() {
        let c = setup();
        let mut db = c.db.lock().unwrap();
        db.set_visible_media(Some(c.cid.clone()), vec![c.attachment.clone()])
            .unwrap();
        assert!(
            db.queue_visible_download("other-account")
                .unwrap()
                .is_none()
        );
        let operation_id = db.queue_visible_download(&c.account).unwrap().unwrap();
        let vault = crate::vault::Vault::new(c._temp.path().join("sessions")).unwrap();
        let command = db
            .claim_operation(
                &c.account,
                &vault,
                crate::rich::OperationLane::VisibleDownload(&operation_id),
            )
            .unwrap()
            .unwrap();
        let operation = command["id"].as_str().unwrap();
        let path = db
            .download_image_path(&c.account, operation)
            .unwrap()
            .unwrap();
        std::fs::write(&path, JXL).unwrap();
        normalize_file(&path).unwrap();
        db.settle_operation(&c.account, operation, "accepted", None, None)
            .unwrap();
        let images = db.messages(&c.cid).unwrap();
        let file = images[0]
            .rich
            .attachments
            .iter()
            .find(|a| a.id == c.attachment)
            .unwrap();
        assert_eq!(file.state, "ready");
        assert_eq!(file.kind, "image");
        assert!(file.name.ends_with(".png"));
        assert_eq!(
            images[0]
                .rich
                .attachments
                .iter()
                .find(|a| a.name == "document.pdf")
                .unwrap()
                .state,
            "pending"
        );
    }
}
