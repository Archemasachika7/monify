//! A tiny 3D stage for KellyOS's films: practice notes placed in space and drawn in perspective with
//! egui's painter. No 3D library and no textures: a note is a projected rectangle with an inked border,
//! a rosette of rings and a few words. Depth fades toward the background colour, our "focus" (no blur).
//! Story and rules: `native/MOTION_STORY.md`.
use eframe::egui::{
    Align2, Color32, Context, Painter, Pos2, Rect, Shape, Stroke, Vec2, epaint::TextShape, pos2,
    vec2,
};

/// Note colours: (paper, ink). Named after the rupee-note family, with KellyOS's own shades.
pub const STONE: (Color32, Color32) = (
    Color32::from_rgb(0xcf, 0xcd, 0xbd),
    Color32::from_rgb(0x20, 0x25, 0x1f),
);
pub const YELLOW: (Color32, Color32) = (
    Color32::from_rgb(0xff, 0xc9, 0x1f),
    Color32::from_rgb(0x2a, 0x21, 0x00),
);
pub const MAGENTA: (Color32, Color32) = (
    Color32::from_rgb(0xb5, 0x13, 0x5f),
    Color32::from_rgb(0xfb, 0xf6, 0xea),
);
pub const LAVENDER: (Color32, Color32) = (
    Color32::from_rgb(0xb9, 0xa7, 0xd6),
    Color32::from_rgb(0x20, 0x25, 0x1f),
);
pub const BLUE: (Color32, Color32) = (
    Color32::from_rgb(0x35, 0xb4, 0xf0),
    Color32::from_rgb(0x10, 0x22, 0x2c),
);
pub const CHOCOLATE: (Color32, Color32) = (
    Color32::from_rgb(0x7b, 0x4a, 0x2e),
    Color32::from_rgb(0xfb, 0xf6, 0xea),
);
pub const LIME: (Color32, Color32) = (
    Color32::from_rgb(0xc8, 0xd6, 0x4a),
    Color32::from_rgb(0x20, 0x25, 0x1f),
);
/// Paper white, tinted toward the stone hue rather than pure white.
pub const PAPER: (Color32, Color32) = (
    Color32::from_rgb(0xf6, 0xf4, 0xe8),
    Color32::from_rgb(0x20, 0x25, 0x1f),
);
pub const FAMILY: [(Color32, Color32); 8] = [
    CHOCOLATE, LAVENDER, BLUE, MAGENTA, LIME, PAPER, YELLOW, STONE,
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct V3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

pub const fn v3(x: f32, y: f32, z: f32) -> V3 {
    V3 { x, y, z }
}

impl std::ops::Add for V3 {
    type Output = V3;
    fn add(self, o: V3) -> V3 {
        v3(self.x + o.x, self.y + o.y, self.z + o.z)
    }
}
impl std::ops::Sub for V3 {
    type Output = V3;
    fn sub(self, o: V3) -> V3 {
        v3(self.x - o.x, self.y - o.y, self.z - o.z)
    }
}
impl std::ops::Mul<f32> for V3 {
    type Output = V3;
    fn mul(self, k: f32) -> V3 {
        v3(self.x * k, self.y * k, self.z * k)
    }
}

impl V3 {
    pub fn lerp(self, to: V3, t: f32) -> V3 {
        self + (to - self) * t
    }
    /// Turns around the vertical axis (yaw), then the sideways axis (pitch), then the view axis (roll).
    fn turned(self, yaw: f32, pitch: f32, roll: f32) -> V3 {
        let (s, c) = roll.sin_cos();
        let p = v3(self.x * c - self.y * s, self.x * s + self.y * c, self.z);
        let (s, c) = pitch.sin_cos();
        let p = v3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
        let (s, c) = yaw.sin_cos();
        v3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c)
    }
}

/// A camera looking along +z (into the screen). Units are arbitrary; one note is about 2 wide.
#[derive(Clone, Copy)]
pub struct Camera {
    pub pos: V3,
    pub yaw: f32,
    pub pitch: f32,
    /// Lens length in screen points: bigger is more zoomed in.
    pub focal: f32,
    pub center: Pos2,
}

