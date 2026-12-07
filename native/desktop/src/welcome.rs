//! The wallet film, "the promise is kept" (about 6.5 s after logging in or signing up, skippable).
//! See MOTION_STORY.md. Everything is drawn in 3D with `film3d`.
//! 1. Practice notes orbit the camera like leaves. Sign-up: *It never grows on trees…* Login: *Welcome back.*
//! 2. A wallet rises; the notes arc into it one by one. *…but practice money? Catch!* or *Your practice money waited.*
//! 3. The flap closes and the clasp stamps (the promise).
//! 4. The camera dives into the leather; the balance is inked as masked digits resolve into the real amount.
//!    Sign-up also inks *Issued to <name>*. *Straight into your wallet.*
//! 5. The rosette opens like an iris onto the wallet page.
//!
//! The notes are KellyOS's own design and copy no real banknote.
use crate::film3d::{self as f, Camera, Face, Note, V3, v3};
use crate::theme;
use eframe::egui::{
    Align2, Area, Color32, Context, Event, FontId, Id, LayerId, Order, Painter, Rect, Sense,
    emath::TSTransform, pos2, vec2,
};

const ORBIT: f64 = 1.6;
const CATCH: f64 = 3.4;
const CLOSE: f64 = 4.0;
const INK: f64 = 5.4;
const END: f64 = 6.5;
const WALLET_Z: f32 = 4.0;
/// Wallet leather: a deep chocolate, with a stone-coloured stitch line and a lime clasp.
const LEATHER: Color32 = Color32::from_rgb(0x3a, 0x26, 0x1a);
const LEATHER_EDGE: Color32 = Color32::from_rgb(0x5a, 0x40, 0x2c);
const STITCH: Color32 = Color32::from_rgb(0xcf, 0xcd, 0xbd);

/// The practice balance to count up to, once the account has loaded.
pub struct Balance {
    pub inr: Option<f64>,
    pub usd: Option<f64>,
}

pub struct Welcome {
    start: Option<f64>,
    signup: bool,
    name: String,
}

/// Indian digit grouping: 1000000 becomes 10,00,000.
fn indian(value: f64) -> String {
    let digits = (value.abs().round() as u64).to_string();
    if digits.len() <= 3 {
        return digits;
    }
    // The last three digits form one group; the rest go in pairs.
    let (head, tail) = digits.split_at(digits.len() - 3);
    let mut out = String::new();
    for (i, c) in head.chars().enumerate() {
        if i > 0 && (head.len() - i) % 2 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    format!("{out},{tail}")
}
fn western(value: f64) -> String {
    let digits = (value.abs().round() as u64).to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        let left = digits.len() - i;
        out.push(c);
        if left > 1 && left % 3 == 1 {
            out.push(',');
        }
    }
    out
}
/// Digits are inked left to right; the ones not yet inked show as dots.
fn masked(text: &str, shown: f32) -> String {
    let digits = text.chars().filter(char::is_ascii_digit).count();
    let reveal = (digits as f32 * shown.clamp(0.0, 1.0)).round() as usize;
    let mut seen = 0;
    text.chars()
        .map(|c| {
            if c.is_ascii_digit() {
                seen += 1;
                if seen <= reveal { c } else { '•' }
            } else {
                c
            }
        })
        .collect()
}

impl Welcome {
    pub fn new(signup: bool, name: String) -> Self {
        Self {
            start: None,
            signup,
            name,
        }
    }

    /// True while the film is on screen. When it ends after a sign-up, the app shows the three promises.
    pub fn is_signup(&self) -> bool {
        self.signup
    }

