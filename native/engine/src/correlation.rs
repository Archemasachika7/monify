use crate::data::{Day, History, align};
use crate::math::{covariance, mean, stdev};

#[derive(Clone, Debug, PartialEq)]
pub struct Correlation {
    /// Positions in the input list, ordered so that similar assets sit next to each other.
    pub order: Vec<usize>,
    /// Rows and columns follow `order`.
    pub matrix: Vec<Vec<f64>>,
    pub average: f64,
    pub sessions: usize,
    pub from: Day,
    pub to: Day,
}

/// Correlations between daily returns.
pub fn correlation_matrix(histories: &[&History], limit: usize) -> Option<Correlation> {
    if histories.len() < 2 {
        return None;
    }
    let shared = align(histories, limit)?;
    let series = &shared.returns;
    let sessions = series[0].len();
    if sessions < 40 {
        return None;
    }
    let sigma: Vec<f64> = series.iter().map(|values| stdev(values)).collect();
    let count = series.len();
    let mut matrix = vec![vec![1.0; count]; count];
    let mut pairs = Vec::with_capacity(count * (count - 1) / 2);
    for i in 0..count {
        for j in i + 1..count {
            let value = if sigma[i] != 0.0 && sigma[j] != 0.0 {
                (covariance(&series[i], &series[j]) / (sigma[i] * sigma[j])).clamp(-1.0, 1.0)
            } else {
                0.0
            };
            matrix[i][j] = value;
            matrix[j][i] = value;
            pairs.push(value);
        }
    }

    // Average-linkage clustering. Joined groups keep their order.
    let mut groups: Vec<Vec<usize>> = (0..count).map(|i| vec![i]).collect();
    while groups.len() > 1 {
        let mut best = (0, 1, f64::NEG_INFINITY);
        for i in 0..groups.len() {
            for j in i + 1..groups.len() {
                let total: f64 = groups[i]
                    .iter()
                    .flat_map(|&a| groups[j].iter().map(move |&b| (a, b)))
                    .map(|(a, b)| matrix[a][b])
                    .sum();
                let closeness = total / (groups[i].len() * groups[j].len()) as f64;
                if closeness > best.2 {
                    best = (i, j, closeness);
                }
            }
        }
        let second = groups.remove(best.1);
        let mut joined = groups.remove(best.0);
        joined.extend(second);
        groups.push(joined);
    }
    let order = groups.pop()?;
    Some(Correlation {
        matrix: order
            .iter()
            .map(|&i| order.iter().map(|&j| matrix[i][j]).collect())
            .collect(),
        order,
        average: mean(&pairs),
        sessions,
        from: *shared.days.first()?,
        to: *shared.days.last()?,
    })
}
