//! The watermark tour: an interactive first tour of the app. See MOTION_STORY.md.
//! The screen dims except a clear circle around one part of the app, ringed by the rosette. Each step
//! ends only when the person actually does it; clicks and typing go straight to the real app. Then the
//! ring stamps and glides to the next part.
use crate::film3d as f;
use crate::theme;
use eframe::egui::{
    Align2, Area, Button, Context, FontId, Id, Order, Pos2, Rect, RichText, Stroke, pos2, vec2,
};

/// Where the parts of the app are on screen this frame. Filled in by the app as it draws.
#[derive(Default, Clone)]
pub struct Targets {
    pub command: Option<Rect>,
    pub pane: Option<Rect>,
    pub markets: Option<Rect>,
    pub account_tab: Option<Rect>,
    pub ticket: Option<Rect>,
    pub funds: Option<Rect>,
}

/// What the person has done so far, to tell when a step is complete.
#[derive(Clone, PartialEq)]
pub struct Signals {
    pub pane_code: String,
    pub picks: u64,
    pub orders: u64,
    pub on_account: bool,
}

const STEPS: [(&str, &str); 5] = [
    (
        "Ask the market a question.",
        "Type TCS VOL in the command line, then press Enter.",
    ),
    (
        "Every pane is a lens.",
        "Pick another view from this pane's menu.",
    ),
    (
        "Choose what to look at.",
        "Pick any ticker from the markets list.",
    ),
    (
        "Spend paper. Keep the lesson.",
        "Open Account, then review and confirm a 1-share demo order. It uses virtual money.",
    ),
    (
        "Your promise, counted.",
        "These are your practice funds. Orders and their results show up here.",
    ),
];

pub struct Tour {
    step: usize,
    baseline: Option<Signals>,
    step_started: Option<f64>,
    stamped_at: Option<f64>,
    finished_at: Option<f64>,
}

impl Tour {
    pub fn new() -> Self {
        Self {
            step: 0,
            baseline: None,
            step_started: None,
            stamped_at: None,
            finished_at: None,
        }
    }

    fn target(&self, targets: &Targets, signals: &Signals) -> Option<Rect> {
        match self.step {
            0 => targets.command,
            1 => targets.pane,
            2 => targets.markets,
            3 if signals.on_account => targets.ticket.or(targets.account_tab),
            3 => targets.account_tab,
            _ => targets.funds.or(targets.account_tab),
        }
    }

    fn done(&self, now: f64, signals: &Signals) -> bool {
        let Some(base) = &self.baseline else {
            return false;
        };
        match self.step {
            0 => {
                signals.pane_code == "VOL"
                    && (base.pane_code != "VOL" || signals.picks != base.picks)
            }
            1 => signals.pane_code != base.pane_code,
            2 => signals.picks != base.picks,
            3 => signals.orders != base.orders,
            _ => signals.on_account && self.step_started.is_some_and(|at| now - at > 2.5),
        }
    }