    /// Draws the film over the app. Returns false once it has finished.
    pub fn show(&mut self, ctx: &Context, balance: &Balance) -> bool {
        let now = ctx.input(|input| input.time);
        self.start.get_or_insert(now);
        let skip = ctx.input(|input| {
            input.pointer.any_pressed()
                || input
                    .events
                    .iter()
                    .any(|e| matches!(e, Event::Key { pressed: true, .. }))
        });
        if skip && now - self.start.unwrap_or(now) < INK {
            self.start = Some(now - INK);
        }
        let t = now - self.start.unwrap_or(now);
        if t >= END {
            ctx.set_transform_layer(LayerId::background(), TSTransform::IDENTITY);
            return false;
        }
        ctx.request_repaint();
        let screen = ctx.content_rect();
        let open = f::ease_out(f::clamp01((t - INK) / (END - INK)));
        let scale = 1.08 - 0.08 * open;
        let centre = screen.center().to_vec2();
        ctx.set_transform_layer(
            LayerId::background(),
            TSTransform::new(centre - centre * scale, scale),
        );

        Area::new(Id::unique("wallet-film"))
            .order(Order::Foreground)
            .fixed_pos(screen.min)
            .interactable(true)
            .show(ctx, |ui| {
                // Takes every click, so the app underneath cannot be used until the film ends.
                ui.allocate_rect(screen, Sense::click());
                let painter = ui.painter_at(screen);
                if t >= INK {
                    let radius = f::ease_in_out(open) * screen.width().hypot(screen.height());
                    f::iris(&painter, screen, screen.center(), radius, LEATHER);
                    self.balance_words(&painter, screen, t, (1.0 - open * 3.0).max(0.0), balance);
                } else {
                    self.draw_world(&painter, screen, t);
                    if t >= CLOSE + 0.6 {
                        self.balance_words(&painter, screen, t, 1.0, balance);
                    }
                }
            });
        true
    }

    fn note_count(&self) -> usize {
        if self.signup { 10 } else { 6 }
    }

    /// Where note `i` is at time `t`: orbiting, flying into the wallet, or inside it (None).
    fn note_at(&self, i: usize, t: f64) -> Option<(Note, f32)> {
        let count = self.note_count();
        let (paper_ink, base) = (
            f::FAMILY[i % f::FAMILY.len()],
            i as f32 / count as f32 * std::f32::consts::TAU,
        );
        let angle = base + t as f32 * 0.9;
        let orbit = v3(
            angle.cos() * 2.8,
            (t as f32 * 1.3 + i as f32).sin() * 0.5 + 0.6,
            WALLET_Z + angle.sin() * 2.2,
        );
        let mut note = Note::new(orbit, paper_ink);
        note.yaw = -angle + std::f32::consts::FRAC_PI_2;
        note.roll = (t as f32 * 2.0 + i as f32).sin() * 0.25;
        note.pitch = 0.2;
        // Each note leaves the orbit in turn and arcs into the wallet.
        let leave = ORBIT + i as f64 * ((CATCH - ORBIT - 0.6) / count as f64);
        let fly = f::clamp01((t - leave) / 0.6);
        if fly >= 1.0 {
            return None;
        }
        if fly > 0.0 {
            let e = f::ease_in_out(fly);
            let slot = v3(0.0, -0.35, WALLET_Z + 0.05);
            let leave_t = leave;
            let leave_angle = base + leave_t as f32 * 0.9;
            let from = v3(
                leave_angle.cos() * 2.8,
                0.6,
                WALLET_Z + leave_angle.sin() * 2.2,
            );
            let arc = (fly * std::f32::consts::PI).sin() * 1.4;
            note.pos = from.lerp(slot, e) + v3(0.0, arc, 0.0);
            note.yaw *= 1.0 - e;
            note.roll *= 1.0 - e;
            note.pitch = 0.2 + (-1.1 - 0.2) * e;
            note.width = 2.0 - 0.6 * e;
        }
        Some((note, 1.0))
    }

    fn wallet(&self, t: f64) -> (V3, f32) {
        // Rises from below, then the flap closes (0 = open flat behind, 1 = closed over the front).
        let rise = f::ease_out(f::clamp01((t - (ORBIT - 0.3)) / 0.6));
        let pos = v3(0.0, -6.0 + 5.0 * rise, WALLET_Z);
        let close = f::ease_in_out(f::clamp01((t - CATCH) / 0.45));
        (pos, close)
    }

