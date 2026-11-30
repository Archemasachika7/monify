/// `index` is the item's position in the input list.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tile {
    pub index: usize,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Squarified treemap. Each area matches its value's share. Values that are not positive numbers are left out.
pub fn treemap(values: &[f64], width: f64, height: f64) -> Vec<Tile> {
    let mut nodes: Vec<(usize, f64)> = values
        .iter()
        .copied()
        .enumerate()
        .filter(|(_, value)| value.is_finite() && *value > 0.0)
        .collect();
    nodes.sort_by(|a, b| b.1.total_cmp(&a.1));
    let total: f64 = nodes.iter().map(|node| node.1).sum();
    let usable = |side: f64| side.is_finite() && side > 0.0;
    if nodes.is_empty() || !total.is_finite() || !usable(width) || !usable(height) {
        return Vec::new();
    }
    nodes
        .iter_mut()
        .for_each(|node| node.1 = node.1 / total * width * height);

    // The row is sorted, so its first area is the largest and its last is the smallest.
    let worst = |largest: f64, smallest: f64, sum: f64, side: f64| {
        (side * side * largest / (sum * sum)).max(sum * sum / (side * side * smallest))
    };
    let mut tiles = Vec::with_capacity(nodes.len());
    let (mut x, mut y, mut w, mut h) = (0.0, 0.0, width, height);
    let mut start = 0;
    while start < nodes.len() {
        let side = f64::min(w, h);
        let largest = nodes[start].1;
        let mut sum = largest;
        let mut end = start + 1;
        while end < nodes.len() {
            let next = sum + nodes[end].1;
            if worst(largest, nodes[end].1, next, side)
                > worst(largest, nodes[end - 1].1, sum, side)
            {
                break;
            }
            sum = next;
            end += 1;
        }
        let thickness = sum / side;
        let vertical = w >= h;
        let mut offset = 0.0;
        for &(index, area) in &nodes[start..end] {
            let length = area / thickness;
            tiles.push(if vertical {
                Tile {
                    index,
                    x,
                    y: y + offset,
                    w: thickness,
                    h: length,
                }
            } else {
                Tile {
                    index,
                    x: x + offset,
                    y,
                    w: length,
                    h: thickness,
                }
            });
            offset += length;
        }
        if vertical {
            x += thickness;
            w -= thickness;
        } else {
            y += thickness;
            h -= thickness;
        }
        start = end;
    }
    tiles
}
