//! The launch film, "What is money?" (about 6.8 s, first open only, skippable). See MOTION_STORY.md.
//! 1. A lime ink drop falls and spreads into the rosette. *What is money?*
//! 2. The camera pulls back: the rosette is on a note, and a corridor of notes hangs behind it.
//!    *Paper. Ink. A promise.*
//! 3. The first note swings aside like a door and the camera flies down the corridor.
//!    *You can't grow it. You can't print it.*
//! 4. One blank note turns to face you, and PRACTICE is inked across it.
//!    *But here, you can practise with it.*
//! 5. The camera dives into its rosette, which opens like an iris onto the app.
use crate::film3d::{self as f, Camera, Face, Note, v3};
use crate::theme;
use eframe::egui::{
    Area, Context, Event, Id, LayerId, Order, Rect, Sense, emath::TSTransform, vec2,
};

const DROP: f64 = 1.4;
const PULL: f64 = 2.8;
const FLY: f64 = 4.4;
const FACE: f64 = 6.0;
const END: f64 = 6.8;
const CORRIDOR: usize = 36;
const LAST_Z: f32 = 34.0;

pub struct Launch {
    start: Option<f64>,
}

/// Whether the intro has been seen on this device. It plays automatically only once.
pub fn seen() -> bool {
    crate::platform::data_dir().is_some_and(|dir| dir.join("intro-seen").exists())
}
pub(crate) fn remember() {
    if let Some(dir) = crate::platform::data_dir() {
        let _ = std::fs::create_dir_all(&dir)
            .and_then(|()| std::fs::write(dir.join("intro-seen"), "1"));
    }
}

impl Launch {
    pub fn new() -> Self {
        remember();
        Self { start: None }
    }

    /// Draws the film over the app. Returns false once it has finished.
    pub fn show(&mut self, ctx: &Context) -> bool {
        let now = ctx.input(|input| input.time);
        let start = *self.start.get_or_insert(now);
        let skip = ctx.input(|input| {
            input.pointer.any_pressed()
                || input
                    .events
                    .iter()
                    .any(|e| matches!(e, Event::Key { pressed: true, .. }))
        });
        if skip && now - start < FACE {
            self.start = Some(now - FACE);
        }
        let t = now - self.start.unwrap_or(now);
        if t >= END {
            ctx.set_transform_layer(LayerId::background(), TSTransform::IDENTITY);
            return false;
        }
        ctx.request_repaint();
        let screen = ctx.content_rect();
        // The app waits underneath, slightly zoomed out, and settles as the iris opens.
        let open = f::ease_out(f::clamp01((t - FACE) / (END - FACE)));
        let scale = 1.06 - 0.06 * open;
        let centre = screen.center().to_vec2();
        ctx.set_transform_layer(
            LayerId::background(),
            TSTransform::new(centre - centre * scale, scale),
        );

        Area::new(Id::unique("launch-film"))
            .order(Order::Foreground)
            .fixed_pos(screen.min)
            .interactable(true)
            .show(ctx, |ui| {
                ui.allocate_rect(screen, Sense::click());
                let painter = ui.painter_at(screen);
                self.draw(&painter, screen, t, open);
            });
        true
    }

