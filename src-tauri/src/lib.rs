use base64::Engine;
use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};

#[derive(Serialize)]
struct PlatformInfo {
    os: &'static str,
    arch: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OfflineStorageSummary {
    total_bytes: u64,
    file_count: usize,
    paths: Vec<String>,
    storage_dir: String,
}

fn sanitize_relative_path(relative_path: &str) -> Result<PathBuf, String> {
    let normalized = relative_path.replace('\\', "/");
    let mut clean = PathBuf::new();
    for comp in Path::new(&normalized).components() {
        match comp {
            Component::Normal(part) => clean.push(part),
            Component::CurDir => {}
            _ => return Err("非法的相对路径".to_string()),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("路径不能为空".to_string());
    }
    Ok(clean)
}

fn offline_root(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    let dir = base.join("offline-resources");
    fs::create_dir_all(&dir).map_err(|e| format!("创建离线目录失败: {e}"))?;
    Ok(dir)
}

fn collect_files(root: &Path, current: &Path, paths: &mut Vec<String>, total_bytes: &mut u64) {
    if let Ok(entries) = fs::read_dir(current) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                collect_files(root, &path, paths, total_bytes);
            } else if let Ok(meta) = entry.metadata() {
                *total_bytes += meta.len();
                if let Ok(rel) = path.strip_prefix(root) {
                    paths.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
}

fn build_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .user_agent("nbu-icicles-reader/0.2.0")
        .build()
        .map_err(|e| format!("初始化网络客户端失败: {e}"))
}

#[tauri::command]
async fn fetch_remote_text(url: String) -> Result<String, String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("仅支持 HTTP/HTTPS 远程地址".to_string());
    }
    let client = build_http_client()?;
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("网络请求失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("远程返回状态码 {}: {}", resp.status(), url));
    }

    resp.text()
        .await
        .map_err(|e| format!("读取响应内容失败: {e}"))
}

#[tauri::command]
async fn download_resource_to_local(
    app: AppHandle,
    url: String,
    relative_path: String,
) -> Result<u64, String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("仅支持 HTTP/HTTPS 远程地址".to_string());
    }
    let rel = sanitize_relative_path(&relative_path)?;
    let root = offline_root(&app)?;
    let dest = root.join(rel);
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    let client = build_http_client()?;
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("下载资源失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("下载返回状态码 {}: {}", resp.status(), url));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("读取资源字节失败: {e}"))?;

    fs::write(&dest, &bytes).map_err(|e| format!("写入本地文件失败: {e}"))?;
    Ok(bytes.len() as u64)
}

#[tauri::command]
fn get_offline_storage_summary(app: AppHandle) -> Result<OfflineStorageSummary, String> {
    let root = offline_root(&app)?;
    let mut paths = Vec::new();
    let mut total_bytes = 0u64;
    collect_files(&root, &root, &mut paths, &mut total_bytes);
    paths.sort();
    Ok(OfflineStorageSummary {
        total_bytes,
        file_count: paths.len(),
        paths,
        storage_dir: root.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn read_local_resource_base64(app: AppHandle, relative_path: String) -> Result<String, String> {
    let rel = sanitize_relative_path(&relative_path)?;
    let dest = offline_root(&app)?.join(rel);
    let bytes = fs::read(&dest).map_err(|e| format!("读取本地离线资源失败: {e}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
fn export_local_resource(
    app: AppHandle,
    relative_path: String,
    filename: Option<String>,
) -> Result<String, String> {
    let rel = sanitize_relative_path(&relative_path)?;
    let src = offline_root(&app)?.join(&rel);
    if !src.exists() {
        return Err("该资源尚未下载到本地，请先下载后再导出".to_string());
    }
    let export_dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("无法获取导出目录: {e}"))?;
    fs::create_dir_all(&export_dir).map_err(|e| format!("创建导出目录失败: {e}"))?;

    let target_name = filename
        .filter(|s| !s.trim().is_empty())
        .or_else(|| src.file_name().map(|n| n.to_string_lossy().to_string()))
        .unwrap_or_else(|| "resource.bin".to_string());

    let safe_name = Path::new(&target_name)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "resource.bin".to_string());

    let dest = export_dir.join(safe_name);
    fs::copy(&src, &dest).map_err(|e| format!("导出文件失败: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}

#[tauri::command]
fn export_and_open_resource(
    app: AppHandle,
    relative_path: String,
    filename: Option<String>,
) -> Result<String, String> {
    use tauri_plugin_opener::OpenerExt;

    let exported = export_local_resource(app.clone(), relative_path, filename)?;
    app.opener()
        .open_path(&exported, None::<&str>)
        .map_err(|e| format!("已导出至 {exported}，但调起应用选择失败: {e}"))?;
    Ok(exported)
}

#[tauri::command]
fn clear_offline_resources(app: AppHandle, prefixes: Option<Vec<String>>) -> Result<u64, String> {
    let root = offline_root(&app)?;
    let mut freed = 0u64;
    if let Some(list) = prefixes {
        for prefix in list {
            if let Ok(rel) = sanitize_relative_path(&prefix) {
                let target = root.join(rel);
                if target.is_file() {
                    if let Ok(meta) = fs::metadata(&target) {
                        freed += meta.len();
                    }
                    let _ = fs::remove_file(&target);
                } else if target.is_dir() {
                    let mut dummy = Vec::new();
                    collect_files(&root, &target, &mut dummy, &mut freed);
                    let _ = fs::remove_dir_all(&target);
                }
            }
        }
    } else {
        let mut dummy = Vec::new();
        collect_files(&root, &root, &mut dummy, &mut freed);
        let _ = fs::remove_dir_all(&root);
        let _ = fs::create_dir_all(&root);
    }
    Ok(freed)
}

#[tauri::command]
fn get_platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            fetch_remote_text,
            download_resource_to_local,
            get_offline_storage_summary,
            read_local_resource_base64,
            export_local_resource,
            export_and_open_resource,
            clear_offline_resources,
            get_platform_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running NBU Icicles Reader");
}
