use std::path::PathBuf;
use std::process::Command;

pub const TOOLS: &[(&str, &str, &str)] = &[
    ("SCAN", "Screener", "/app/terminal?tab=scan"),
    ("COMP", "Compare assets", "/app/terminal?tab=compare"),
    ("RISK", "Portfolio risk", "/app/terminal?tab=risk"),
    ("LAB", "Strategy lab", "/app/terminal?tab=lab"),
    ("NOTE", "Filings and notes", "/app/terminal?tab=journal"),
    ("EVT", "Event study", "/app/terminal?tab=event"),
    ("SCRIPTS", "Scripts", "/app/scripts"),
    ("PYTHON", "Python lab", "/app/scripts/python"),
    ("GYM", "Quant Gym", "/app/gym"),
    ("AI", "AI connections", "/app/connect"),
    ("VAULT", "Personal vault", "/app/vault"),
    ("HOME", "Full workspace", "/app"),
];

pub fn open(server: &str, code: &str, symbol: Option<&str>) -> Result<(), String> {
    if !crate::platform::HAS_TOOLS {
        return Err("Workspace tools open in the Windows app or in a browser on your PC.".into());
    }
    let (_, _, path) = TOOLS
        .iter()
        .find(|tool| tool.0 == code)
        .ok_or("Unknown tool.")?;
    let mut url = format!("{server}{path}");
    if path.contains("?tab=")
        && let Some(symbol) = symbol
    {
        let encoded: String = symbol
            .bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
                    char::from(b).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect();
        url.push_str(&format!("&symbol={encoded}"));
    }
    let edge = ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"]
        .into_iter()
        .filter_map(std::env::var_os)
        .map(|root| PathBuf::from(root).join("Microsoft/Edge/Application/msedge.exe"))
        .find(|path| path.is_file())
        .ok_or_else(|| {
            format!("Open {url} in your browser. Microsoft Edge could not be located.")
        })?;
    Command::new(edge)
        .arg(format!("--app={url}"))
        .spawn()
        .map(|_| ())
        .map_err(|_| format!("The workspace window could not open. Open {url} in your browser."))
}
