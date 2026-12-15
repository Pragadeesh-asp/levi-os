#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! LEVI Leveling in its own Windows window. The app itself is the website, so this window only
//! opens it, keeps it on LEVI's own address and sends every other link to the normal browser.

use tauri::{webview::NewWindowResponse, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const SITE: &str = "levi-levelling.vercel.app";

/// The website, or the start page that ships with this app.
fn ours(url: &Url) -> bool {
    match url.scheme() {
        "https" => matches!(url.host_str(), Some(SITE) | Some("tauri.localhost")),
        "http" => url.host_str() == Some("tauri.localhost"),
        "tauri" | "about" | "blob" => true,
        _ => false,
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let outside = app.handle().clone();
            let popup = app.handle().clone();
            let open = |app: &tauri::AppHandle, url: &Url| {
                if matches!(url.scheme(), "https" | "http" | "mailto") {
                    let _ = app.opener().open_url(url.as_str(), None::<&str>);
                }
            };
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("LEVI Leveling")
                .inner_size(1180.0, 820.0)
                .min_inner_size(360.0, 560.0)
                .center()
                .on_navigation(move |url| {
                    let stay = ours(url);
                    if !stay {
                        open(&outside, url);
                    }
                    stay
                })
                .on_new_window(move |url, _| {
                    open(&popup, &url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("LEVI Leveling could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_site_opens_inside() {
        let yes = |u: &str| ours(&Url::parse(u).unwrap());
        assert!(yes("https://levi-levelling.vercel.app/home"));
        assert!(yes("http://tauri.localhost/index.html"));
        assert!(!yes("http://levi-levelling.vercel.app/home"));
        assert!(!yes("https://levi-levelling.vercel.app.example.com/"));
        assert!(!yes("https://example.com/"));
        assert!(!yes("file:///C:/Windows/"));
    }
}
