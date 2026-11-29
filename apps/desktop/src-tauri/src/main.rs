// Test app for Windows. It opens Monify running on this PC and cannot open any other site.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    io::{Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpStream},
    time::Duration,
};
use tauri::{Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const PORT: u16 = 8793;
const APP: &str = "http://127.0.0.1:8793/app";

/// The window may show only the built-in start screen and Monify on this PC.
fn allowed(url: &Url) -> bool {
    let start_screen = matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    );
    let monify =
        url.scheme() == "http" && url.host_str() == Some("127.0.0.1") && url.port() == Some(PORT);
    start_screen || monify
}

/// Check that Monify is running, not just that some program is using the port.
fn monify_is_running() -> bool {
    let wait = Some(Duration::from_secs(2));
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, PORT));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_secs(2)) else {
        return false;
    };
    if stream.set_read_timeout(wait).is_err() || stream.set_write_timeout(wait).is_err() {
        return false;
    }
    let request =
        format!("GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{PORT}\r\nConnection: close\r\n\r\n");
    let mut reply = String::new();
    stream.write_all(request.as_bytes()).is_ok()
        && stream.take(16 * 1024).read_to_string(&mut reply).is_ok()
        && reply.starts_with("HTTP/1.1 200")
        && reply.contains("\"ok\":true")
        && reply.contains("\"db\":")
}

#[tauri::command(async)]
fn open_monify(window: WebviewWindow) -> Result<(), String> {
    if !monify_is_running() {
        return Err("Monify is not running on this PC.".into());
    }
    let url = Url::parse(APP).map_err(|error| error.to_string())?;
    window.navigate(url).map_err(|error| error.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_monify])
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Monify (test)")
                .inner_size(1280.0, 840.0)
                .min_inner_size(380.0, 600.0)
                .on_navigation(allowed)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the Monify test app could not start");
}
