//! The Desk's colours from `src/desk.css`, with Windows' own Segoe UI font.
use eframe::egui::{
    Color32, Context, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Stroke,
    TextStyle, Theme, Visuals, vec2,
};
use std::path::Path;
use std::sync::Arc;

const fn rgb(hex: u32) -> Color32 {
    Color32::from_rgb((hex >> 16) as u8, (hex >> 8) as u8, hex as u8)
}

pub const BG: Color32 = rgb(0x060d19);
pub const PANEL: Color32 = rgb(0x0c1626);
pub const SUNK: Color32 = rgb(0x111e33);
pub const INK: Color32 = rgb(0xe8eef8);
pub const MUTED: Color32 = rgb(0x93a4be);
pub const LINE: Color32 = rgb(0x24354f);
pub const UP: Color32 = rgb(0x35c493);
pub const DOWN: Color32 = rgb(0xff8085);
pub const WARN: Color32 = rgb(0xf0b849);
pub const FOCUS: Color32 = rgb(0xf6b73c);
pub const BLUE: Color32 = rgb(0x4f8ff7);
pub const ORANGE: Color32 = rgb(0xd97706);
pub const GREEN: Color32 = rgb(0x1fa97f);
pub const CELL: Color32 = rgb(0x162238);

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

    let mut visuals = Visuals::dark();
    visuals.override_text_color = Some(INK);
    visuals.panel_fill = BG;
    visuals.window_fill = SUNK;
    visuals.window_stroke = Stroke::new(1.0, LINE);
    visuals.extreme_bg_color = PANEL;
    visuals.faint_bg_color = SUNK;
    visuals.error_fg_color = DOWN;
    visuals.warn_fg_color = WARN;
    visuals.hyperlink_color = BLUE;
    visuals.selection.bg_fill = LINE;
    visuals.selection.stroke = Stroke::new(1.0, FOCUS);
    let widgets = &mut visuals.widgets;
    for (look, fill, edge) in [
        (&mut widgets.noninteractive, PANEL, LINE),
        (&mut widgets.inactive, SUNK, LINE),
        (&mut widgets.hovered, LINE, MUTED),
        (&mut widgets.active, LINE, FOCUS),
        (&mut widgets.open, LINE, FOCUS),
    ] {
        look.bg_fill = fill;
        look.weak_bg_fill = fill;
        look.bg_stroke = Stroke::new(1.0, edge);
        look.fg_stroke = Stroke::new(1.0, INK);
        look.corner_radius = CornerRadius::same(4);
    }
    ctx.set_theme(Theme::Dark);
    ctx.set_visuals_of(Theme::Dark, visuals);
    ctx.all_styles_mut(|style| {
        style.spacing.item_spacing = vec2(8.0, 6.0);
        style.spacing.button_padding = vec2(9.0, 4.0);
        style.spacing.interact_size.y = 28.0;
        style.animation_time = 0.0;
        for (text, size) in [
            (TextStyle::Body, 14.0),
            (TextStyle::Button, 14.0),
            (TextStyle::Small, 12.0),
        ] {
            style.text_styles.insert(text, FontId::proportional(size));
        }
        style.text_styles.insert(TextStyle::Heading, bold(18.0));
    });
}