impl Camera {
    pub fn new(screen: Rect) -> Self {
        Self {
            pos: v3(0.0, 0.0, -6.0),
            yaw: 0.0,
            pitch: 0.0,
            focal: screen.width().min(screen.height() * 1.4) * 1.1,
            center: screen.center(),
        }
    }
    /// Screen position, size scale and depth of a point, or None when it is behind the camera.
    pub fn project(&self, p: V3) -> Option<(Pos2, f32, f32)> {
        let d = (p - self.pos)
            .turned(-self.yaw, 0.0, 0.0)
            .turned(0.0, -self.pitch, 0.0);
        if d.z < 0.08 {
            return None;
        }
        let k = self.focal / d.z;
        Some((self.center + vec2(d.x * k, -d.y * k), k, d.z))
    }
}

/// A practice note placed in space.
#[derive(Clone)]
pub struct Note {
    pub pos: V3,
    pub width: f32,
    pub yaw: f32,
    pub pitch: f32,
    pub roll: f32,
    pub colors: (Color32, Color32),
}

impl Note {
    pub fn new(pos: V3, colors: (Color32, Color32)) -> Self {
        Self {
            pos,
            width: 2.0,
            yaw: 0.0,
            pitch: 0.0,
            roll: 0.0,
            colors,
        }
    }
    pub fn height(&self) -> f32 {
        self.width * 0.47
    }
    /// A point on the note's face, from its centre, in note units (x right, y up).
    pub fn at(&self, x: f32, y: f32) -> V3 {
        self.pos + v3(x, y, 0.0).turned(self.yaw, self.pitch, self.roll)
    }
    /// Distance from the camera, for drawing far notes first.
    pub fn depth(&self, camera: &Camera) -> f32 {
        camera.project(self.pos).map_or(f32::MAX, |(_, _, z)| z)
    }
}