    fn draw(&self, painter: &eframe::egui::Painter, screen: Rect, t: f64, open: f32) {
        let bg = theme::bg();
        let ink = theme::ink();
        let lime = theme::FOCUS;
        let k = (screen.width().min(screen.height() * 1.6) / 1000.0).clamp(0.85, 1.6);
        let ring_r = screen.width().min(screen.height()) * 0.16;

        if t >= FACE {
            // The iris: the last note's paper fills the screen and opens from its rosette.
            let radius = f::ease_in_out(open) * screen.width().hypot(screen.height());
            f::iris(painter, screen, screen.center(), radius, f::STONE.0);
            return;
        }
        painter.rect_filled(screen, 0.0, bg);

        // 1. The ink drop and the rosette, drawn flat on the screen.
        if t < DROP + 0.4 {
            let fade_out = 1.0 - f::clamp01((t - DROP) / 0.4);
            let fall = f::ease_in_out(f::clamp01(t / 0.35));
            let drop_y = screen.top() + (screen.center().y - screen.top()) * fall;
            if t < 0.4 {
                painter.circle_filled(eframe::egui::pos2(screen.center().x, drop_y), 7.0 * k, lime);
            }
            let rings = f::ease_out(f::clamp01((t - 0.32) / 1.0));
            f::rosette(
                painter,
                screen.center(),
                ring_r,
                rings,
                t as f32 * 0.25,
                f::fade(lime, fade_out),
                2.0 * k,
            );
        }
        f::caption(
            painter,
            screen,
            "What is money?",
            t,
            (0.25, DROP),
            ink,
            30.0 * k,
        );

        // The 3D world: the first note, the corridor and the last note.
        let mut camera = Camera::new(screen);
        let hero = Note::new(v3(0.0, 0.0, 0.0), f::STONE);
        let rosette_x = hero.width / 2.0 * 0.44;
        // Pull back from the rosette, then fly forward down the corridor.
        let pull = f::ease_in_out(f::clamp01((t - DROP) / (PULL - DROP)));
        let fly = f::ease_in_out(f::clamp01((t - PULL) / (FLY - PULL)));
        let start_z = -(camera.focal * hero.height() * 0.42 / ring_r);
        let z = start_z + (-6.0 - start_z) * pull + (LAST_Z - 4.2 + 6.0) * fly;
        let x = rosette_x * (1.0 - pull);
        camera.pos = v3(x, 0.0, z);
        // The world turns a little as the camera flies, so the depth reads.
        camera.yaw = 0.08 * (fly * std::f32::consts::PI).sin();
        let world = f::clamp01((t - DROP) / 0.3);
        if world <= 0.0 {
            return;
        }

        let mut notes = Vec::new();
        // The first note swings aside like a door as the flight starts.
        let mut hero = hero;
        // It turns on its left edge, like a door hinge, swinging away from the camera.
        hero.yaw = -1.75 * f::ease_in_out(f::clamp01((t - PULL) / 0.6));
        let half = hero.width / 2.0;
        hero.pos = v3(-half + half * hero.yaw.cos(), 0.0, -half * hero.yaw.sin());
        notes.push((
            hero,
            Face {
                rings: 1.0,
                words: true,
                ..Default::default()
            },
            world,
        ));
        for i in 0..CORRIDOR {
            let side = if i % 2 == 0 { -1.0 } else { 1.0 };
            let mut note = Note::new(
                v3(
                    side * (1.7 + f::noise(i, 1.0) * 1.4),
                    (f::noise(i, 2.0) - 0.5) * 2.6,
                    2.5 + i as f32 * 0.85,
                ),
                f::FAMILY[i % f::FAMILY.len()],
            );
            note.yaw = side * (0.75 + f::noise(i, 3.0) * 0.5)
                + (t as f32) * 0.25 * (f::noise(i, 4.0) - 0.5);
            note.pitch = (f::noise(i, 5.0) - 0.5) * 0.5;
            note.roll = (f::noise(i, 6.0) - 0.5) * 0.4;
            notes.push((
                note,
                Face {
                    rings: 1.0,
                    words: true,
                    ..Default::default()
                },
                world,
            ));
        }
        // The last note turns from its back to face you, then PRACTICE is inked across it.
        let mut last = Note::new(v3(0.0, 0.0, LAST_Z), f::STONE);
        last.yaw = std::f32::consts::PI * (1.0 - f::ease_in_out(f::clamp01((t - FLY) / 0.35)));
        let inked = f::clamp01((t - FLY - 0.35) / 0.5);
        // At the end the camera dives into the last note's rosette.
        let dive = f::ease_in_out(f::clamp01((t - (FACE - 0.4)) / 0.4));
        if dive > 0.0 {
            let target = last.at(rosette_x, 0.0) - v3(0.0, 0.0, 0.25);
            camera.pos = camera.pos.lerp(target, dive);
        }
        notes.push((
            last,
            Face {
                rings: 1.0,
                stamp_word: Some(("PRACTICE", inked)),
                ..Default::default()
            },
            1.0,
        ));
        f::draw_all(painter, &camera, &notes, bg);

        f::caption(
            painter,
            screen,
            "Paper. Ink. A promise.",
            t,
            (DROP + 0.1, PULL),
            ink,
            28.0 * k,
        );
        f::caption(
            painter,
            screen,
            "You can't grow it. You can't print it.",
            t,
            (PULL + 0.1, FLY),
            ink,
            26.0 * k,
        );
        f::caption(
            painter,
            screen,
            "But here, you can practise with it.",
            t,
            (FLY + 0.1, FACE + 0.2),
            ink,
            26.0 * k,
        );
        let hint = if cfg!(target_os = "android") {
            "Tap to skip"
        } else {
            "Click or press any key to skip"
        };
        painter.text(
            screen.right_top() + vec2(-16.0, 16.0),
            eframe::egui::Align2::RIGHT_TOP,
            hint,
            eframe::egui::FontId::proportional(12.0),
            f::fade(theme::muted(), 0.8),
        );
    }
}