    /// Draws the tour over the app. Returns false once it is finished or skipped.
    pub fn show(&mut self, ctx: &Context, targets: &Targets, signals: &Signals) -> bool {
        let now = ctx.input(|input| input.time);
        let screen = ctx.content_rect();
        // The watermark turns slowly: 20 frames a second is enough. Glides and stamps ask for their own frames.
        ctx.request_repaint_after(std::time::Duration::from_millis(50));
        if let Some(at) = self.finished_at {
            ctx.request_repaint();
            if now - at > 2.2 {
                return false;
            }
            self.finale(ctx, screen, now - at);
            return true;
        }
        if self.baseline.is_none() {
            self.baseline = Some(signals.clone());
            self.step_started = Some(now);
        }
        if self.done(now, signals) {
            self.stamped_at = Some(now);
            self.step += 1;
            self.baseline = Some(signals.clone());
            self.step_started = Some(now);
            if self.step >= STEPS.len() {
                self.finished_at = Some(now);
                return true;
            }
        }

        let k = (screen.width().min(screen.height() * 1.6) / 1000.0).clamp(0.85, 1.6);
        let target = self
            .target(targets, signals)
            .unwrap_or(Rect::from_center_size(screen.center(), vec2(120.0, 60.0)));
        // The clear window glides to its new place over 0.22 s.
        let glide = |name: &str, value: f32| {
            ctx.animate_value_with_time(Id::unique("tour").with(name), value, 0.22)
        };
        let wanted = target.expand(8.0).intersect(screen);
        let hole = Rect::from_min_max(
            pos2(glide("x0", wanted.min.x), glide("y0", wanted.min.y)),
            pos2(glide("x1", wanted.max.x), glide("y1", wanted.max.y)),
        );
        let centre = hole.center();
        let radius = hole.height() / 2.0;

        // The dim layer takes no input: the person uses the real app through the clear window.
        Area::new(Id::unique("tour-dim"))
            .order(Order::Foreground)
            .fixed_pos(screen.min)
            .interactable(false)
            .show(ctx, |ui| {
                let painter = ui.painter_at(screen);
                let dim = f::fade(theme::bg(), 0.74);
                for part in [
                    Rect::from_min_max(screen.min, pos2(screen.max.x, hole.min.y)),
                    Rect::from_min_max(pos2(screen.min.x, hole.max.y), screen.max),
                    Rect::from_min_max(
                        pos2(screen.min.x, hole.min.y),
                        pos2(hole.min.x, hole.max.y),
                    ),
                    Rect::from_min_max(
                        pos2(hole.max.x, hole.min.y),
                        pos2(screen.max.x, hole.max.y),
                    ),
                ] {
                    painter.rect_filled(part, 0.0, dim);
                }
                painter.rect_stroke(
                    hole,
                    8.0,
                    Stroke::new(2.0, theme::FOCUS),
                    eframe::egui::StrokeKind::Outside,
                );
                // The watermark: a small rosette turning on the window's corner.
                f::rosette(
                    &painter,
                    hole.left_top(),
                    15.0,
                    1.0,
                    now as f32 * 0.8,
                    theme::FOCUS,
                    1.4,
                );
                // The stamp from the step just finished.
                if let Some(at) = self.stamped_at.filter(|at| now - at < 0.3) {
                    let s = f::ease_out(f::clamp01((now - at) / 0.3));
                    f::rosette(
                        &painter,
                        centre,
                        radius.max(20.0) * (2.2 - 1.2 * s),
                        1.0,
                        0.0,
                        f::fade(theme::FOCUS, 1.0 - s),
                        2.4,
                    );
                }
            });

        // The instruction card goes below the hole if there is room, otherwise above it.
        let width = (screen.width() - 32.0).min(380.0);
        let below = hole.max.y + 190.0 < screen.bottom();
        let x = (centre.x - width / 2.0).clamp(screen.left() + 16.0, screen.right() - 16.0 - width);
        // Android draws the status bar over the app, so the card keeps clear of the top there.
        let top = screen.top()
            + if cfg!(target_os = "android") {
                90.0
            } else {
                8.0
            };
        let y = if below {
            hole.max.y + 18.0
        } else {
            (hole.min.y - 18.0 - 160.0).max(top)
        };
        let mut skip = false;
        Area::new(Id::unique("tour-card"))
            .order(Order::Tooltip)
            .fixed_pos(pos2(x, y))
            .show(ctx, |ui| {
                eframe::egui::Frame::new()
                    .fill(theme::panel())
                    .stroke(Stroke::new(1.0, theme::FOCUS))
                    .corner_radius(8)
                    .inner_margin(14)
                    .show(ui, |ui| {
                        ui.set_width(width - 28.0);
                        ui.label(
                            RichText::new(format!("Step {} of {}", self.step + 1, STEPS.len()))
                                .size(12.0 * k)
                                .color(theme::muted()),
                        );
                        let (title, body) = STEPS[self.step];
                        ui.label(
                            RichText::new(title)
                                .font(theme::bold(19.0 * k))
                                .color(theme::ink()),
                        );
                        ui.label(RichText::new(body).size(14.5 * k).color(theme::ink()));
                        ui.add_space(6.0);
                        if ui.add(Button::new("Skip the tour").small()).clicked() {
                            skip = true;
                        }
                    });
            });
        !skip
    }

    fn finale(&self, ctx: &Context, screen: Rect, t: f64) {
        Area::new(Id::unique("tour-finale"))
            .order(Order::Foreground)
            .fixed_pos(screen.min)
            .interactable(false)
            .show(ctx, |ui| {
                let painter = ui.painter_at(screen);
                let fade_out = 1.0 - f::clamp01((t - 1.6) / 0.6);
                let c: Pos2 = screen.center();
                let s = f::ease_out(f::clamp01(t / 0.4));
                painter.rect_filled(screen, 0.0, f::fade(theme::bg(), 0.8 * fade_out));
                f::rosette(
                    &painter,
                    c - vec2(0.0, 40.0),
                    60.0 * (1.5 - 0.5 * s),
                    1.0,
                    0.0,
                    f::fade(theme::FOCUS, fade_out),
                    2.4,
                );
                painter.circle_filled(
                    c - vec2(0.0, 40.0),
                    8.0 * s,
                    f::fade(theme::FOCUS, fade_out),
                );
                painter.text(
                    c + vec2(0.0, 50.0),
                    Align2::CENTER_CENTER,
                    "Tour done. The rest is practice.",
                    theme::bold(24.0),
                    f::fade(theme::ink(), fade_out),
                );
                painter.text(
                    c + vec2(0.0, 82.0),
                    Align2::CENTER_CENTER,
                    "Help → Take the tour shows it again.",
                    FontId::proportional(13.0),
                    f::fade(theme::muted(), fade_out),
                );
            });
    }
}