    fn draw_world(&self, painter: &Painter, screen: Rect, t: f64) {
        let bg = theme::bg();
        let ink = theme::ink();
        let k = (screen.width().min(screen.height() * 1.6) / 1000.0).clamp(0.85, 1.6);
        painter.rect_filled(screen, 0.0, bg);
        let mut camera = Camera::new(screen);
        camera.pos = v3(0.0, 1.6, -4.5);
        camera.pitch = 0.2;
        let (wallet, close) = self.wallet(t);
        let clasp = wallet + v3(0.0, -0.15, -0.06);
        // The dive: from the overview into the clasp.
        let dive = f::ease_in_out(f::clamp01((t - CLOSE) / (INK - CLOSE - 0.2)));
        if dive > 0.0 {
            // Into the leather just above the clasp, so the wallet fills the screen.
            camera.pos = camera.pos.lerp(wallet + v3(0.0, 0.3, -0.3), dive);
            camera.pitch *= 1.0 - dive;
        }

        let (w, h) = (1.7, 1.05);
        let body = [
            wallet + v3(-w, -h, 0.0),
            wallet + v3(w, -h, 0.0),
            wallet + v3(w, h * 0.6, 0.0),
            wallet + v3(-w, h * 0.6, 0.0),
        ];
        let back = [
            wallet + v3(-w, -h, 0.12),
            wallet + v3(w, -h, 0.12),
            wallet + v3(w, h * 0.9, 0.12),
            wallet + v3(-w, h * 0.9, 0.12),
        ];
        // The flap turns on the top edge of the back panel: tilted back while open (-2.6 rad), and
        // hanging just in front of the body when closed (its tip ends 0.02 in front of the front panel).
        let hinge = h * 0.9;
        let length = h;
        let closed = (0.14f32 / length).asin();
        let angle = -2.6 + (2.6 + closed) * close;
        let tip =
            |x: f32| wallet + v3(x, hinge, 0.12) + v3(0.0, -angle.cos(), -angle.sin()) * length;
        let flap = [
            wallet + v3(-w, hinge, 0.12),
            wallet + v3(w, hinge, 0.12),
            tip(w),
            tip(-w),
        ];

        let mut notes: Vec<(Note, Face, f32)> = (0..self.note_count())
            .filter_map(|i| {
                self.note_at(i, t).map(|(note, alpha)| {
                    (
                        note,
                        Face {
                            rings: 1.0,
                            words: true,
                            ..Default::default()
                        },
                        alpha,
                    )
                })
            })
            .collect();
        let wallet_depth = camera.project(wallet).map_or(f32::MAX, |p| p.2);
        // Far notes, then the wallet's back, then notes going in, then the front and flap, then near notes.
        notes.sort_by(|a, b| b.0.depth(&camera).total_cmp(&a.0.depth(&camera)));
        let (far, near): (Vec<_>, Vec<_>) = notes
            .into_iter()
            .partition(|n| n.0.depth(&camera) >= wallet_depth);
        f::draw_all(painter, &camera, &far, bg);
        f::draw_quad(
            painter,
            &camera,
            back,
            f::darken(LEATHER, 0.8),
            Some(LEATHER_EDGE),
            bg,
        );
        f::draw_quad(painter, &camera, body, LEATHER, Some(LEATHER_EDGE), bg);
        // A stitch line just inside the front panel.
        let inset = 0.12;
        let stitch = [
            wallet + v3(-w + inset, -h + inset, -0.01),
            wallet + v3(w - inset, -h + inset, -0.01),
            wallet + v3(w - inset, h * 0.6 - inset, -0.01),
            wallet + v3(-w + inset, h * 0.6 - inset, -0.01),
        ];
        if let Some(points) = stitch
            .iter()
            .map(|p| camera.project(*p).map(|q| q.0))
            .collect::<Option<Vec<_>>>()
        {
            painter.add(eframe::egui::Shape::dashed_line(
                &[points.clone(), vec![points[0]]].concat(),
                eframe::egui::Stroke::new(1.2 * k, f::fade(STITCH, 0.7)),
                6.0,
                5.0,
            ));
        }
        if close > 0.02 {
            f::draw_quad(
                painter,
                &camera,
                flap,
                f::darken(LEATHER, 1.25),
                Some(LEATHER_EDGE),
                bg,
            );
        }
        f::draw_all(painter, &camera, &near, bg);

        // The clasp, and the stamp when the flap closes.
        if let Some((at, scale, _)) = camera.project(clasp) {
            let r = (0.16 * scale).max(4.0);
            // Fades as the camera dives past it, so lime never floods the screen.
            let near = 1.0 - ((r / screen.height() - 0.06) / 0.1).clamp(0.0, 1.0);
            painter.circle_filled(at, r, f::fade(theme::FOCUS, near));
            let stamp = f::clamp01((t - (CATCH + 0.42)) / 0.25);
            if stamp > 0.0 && stamp < 1.0 {
                let ring = r * (2.6 - 1.6 * f::ease_out(stamp));
                f::rosette(
                    painter,
                    at,
                    ring,
                    1.0,
                    0.0,
                    f::fade(theme::FOCUS, 1.0 - stamp),
                    2.0 * k,
                );
            }
        }

        let (first, second) = if self.signup {
            ("It never grows on trees…", "…but practice money? Catch!")
        } else {
            ("Welcome back.", "Your practice money waited.")
        };
        f::caption(painter, screen, first, t, (0.15, ORBIT), ink, 26.0 * k);
        f::caption(painter, screen, second, t, (ORBIT, CLOSE), ink, 26.0 * k);
        let hint = if cfg!(target_os = "android") {
            "Tap to skip"
        } else {
            "Click or press any key to skip"
        };
        painter.text(
            screen.right_top() + vec2(-16.0, 16.0),
            Align2::RIGHT_TOP,
            hint,
            FontId::proportional(12.0),
            f::fade(theme::muted(), 0.8 * (1.0 - dive)),
        );
    }