/// What to draw on a note. Words appear only when they would be readable and not huge.
#[derive(Default, Clone)]
pub struct Face<'a> {
    /// 0 to 1: how many of the rosette's rings are inked so far.
    pub rings: f32,
    /// Turns the rings, for "being printed".
    pub ring_spin: f32,
    /// Show the ₹ sign and the KELLYOS and PRACTICE MONEY words.
    pub words: bool,
    /// A big word inked across the note, with 0 to 1 of its letters drawn (for example "PRACTICE").
    pub stamp_word: Option<(&'a str, f32)>,
    /// "Issued to …": the owner's name inked on the note, 0 to 1 drawn.
    pub issued: Option<(&'a str, f32)>,
    /// Stitches on the security thread: 0 hides the thread.
    pub stitches: usize,
}

/// Mixes a colour toward the background with distance, so far notes recede.
pub fn fog(color: Color32, background: Color32, depth: f32, near: f32, far: f32) -> Color32 {
    let t = ((depth - near) / (far - near)).clamp(0.0, 1.0) * 0.85;
    let mix = |a: u8, b: u8| (a as f32 + (b as f32 - a as f32) * t).round() as u8;
    Color32::from_rgba_unmultiplied(
        mix(color.r(), background.r()),
        mix(color.g(), background.g()),
        mix(color.b(), background.b()),
        color.a(),
    )
}

/// Darker (k < 1) or lighter (k > 1) without changing transparency (egui's linear_multiply also fades).
pub fn darken(color: Color32, k: f32) -> Color32 {
    let c = |v: u8| (v as f32 * k).round().clamp(0.0, 255.0) as u8;
    Color32::from_rgb(c(color.r()), c(color.g()), c(color.b()))
}

pub fn fade(color: Color32, alpha: f32) -> Color32 {
    color.gamma_multiply(alpha.clamp(0.0, 1.0))
}

/// Draws one note. `background` is the colour far notes fade into.
pub fn draw_note(
    painter: &Painter,
    camera: &Camera,
    note: &Note,
    face: &Face,
    alpha: f32,
    background: Color32,
) {
    let (hw, hh) = (note.width / 2.0, note.height() / 2.0);
    let project = |x: f32, y: f32| camera.project(note.at(x, y));
    let corners: Option<Vec<(Pos2, f32, f32)>> = [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
        .iter()
        .map(|&(x, y)| project(x, y))
        .collect();
    let Some(corners) = corners else { return };
    let depth = corners.iter().map(|c| c.2).sum::<f32>() / 4.0;
    let points: Vec<Pos2> = corners.iter().map(|c| c.0).collect();
    // The note faces us when its corners go clockwise on screen.
    let area: f32 = (0..4)
        .map(|i| {
            let (a, b) = (points[i], points[(i + 1) % 4]);
            a.x * b.y - b.x * a.y
        })
        .sum();
    let front = area < 0.0;
    let (paper, ink) = note.colors;
    let shade = |c: Color32| fade(fog(c, background, depth, 4.0, 26.0), alpha);
    let back_paper = darken(paper, 0.78);
    painter.add(Shape::convex_polygon(
        points.clone(),
        shade(if front { paper } else { back_paper }),
        Stroke::NONE,
    ));
    let scale = corners[0].1;
    let line = |w: f32| (w * scale / 90.0).clamp(0.6, 8.0);

    // Inked border, inset from the edge.
    let inset = note.height() * 0.08;
    let border: Option<Vec<Pos2>> = [
        (-hw + inset, -hh + inset),
        (hw - inset, -hh + inset),
        (hw - inset, hh - inset),
        (-hw + inset, hh - inset),
    ]
    .iter()
    .map(|&(x, y)| project(x, y).map(|p| p.0))
    .collect();
    if let Some(border) = border {
        painter.add(Shape::closed_line(
            border,
            Stroke::new(line(1.2), shade(ink.gamma_multiply(0.38))),
        ));
    }
    if !front {
        return;
    }

    // The rosette: rings inked from the outside in, each a projected circle.
    let centre = (hw * 0.44, 0.0);
    let rings = 5;
    for ring in 0..rings {
        let shown = (face.rings * rings as f32 - ring as f32).clamp(0.0, 1.0);
        if shown <= 0.0 {
            continue;
        }
        let r = note.height() * (0.42 - ring as f32 * 0.07);
        let steps = 40;
        let drawn = ((steps as f32) * shown).ceil() as usize;
        let spin = face.ring_spin * if ring % 2 == 0 { 1.0 } else { -1.0 };
        let arc: Vec<Pos2> = (0..=drawn)
            .filter_map(|i| {
                let a = spin + i as f32 / steps as f32 * std::f32::consts::TAU;
                // An oval guilloche: each ring wobbles a little, like a lathe pattern.
                let wobble = 1.0 + 0.06 * (a * (3 + ring) as f32).sin();
                project(
                    centre.0 + a.cos() * r * wobble,
                    centre.1 + a.sin() * r * wobble,
                )
                .map(|p| p.0)
            })
            .collect();
        painter.add(Shape::line(
            arc,
            Stroke::new(
                line(1.4),
                shade(ink.gamma_multiply(0.55 - ring as f32 * 0.06)),
            ),
        ));
    }

    // Security thread: a vertical line with one stitch per password character.
    if face.stitches > 0 {
        let x = -hw * 0.12;
        if let (Some(top), Some(bottom)) = (project(x, hh - inset), project(x, -hh + inset)) {
            painter.line_segment(
                [top.0, bottom.0],
                Stroke::new(line(1.6), shade(ink.gamma_multiply(0.45))),
            );
            let count = face.stitches.min(24);
            for i in 0..count {
                let y = hh - inset - (i as f32 + 0.5) / 24.0 * (note.height() - inset * 2.0);
                if let (Some(a), Some(b)) = (project(x - 0.04, y), project(x + 0.04, y)) {
                    painter.line_segment([a.0, b.0], Stroke::new(line(2.4), shade(ink)));
                }
            }
        }
    }

    // Words follow the note's turn on screen. Skewing is ignored, which is fine at these angles.
    let text =
        |painter: &Painter, word: &str, x: f32, y: f32, size: f32, anchor: Align2, alpha: f32| {
            let (Some(at), Some(right)) = (project(x, y), project(x + 0.2, y)) else {
                return;
            };
            let px = size * at.1;
            if !(5.0..=260.0).contains(&px) {
                return;
            }
            let angle = (right.0 - at.0).angle();
            let color = fade(fog(ink, background, depth, 4.0, 26.0), alpha);
            let galley = painter.layout_no_wrap(word.to_owned(), crate::theme::bold(px), color);
            painter.add(TextShape::new(at.0, galley, color).with_angle_and_anchor(angle, anchor));
        };
    if face.words {
        text(
            painter,
            "₹",
            -hw * 0.55,
            hh * 0.12,
            note.height() * 0.34,
            Align2::CENTER_CENTER,
            alpha,
        );
        text(
            painter,
            "KELLYOS",
            -hw + inset * 1.6,
            hh - inset * 1.4,
            note.height() * 0.11,
            Align2::LEFT_TOP,
            alpha,
        );
        text(
            painter,
            "PRACTICE MONEY",
            -hw + inset * 1.6,
            -hh + inset * 1.4,
            note.height() * 0.08,
            Align2::LEFT_BOTTOM,
            alpha,
        );
    }
    if let Some((word, shown)) = face.stamp_word {
        let count = (word.chars().count() as f32 * shown.clamp(0.0, 1.0)).round() as usize;
        let part: String = word.chars().take(count).collect();
        text(
            painter,
            &part,
            -hw + inset * 1.8,
            0.0,
            note.height() * 0.2,
            Align2::LEFT_CENTER,
            alpha,
        );
    }
    if let Some((name, shown)) = face.issued {
        let line_text = format!("Issued to {name}");
        let count = (line_text.chars().count() as f32 * shown.clamp(0.0, 1.0)).round() as usize;
        let part: String = line_text.chars().take(count).collect();
        text(
            painter,
            &part,
            -hw + inset * 1.6,
            -hh * 0.55,
            note.height() * 0.09,
            Align2::LEFT_CENTER,
            alpha,
        );
    }
}

/// Draws a flat four-cornered shape in space (for the wallet). Returns its screen corners, if visible.
pub fn draw_quad(
    painter: &Painter,
    camera: &Camera,
    corners: [V3; 4],
    fill: Color32,
    edge: Option<Color32>,
    background: Color32,
) -> Option<Vec<Pos2>> {
    let projected: Option<Vec<(Pos2, f32, f32)>> =
        corners.iter().map(|c| camera.project(*c)).collect();
    let projected = projected?;
    let depth = projected.iter().map(|c| c.2).sum::<f32>() / 4.0;
    let points: Vec<Pos2> = projected.iter().map(|c| c.0).collect();
    painter.add(Shape::convex_polygon(
        points.clone(),
        fog(fill, background, depth, 4.0, 26.0),
        Stroke::NONE,
    ));
    if let Some(edge) = edge {
        let width = (projected[0].1 / 90.0).clamp(0.6, 6.0);
        painter.add(Shape::closed_line(points.clone(), Stroke::new(width, edge)));
    }
    Some(points)
}

/// Draws notes far to near, so near ones cover far ones.
pub fn draw_all(
    painter: &Painter,
    camera: &Camera,
    notes: &[(Note, Face, f32)],
    background: Color32,
) {
    let mut order: Vec<usize> = (0..notes.len()).collect();
    order.sort_by(|&a, &b| {
        notes[b]
            .0
            .depth(camera)
            .total_cmp(&notes[a].0.depth(camera))
    });
    for i in order {
        let (note, face, alpha) = &notes[i];
        draw_note(painter, camera, note, face, *alpha, background);
    }
}

/// Covers everything outside a circle: the rosette "iris". Opening it reveals what is underneath.
pub fn iris(painter: &Painter, screen: Rect, centre: Pos2, radius: f32, color: Color32) {
    let far = screen.width().hypot(screen.height()) + (centre - screen.center()).length();
    let radius = radius.max(0.0);
    if radius >= far {
        return;
    }
    let width = far - radius;
    painter.circle_stroke(
        centre,
        radius + width / 2.0,
        Stroke::new(width + 2.0, color),
    );
}

/// Inked rings around a point on screen, drawn from the outside in. Used for the ink drop and the stamp.
pub fn rosette(
    painter: &Painter,
    centre: Pos2,
    radius: f32,
    shown: f32,
    spin: f32,
    color: Color32,
    width: f32,
) {
    let rings = 6;
    for ring in 0..rings {
        let part = (shown * rings as f32 - ring as f32).clamp(0.0, 1.0);
        if part <= 0.0 {
            continue;
        }
        let r = radius * (1.0 - ring as f32 * 0.14);
        let steps = 64;
        let drawn = (steps as f32 * part).ceil() as usize;
        let s = spin * if ring % 2 == 0 { 1.0 } else { -1.0 };
        let points: Vec<Pos2> = (0..=drawn)
            .map(|i| {
                let a = s + i as f32 / steps as f32 * std::f32::consts::TAU;
                let wobble = 1.0 + 0.05 * (a * (4 + ring) as f32).sin();
                centre + vec2(a.cos(), a.sin()) * r * wobble
            })
            .collect();
        painter.add(Shape::line(
            points,
            Stroke::new(width, fade(color, 1.0 - ring as f32 * 0.1)),
        ));
    }
}

/// Where the pointer (or a finger on Android) is, from -1 to 1 on each axis around the screen centre,
/// eased so the tilt follows smoothly. Used to tilt notes toward the pointer.
pub fn pointer_tilt(ctx: &Context, id: &str) -> Vec2 {
    let screen = ctx.content_rect();
    let target = ctx
        .input(|input| input.pointer.latest_pos())
        .map_or(Vec2::ZERO, |p| {
            vec2(
                (p.x - screen.center().x) / (screen.width() / 2.0),
                (p.y - screen.center().y) / (screen.height() / 2.0),
            )
        });
    let id = eframe::egui::Id::unique(id);
    let x = ctx.animate_value_with_time(id.with("x"), target.x.clamp(-1.0, 1.0), 0.35);
    let y = ctx.animate_value_with_time(id.with("y"), target.y.clamp(-1.0, 1.0), 0.35);
    vec2(x, y)
}

/// Words drawn centred near the bottom of the screen, fading in and out over their time window.
/// `window` is the (from, to) time in seconds when the words are on screen.
pub fn caption(
    painter: &Painter,
    screen: Rect,
    text: &str,
    t: f64,
    window: (f64, f64),
    color: Color32,
    size: f32,
) {
    let (from, to) = window;
    let alpha = ((t - from) / 0.3)
        .clamp(0.0, 1.0)
        .min(((to - t) / 0.3).clamp(0.0, 1.0)) as f32;
    if alpha <= 0.0 {
        return;
    }
    let rise = (1.0 - alpha) * 10.0;
    let y = screen.bottom() - (screen.height() * 0.14).clamp(56.0, 130.0) + rise;
    painter.text(
        pos2(screen.center().x, y),
        Align2::CENTER_CENTER,
        text,
        crate::theme::bold(size),
        fade(color, alpha),
    );
}

pub fn clamp01(x: f64) -> f32 {
    x.clamp(0.0, 1.0) as f32
}
pub fn ease_out(x: f32) -> f32 {
    1.0 - (1.0 - x).powi(3)
}
pub fn ease_in_out(x: f32) -> f32 {
    if x < 0.5 {
        4.0 * x * x * x
    } else {
        1.0 - (-2.0 * x + 2.0).powi(3) / 2.0
    }
}
/// The same small pseudo-random numbers every time, so a film never changes.
pub fn noise(i: usize, salt: f32) -> f32 {
    let x = ((i as f32 + 1.0) * 12.9898 + salt * 78.233).sin() * 43_758.547;
    x - x.floor()
}
