//! Three promises: shown once, after the first sign-up film. See MOTION_STORY.md.
//! Each stop is one colour from the rupee-note family with one practice note turning in 3D and tilting
//! toward the pointer (or finger). The next stop opens like an iris from the note's rosette.
use crate::film3d::{self as f, Camera, Face, Note, v3};
use eframe::egui::{
    Align2, Area, Button, Color32, Context, FontId, Id, Key, Order, RichText, Sense, pos2, vec2,
};

struct Stop {
    background: (Color32, Color32),
    note: (Color32, Color32),
    title: &'static str,
    body: &'static str,
}

const STOPS: [Stop; 3] = [
    Stop {
        background: f::STONE,
        note: f::PAPER,
        title: "Money is a promise.",
        body: "Here, the promise is practice: ₹10,00,000 and $10,000, all virtual.",
    },
    Stop {
        background: f::BLUE,
        note: f::YELLOW,
        title: "Every price is two people disagreeing.",
        body: "One thinks it's cheap. One thinks it's dear. The Desk shows you both.",
    },
    Stop {
        background: f::YELLOW,
        note: f::MAGENTA,
        title: "Make your mistakes on paper.",
        body: "Test a strategy here for a week or more. Then decide if it is worth taking to your own broker.",
    },
];
const IRIS: f64 = 0.36;

pub enum Outcome {
    Showing,
    /// Closed with Skip, or after the last stop without the tour.
    Done,
    /// "Start the tour" was chosen.
    Tour,
}

pub struct Promises {
    stop: usize,
    changed_at: Option<f64>,
}

impl Promises {
    pub fn new() -> Self {
        Self {
            stop: 0,
            changed_at: None,
        }
    }

    pub fn show(&mut self, ctx: &Context) -> Outcome {
        let now = ctx.input(|input| input.time);
        let changed_at = *self.changed_at.get_or_insert(now);
        let since = now - changed_at;
        let screen = ctx.content_rect();
        let k = (screen.width().min(screen.height() * 1.6) / 1000.0).clamp(0.85, 1.6);
        let narrow = screen.width() < 760.0;
        let stop = &STOPS[self.stop];
        let (paper, ink) = stop.background;
        let tilt = f::pointer_tilt(ctx, "promise-tilt");
        // The note turns slowly, so about 30 frames a second is plenty and keeps phones cool.
        ctx.request_repaint_after(std::time::Duration::from_millis(33));
        let mut outcome = Outcome::Showing;

        Area::new(Id::unique("promises"))
            .order(Order::Foreground)
            .fixed_pos(screen.min)
            .interactable(true)
            .show(ctx, |ui| {
                ui.allocate_rect(screen, Sense::click());
                let painter = ui.painter_at(screen);
                painter.rect_filled(screen, 0.0, paper);

                // The note: upper half on phones, left half on wide screens.
                let stage = if narrow {
                    eframe::egui::Rect::from_min_max(
                        screen.min,
                        pos2(screen.right(), screen.top() + screen.height() * 0.5),
                    )
                } else {
                    eframe::egui::Rect::from_min_max(
                        screen.min,
                        pos2(screen.center().x + 40.0, screen.bottom()),
                    )
                };
                let mut camera = Camera::new(stage);
                camera.pos = v3(0.0, 0.0, -5.2);
                let mut note = Note::new(v3(0.0, 0.0, 0.0), stop.note);
                note.width = 3.0;
                let t = now as f32;
                note.yaw = (t * 0.6).sin() * 0.35 + tilt.x * 0.35;
                note.pitch = (t * 0.45).cos() * 0.12 - tilt.y * 0.3;
                // Each stop's note arrives from deeper in the screen.
                note.pos = v3(0.0, 0.0, 3.0 * (1.0 - f::ease_out(f::clamp01(since / 0.6))));
                f::draw_all(
                    &painter,
                    &camera,
                    &[(
                        note.clone(),
                        Face {
                            rings: 1.0,
                            words: true,
                            ring_spin: t * 0.2,
                            ..Default::default()
                        },
                        1.0,
                    )],
                    paper,
                );

                // Words, inked in.
                let words_at = if narrow {
                    pos2(screen.left() + 24.0, screen.top() + screen.height() * 0.54)
                } else {
                    pos2(screen.center().x + 60.0, screen.center().y - 90.0 * k)
                };
                let width = if narrow {
                    screen.width() - 48.0
                } else {
                    screen.right() - words_at.x - 48.0
                };
                let alpha = f::clamp01((since - 0.15) / 0.35);
                let title = painter.layout(
                    stop.title.to_owned(),
                    crate::theme::bold(38.0 * k),
                    f::fade(ink, alpha),
                    width,
                );
                let title_h = title.size().y;
                painter.galley(words_at + vec2(0.0, (1.0 - alpha) * 12.0), title, ink);
                let body = painter.layout(
                    stop.body.to_owned(),
                    FontId::proportional(19.0 * k),
                    f::fade(ink, alpha * 0.85),
                    width,
                );
                let body_h = body.size().y;
                painter.galley(words_at + vec2(0.0, title_h + 16.0), body, ink);
                painter.text(
                    screen.left_top() + vec2(24.0, 24.0),
                    Align2::LEFT_TOP,
                    format!("{} / 3", self.stop + 1),
                    FontId::proportional(14.0 * k),
                    f::fade(ink, 0.7),
                );

                // The buttons, in the note's own colours: lime would vanish on yellow, so the main one is ink.
                let buttons_at = words_at + vec2(0.0, title_h + body_h + 40.0);
                let last = self.stop == STOPS.len() - 1;
                let mut child = ui.new_child(eframe::egui::UiBuilder::new().max_rect(
                    eframe::egui::Rect::from_min_size(buttons_at, vec2(width, 60.0)),
                ));
                child.horizontal(|ui| {
                    let main_label = if last { "Start the tour" } else { "Next" };
                    let main = Button::new(RichText::new(main_label).color(paper).size(17.0 * k))
                        .fill(ink)
                        .min_size(vec2(140.0, 44.0));
                    if ui.add(main).clicked()
                        || ui.input(|i| i.key_pressed(Key::Enter) || i.key_pressed(Key::ArrowRight))
                    {
                        if last {
                            outcome = Outcome::Tour;
                        } else {
                            self.stop += 1;
                            self.changed_at = Some(now);
                        }
                    }
                    let skip = Button::new(
                        RichText::new(if last { "Skip the tour" } else { "Skip" })
                            .color(ink)
                            .size(16.0 * k),
                    )
                    .fill(Color32::TRANSPARENT)
                    .stroke(eframe::egui::Stroke::new(1.0, f::fade(ink, 0.5)))
                    .min_size(vec2(100.0, 44.0));
                    if ui.add(skip).clicked() || ui.input(|i| i.key_pressed(Key::Escape)) {
                        outcome = Outcome::Done;
                    }
                });

                // The iris from the previous stop's colour, opening from the note's rosette.
                if self.stop > 0 && since < IRIS {
                    let previous = STOPS[self.stop - 1].background.0;
                    let centre = camera
                        .project(note.at(note.width / 2.0 * 0.44, 0.0))
                        .map_or(stage.center(), |p| p.0);
                    let radius = f::ease_in_out(f::clamp01(since / IRIS))
                        * screen.width().hypot(screen.height())
                        * 1.2;
                    f::iris(&painter, screen, centre, radius, previous);
                }
            });
        outcome
    }
}