    /// Inside the wallet: the balance is inked, digit by digit.
    fn balance_words(
        &self,
        painter: &Painter,
        screen: Rect,
        t: f64,
        alpha: f32,
        balance: &Balance,
    ) {
        let k = (screen.width().min(screen.height() * 1.6) / 1000.0).clamp(0.85, 1.6);
        let shown = f::clamp01((t - (CLOSE + 0.6)) / 0.3) * alpha;
        if shown <= 0.0 {
            return;
        }
        let ink = STITCH;
        let c = screen.center();
        let label = if self.signup {
            "Your practice wallet is ready"
        } else {
            "Your practice wallet"
        };
        painter.text(
            c - vec2(0.0, 62.0 * k),
            Align2::CENTER_CENTER,
            label,
            FontId::proportional(18.0 * k),
            f::fade(ink, shown),
        );
        let reveal = f::ease_out(f::clamp01((t - (CLOSE + 0.8)) / 0.8));
        let text = match balance.inr {
            Some(inr) => masked(&format!("₹{}", indian(inr)), reveal),
            None => "₹••,••,•••".to_string(),
        };
        painter.text(
            c,
            Align2::CENTER_CENTER,
            text,
            theme::bold(48.0 * k),
            f::fade(theme::FOCUS, shown),
        );
        if let Some(usd) = balance.usd {
            painter.text(
                c + vec2(0.0, 48.0 * k),
                Align2::CENTER_CENTER,
                masked(&format!("${}", western(usd)), reveal),
                theme::bold(26.0 * k),
                f::fade(ink, shown * 0.9),
            );
        }
        if self.signup && !self.name.is_empty() {
            let line = format!("Issued to {}", self.name);
            let count = (line.chars().count() as f32 * f::clamp01((t - (CLOSE + 1.2)) / 0.5))
                .round() as usize;
            let part: String = line.chars().take(count).collect();
            painter.text(
                c + vec2(0.0, 86.0 * k),
                Align2::CENTER_CENTER,
                part,
                FontId::proportional(16.0 * k),
                f::fade(ink, shown),
            );
        }
        painter.text(
            c + vec2(0.0, 116.0 * k),
            Align2::CENTER_CENTER,
            "Virtual money for practice, not real money",
            FontId::proportional(13.0 * k),
            f::fade(ink, shown * 0.7),
        );
        let words = "Straight into your wallet.";
        let y = screen.bottom() - (screen.height() * 0.14).clamp(56.0, 130.0);
        painter.text(
            pos2(c.x, y),
            Align2::CENTER_CENTER,
            words,
            theme::bold(26.0 * k),
            f::fade(ink, shown),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::{indian, masked, western};

    #[test]
    fn groups_rupees_the_indian_way_and_dollars_the_western_way() {
        assert_eq!(indian(1_000_000.0), "10,00,000");
        assert_eq!(indian(999.0), "999");
        assert_eq!(indian(1000.0), "1,000");
        assert_eq!(indian(12_345_678.0), "1,23,45,678");
        assert_eq!(western(10_000.0), "10,000");
        assert_eq!(western(1_234_567.0), "1,234,567");
    }

    #[test]
    fn masked_digits_are_inked_left_to_right() {
        assert_eq!(masked("₹10,00,000", 0.0), "₹••,••,•••");
        assert_eq!(masked("₹10,00,000", 1.0), "₹10,00,000");
        assert_eq!(masked("$10,000", 0.4), "$10,•••");
    }
}
