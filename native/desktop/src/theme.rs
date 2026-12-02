//! The Desk's colours from `src/desk.css`, with Windows' own Segoe UI font.
//! Like the web Desk, the app stays dark: stone when Windows is in light mode, and dollar green when it is in dark mode.
//! Lime marks focus and the main action. Green and red only mean gains and losses.
use eframe::egui::{
    Color32, Context, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Stroke,
    TextStyle, Theme, Visuals, vec2,
};
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicU8, Ordering};

const fn rgb(hex: u32) -> Color32 {
    Color32::from_rgb((hex >> 16) as u8, (hex >> 8) as u8, hex as u8)
}

/// The colours that change with Windows' light or dark mode.
struct Paper {
    bg: Color32,
    panel: Color32,
    sunk: Color32,
    ink: Color32,
    muted: Color32,
    line: Color32,
    cell: Color32,
}

const STONE: Paper = Paper {
    bg: rgb(0x141713),
    panel: rgb(0x1b1f1a),
    sunk: rgb(0x262b24),
    ink: rgb(0xf2f3e8),
    muted: rgb(0xb0b6a6),
    line: rgb(0x434a3f),
    cell: rgb(0x262d24),
};

const DOLLAR: Paper = Paper {
    bg: rgb(0x08120d),
    panel: rgb(0x0e1c15),
    sunk: rgb(0x162a1f),
    ink: rgb(0xeff5e6),
    muted: rgb(0xa3b6a6),
    line: rgb(0x2d4b3b),
    cell: rgb(0x1a2f24),
};

pub const UP: Color32 = rgb(0x35c493);
pub const DOWN: Color32 = rgb(0xff8085);
pub const WARN: Color32 = rgb(0xf0b849);
pub const FOCUS: Color32 = rgb(0xdfe650);
pub const BLUE: Color32 = rgb(0x4f8ff7);
pub const ORANGE: Color32 = rgb(0xd97706);
pub const GREEN: Color32 = rgb(0x1fa97f);
/// The main action: lime with dark text, in both modes.
pub const SIGNAL: Color32 = rgb(0xdfe650);
pub const ON_SIGNAL: Color32 = rgb(0x20251f);

/// 0 until the colours are set, then 1 for stone or 2 for dollar green.
static MODE: AtomicU8 = AtomicU8::new(0);

fn paper() -> &'static Paper {
    if MODE.load(Ordering::Relaxed) == 2 {
        &DOLLAR
    } else {
        &STONE
    }
}

pub fn bg() -> Color32 {
    paper().bg
}
pub fn panel() -> Color32 {
    paper().panel
}
pub fn ink() -> Color32 {
    paper().ink
}
pub fn muted() -> Color32 {
    paper().muted
}
pub fn line() -> Color32 {
    paper().line
}
pub fn cell() -> Color32 {
    paper().cell
}

const BOLD: &str = "bold";

pub fn bold(size: f32) -> FontId {
    FontId::new(size, FontFamily::Name(BOLD.into()))
}

pub fn apply(ctx: &Context) {
    let mut fonts = FontDefinitions::default();
    let backup = fonts
        .families
        .get(&FontFamily::Proportional)
        .cloned()
        .unwrap_or_default();
    fonts.families.insert(FontFamily::Name(BOLD.into()), backup);
    // If a Windows font is missing, the app's built-in font is used.
    if let Some(windows) = std::env::var_os("WINDIR") {
        let folder = Path::new(&windows).join("Fonts");
        for (file, family) in [
            ("segoeui.ttf", FontFamily::Proportional),
            ("seguisb.ttf", FontFamily::Name(BOLD.into())),
        ] {
            if let Ok(bytes) = std::fs::read(folder.join(file)) {
                fonts
                    .font_data
                    .insert(file.into(), Arc::new(FontData::from_owned(bytes)));
                fonts
                    .families
                    .entry(family)
                    .or_default()
                    .insert(0, file.into());
            }
        }
    }
    ctx.set_fonts(fonts);
    ctx.all_styles_mut(|style| {
        style.spacing.item_spacing = vec2(8.0, 6.0);
        style.spacing.button_padding = vec2(9.0, 4.0);
        style.spacing.interact_size.y = 28.0;
        // Short, so the app never feels slow. Menus, sections and scrolling use it.
        style.animation_time = 0.15;
        for (text, size) in [
            (TextStyle::Body, 14.0),
            (TextStyle::Button, 14.0),
            (TextStyle::Small, 12.0),
        ] {
            style.text_styles.insert(text, FontId::proportional(size));
        }
        style.text_styles.insert(TextStyle::Heading, bold(18.0));
    });
    follow_windows(ctx);
}

/// Changes the colours when Windows switches between light and dark mode. Cheap to call every frame.
pub fn follow_windows(ctx: &Context) {
    let mode = if ctx.system_theme() == Some(Theme::Dark) {
        2
    } else {
        1
    };
    if MODE.swap(mode, Ordering::Relaxed) == mode {
        return;
    }
    let paper = paper();
    let mut visuals = Visuals::dark();
    visuals.override_text_color = Some(paper.ink);
    visuals.panel_fill = paper.bg;
    visuals.window_fill = paper.sunk;
    visuals.window_stroke = Stroke::new(1.0, paper.line);
    visuals.extreme_bg_color = paper.panel;
    visuals.faint_bg_color = paper.sunk;
    visuals.error_fg_color = DOWN;
    visuals.warn_fg_color = WARN;
    visuals.hyperlink_color = BLUE;
    visuals.selection.bg_fill = paper.line;
    visuals.selection.stroke = Stroke::new(1.0, FOCUS);
    visuals.text_cursor.stroke = Stroke::new(2.0, FOCUS);
    let widgets = &mut visuals.widgets;
    for (look, fill, edge) in [
        (&mut widgets.noninteractive, paper.panel, paper.line),
        (&mut widgets.inactive, paper.sunk, paper.line),
        (&mut widgets.hovered, paper.line, paper.muted),
        (&mut widgets.active, paper.line, FOCUS),
        (&mut widgets.open, paper.line, FOCUS),
    ] {
        look.bg_fill = fill;
        look.weak_bg_fill = fill;
        look.bg_stroke = Stroke::new(1.0, edge);
        look.fg_stroke = Stroke::new(1.0, paper.ink);
        look.corner_radius = CornerRadius::same(4);
    }
    ctx.set_theme(Theme::Dark);
    ctx.set_visuals_of(Theme::Dark, visuals);
}
