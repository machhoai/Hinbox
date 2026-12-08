use crate::{
    domain::check_version,
    error::{AppError, CoreError},
    media_store::MAX_BYTES,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use image::{DynamicImage, ImageDecoder, ImageFormat};
use std::{
    fs::File,
    io::{Cursor, Read, Write},
    path::{Path, PathBuf},
};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

const FILE_NAME: &str = "conversation-wallpaper.jpg";
const DISPLAY_EDGE: u32 = 1920;

fn wallpaper_path(root: &Path, group_id: Option<&str>) -> Result<PathBuf, CoreError> {
    let Some(id) = group_id else {
        return Ok(root.join(FILE_NAME));
    };
    let suffix = id.strip_prefix("group-").ok_or(CoreError::Invalid)?;
    if suffix.is_empty()
        || suffix.len() > 64
        || !suffix
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return Err(CoreError::Invalid);
    }
    Ok(root.join("group-wallpapers").join(format!("{id}.jpg")))
}

fn image_data(bytes: &[u8]) -> String {
    format!("data:image/jpeg;base64,{}", STANDARD.encode(bytes))
}

fn read_image(path: &Path) -> Result<Vec<u8>, CoreError> {
    let file = File::open(path)?;
    if !file.metadata()?.is_file() {
        return Err(CoreError::Invalid);
    }
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(CoreError::TooLarge);
    }
    Ok(bytes)
}

fn import_wallpaper(source: &Path, destination: &Path) -> Result<String, CoreError> {
    let bytes = read_image(source)?;
    let mut reader = image::ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    if !matches!(
        reader.format(),
        Some(ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::WebP)
    ) {
        return Err(CoreError::Invalid);
    }
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(16_384);
    limits.max_image_height = Some(16_384);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|_| CoreError::Invalid)?;
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > 32_000_000
        || decoder.total_bytes() > 128 * 1024 * 1024
    {
        return Err(CoreError::TooLarge);
    }
    let orientation = decoder.orientation().map_err(|_| CoreError::Invalid)?;
    let mut image = DynamicImage::from_decoder(decoder).map_err(|_| CoreError::Invalid)?;
    image.apply_orientation(orientation);
    if image.width() > DISPLAY_EDGE || image.height() > DISPLAY_EDGE {
        image = image.resize(
            DISPLAY_EDGE,
            DISPLAY_EDGE,
            image::imageops::FilterType::Triangle,
        );
    }
    let mut optimized = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut optimized, 85)
        .encode_image(&DynamicImage::ImageRgb8(image.into_rgb8()))
        .map_err(|_| CoreError::Invalid)?;

    let root = destination.parent().ok_or(CoreError::Storage)?;
    std::fs::create_dir_all(root)?;
    let mut staging = tempfile::NamedTempFile::new_in(root)?;
    staging.write_all(&optimized)?;
    staging.as_file().sync_all()?;
    staging
        .persist(destination)
        .map_err(|error| CoreError::from(error.error))?;
    Ok(image_data(&optimized))
}

fn load_wallpaper(path: &Path) -> Result<Option<String>, CoreError> {
    if !path.try_exists()? {
        return Ok(None);
    }
    let bytes = read_image(path)?;
    Ok(Some(image_data(&bytes)))
}

#[tauri::command]
pub async fn get_conversation_wallpaper(
    version: u8,
    app: tauri::AppHandle,
    group_id: Option<String>,
) -> Result<Option<String>, AppError> {
    check_version(version)?;
    let root = app
        .path()
        .app_local_data_dir()
        .map_err(|_| CoreError::Storage)?;
    let path = wallpaper_path(&root, group_id.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || load_wallpaper(&path))
        .await
        .map_err(|_| CoreError::Storage)?
        .map_err(Into::into)
}

#[tauri::command]
pub async fn pick_conversation_wallpaper(
    version: u8,
    app: tauri::AppHandle,
    group_id: Option<String>,
) -> Result<Option<String>, AppError> {
    check_version(version)?;
    let root = app
        .path()
        .app_local_data_dir()
        .map_err(|_| CoreError::Storage)?;
    let path = wallpaper_path(&root, group_id.as_deref())?;
    let title = if group_id.is_some() {
        "Chọn ảnh nền nhóm"
    } else {
        "Chọn ảnh nền chung"
    };
    tauri::async_runtime::spawn_blocking(move || {
        let Some(source) = app
            .dialog()
            .file()
            .set_title(title)
            .add_filter("Ảnh JPG, PNG và WebP", &["jpg", "jpeg", "png", "webp"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        import_wallpaper(&source.into_path().map_err(|_| CoreError::Invalid)?, &path).map(Some)
    })
    .await
    .map_err(|_| CoreError::Storage)?
    .map_err(Into::into)
}

#[tauri::command]
pub async fn clear_conversation_wallpaper(
    version: u8,
    app: tauri::AppHandle,
    group_id: Option<String>,
) -> Result<(), AppError> {
    check_version(version)?;
    let root = app
        .path()
        .app_local_data_dir()
        .map_err(|_| CoreError::Storage)?;
    let path = wallpaper_path(&root, group_id.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || match std::fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(CoreError::from(error)),
    })
    .await
    .map_err(|_| CoreError::Storage)?
    .map_err(Into::into)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn group_wallpapers_use_separate_paths_from_other_groups_and_the_common_image() {
        let folder = tempfile::tempdir().unwrap();
        let common = wallpaper_path(folder.path(), None).unwrap();
        let work = wallpaper_path(folder.path(), Some("group-work")).unwrap();
        let home = wallpaper_path(folder.path(), Some("group-home")).unwrap();
        assert_eq!(common, folder.path().join(FILE_NAME));
        assert!(load_wallpaper(&work).unwrap().is_none());
        assert!(wallpaper_path(folder.path(), Some("group-../other")).is_err());
        assert!(wallpaper_path(folder.path(), Some("group-")).is_err());
        assert!(wallpaper_path(folder.path(), Some("group-work:other")).is_err());

        let source = folder.path().join("source.png");
        DynamicImage::new_rgb8(10, 10).save(&source).unwrap();
        let common_data = import_wallpaper(&source, &common).unwrap();
        let group_data = import_wallpaper(&source, &work).unwrap();
        assert_eq!(load_wallpaper(&work).unwrap(), Some(group_data));
        assert!(load_wallpaper(&home).unwrap().is_none());
        std::fs::remove_file(&work).unwrap();
        assert!(load_wallpaper(&work).unwrap().is_none());
        assert_eq!(load_wallpaper(&common).unwrap(), Some(common_data));
    }

    #[test]
    fn wallpaper_is_resized_persisted_and_kept_if_replacement_is_invalid() {
        let folder = tempfile::tempdir().unwrap();
        let original = folder.path().join("original.png");
        let wallpaper = folder.path().join(FILE_NAME);
        DynamicImage::new_rgb8(2000, 32).save(&original).unwrap();
        let data = import_wallpaper(&original, &wallpaper).unwrap();
        assert_eq!(image::open(&wallpaper).unwrap().width(), DISPLAY_EDGE);
        assert_eq!(
            load_wallpaper(&wallpaper).unwrap().as_deref(),
            Some(data.as_str())
        );
        std::fs::write(&original, b"not an image").unwrap();
        assert!(import_wallpaper(&original, &wallpaper).is_err());
        assert_eq!(
            load_wallpaper(&wallpaper).unwrap().as_deref(),
            Some(data.as_str())
        );
    }
}
