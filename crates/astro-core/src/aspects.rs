//! Degree-based aspects between chart points (specification §5).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::chart::Chart;
use crate::normalize_degrees;
use crate::zodiac::{Body, Sign};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AspectKind {
    Conjunction,
    Sextile,
    Square,
    Trine,
    Opposition,
}

impl AspectKind {
    pub const ALL: [AspectKind; 5] = [
        AspectKind::Conjunction,
        AspectKind::Sextile,
        AspectKind::Square,
        AspectKind::Trine,
        AspectKind::Opposition,
    ];

    /// The exact angle of the aspect in degrees.
    pub fn angle(self) -> f64 {
        match self {
            AspectKind::Conjunction => 0.0,
            AspectKind::Sextile => 60.0,
            AspectKind::Square => 90.0,
            AspectKind::Trine => 120.0,
            AspectKind::Opposition => 180.0,
        }
    }

    /// How many signs apart two points are when the aspect is "in sign".
    fn sign_distance(self) -> usize {
        (self.angle() / 30.0) as usize
    }
}

/// Which orb counts between two points of the same layer when their own orbs
/// differ. The specification does not say; the user chooses.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PairOrb {
    /// Halfway between the two. Default.
    #[default]
    Mean,
    Largest,
    Smallest,
}

/// Maximum orb in degrees for each aspect type, and for the points that have
/// an orb of their own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Orbs {
    pub conjunction: f64,
    pub sextile: f64,
    pub square: f64,
    pub trine: f64,
    pub opposition: f64,
    /// Points with their own orb, which replaces the aspect type's.
    #[serde(default)]
    pub points: BTreeMap<ChartPoint, f64>,
    #[serde(default)]
    pub pair: PairOrb,
}

impl Orbs {
    pub const fn uniform(orb: f64) -> Orbs {
        Orbs {
            conjunction: orb,
            sextile: orb,
            square: orb,
            trine: orb,
            opposition: orb,
            points: BTreeMap::new(),
            pair: PairOrb::Mean,
        }
    }

    pub fn for_kind(&self, kind: AspectKind) -> f64 {
        match kind {
            AspectKind::Conjunction => self.conjunction,
            AspectKind::Sextile => self.sextile,
            AspectKind::Square => self.square,
            AspectKind::Trine => self.trine,
            AspectKind::Opposition => self.opposition,
        }
    }

    /// The orb of one point: its own, or the aspect type's when it has none.
    /// Between two layers this is the moving point's, and it alone counts.
    pub fn for_point(&self, kind: AspectKind, point: ChartPoint) -> f64 {
        self.points.get(&point).copied().unwrap_or_else(|| self.for_kind(kind))
    }

    /// The orb between two points of the same layer.
    pub fn for_pair(&self, kind: AspectKind, a: ChartPoint, b: ChartPoint) -> f64 {
        let (a, b) = (self.for_point(kind, a), self.for_point(kind, b));
        match self.pair {
            PairOrb::Mean => (a + b) / 2.0,
            PairOrb::Largest => a.max(b),
            PairOrb::Smallest => a.min(b),
        }
    }

    /// True when every orb is a usable number.
    pub fn is_valid(&self) -> bool {
        AspectKind::ALL
            .into_iter()
            .map(|kind| self.for_kind(kind))
            .chain(self.points.values().copied())
            .all(|orb| orb.is_finite() && orb >= 0.0)
    }
}

impl Default for Orbs {
    /// 7° for every aspect type (specification §5).
    fn default() -> Self {
        Orbs::uniform(7.0)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AngleId {
    Ascendant,
    Midheaven,
}

/// A body or an angle; serialized as a plain name such as `"sun"` or `"ascendant"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ChartPoint {
    Body(Body),
    Angle(AngleId),
}

impl ChartPoint {
    fn is_node(self) -> bool {
        matches!(self, ChartPoint::Body(Body::NorthNode | Body::SouthNode))
    }

    fn is_angle(self) -> bool {
        matches!(self, ChartPoint::Angle(_))
    }
}

/// A point taking part in aspect calculation.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AspectPoint {
    pub id: ChartPoint,
    pub longitude: f64,
    /// Degrees per day. Angles are given speed 0, so whether an aspect to
    /// an angle is applying is decided by the planet's motion alone.
    pub speed: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Aspect {
    /// The point that comes first in display order.
    pub a: ChartPoint,
    pub b: ChartPoint,
    pub kind: AspectKind,
    /// Absolute distance from exactness in degrees.
    pub orb: f64,
    /// The largest orb allowed for this aspect between these points.
    pub max_orb: f64,
    /// True when the orb is shrinking ("a"), false when growing ("s").
    pub applying: bool,
    /// True when the signs involved do not themselves form this aspect ("oos").
    pub out_of_sign: bool,
}

impl Chart {
    /// All bodies in display order, followed by the Ascendant and Midheaven.
    pub fn aspect_points(&self) -> Vec<AspectPoint> {
        let mut points: Vec<AspectPoint> = self
            .positions
            .iter()
            .map(|p| AspectPoint {
                id: ChartPoint::Body(p.body),
                longitude: p.point.longitude,
                speed: p.speed,
            })
            .collect();
        points.push(AspectPoint {
            id: ChartPoint::Angle(AngleId::Ascendant),
            longitude: self.angles.ascendant.point.longitude,
            speed: 0.0,
        });
        points.push(AspectPoint {
            id: ChartPoint::Angle(AngleId::Midheaven),
            longitude: self.angles.midheaven.point.longitude,
            speed: 0.0,
        });
        points
    }
}

/// Every aspect within orb between the given points, each pair once, in the
/// order of the points: all aspects of the first point, then the remaining
/// aspects of the second, and so on.
///
/// The two lunar nodes are not compared with each other (always opposite),
/// nor are two angles.
pub fn find_aspects(points: &[AspectPoint], orbs: &Orbs) -> Vec<Aspect> {
    let mut aspects = Vec::new();
    for (i, a) in points.iter().enumerate() {
        for b in &points[i + 1..] {
            if (a.id.is_node() && b.id.is_node()) || (a.id.is_angle() && b.id.is_angle()) {
                continue;
            }
            if let Some(aspect) = aspect_between(a, b, |kind| orbs.for_pair(kind, a.id, b.id)) {
                aspects.push(aspect);
            }
        }
    }
    aspects
}

/// The geometry of an aspect between two longitudes, without motion.
pub(crate) struct AspectGeometry {
    pub kind: AspectKind,
    /// Signed shortest arc from the first point to the second, in (-180, 180].
    pub arc: f64,
    /// Separation minus the exact angle of the aspect; negative when the
    /// points are closer together than the exact aspect.
    pub deviation: f64,
    /// The largest deviation allowed.
    pub max_orb: f64,
    pub out_of_sign: bool,
}

/// The aspect within orb between two longitudes, if any. `max_orb` gives the
/// largest orb allowed for an aspect type.
pub(crate) fn aspect_geometry(a: f64, b: f64, max_orb: impl Fn(AspectKind) -> f64) -> Option<AspectGeometry> {
    let mut arc = normalize_degrees(b - a);
    if arc > 180.0 {
        arc -= 360.0;
    }
    let separation = arc.abs();

    // With wide orbs two aspect types can both be in range; keep the closest.
    let (kind, deviation, max_orb) = AspectKind::ALL
        .into_iter()
        .map(|kind| (kind, separation - kind.angle(), max_orb(kind)))
        .filter(|(_, deviation, max_orb)| deviation.abs() <= *max_orb)
        .min_by(|x, y| x.1.abs().total_cmp(&y.1.abs()))?;

    let sign_a = Sign::from_longitude(a).index();
    let sign_b = Sign::from_longitude(b).index();
    let signs_apart = {
        let d = sign_a.abs_diff(sign_b);
        d.min(12 - d)
    };

    Some(AspectGeometry {
        kind,
        arc,
        deviation,
        max_orb,
        out_of_sign: signs_apart != kind.sign_distance(),
    })
}

pub(crate) fn aspect_between(
    a: &AspectPoint,
    b: &AspectPoint,
    max_orb: impl Fn(AspectKind) -> f64,
) -> Option<Aspect> {
    let AspectGeometry {
        kind,
        arc,
        deviation,
        max_orb,
        out_of_sign,
    } = aspect_geometry(a.longitude, b.longitude, max_orb)?;

    // Rate of change of the separation, then of the orb.
    let separation_rate = if arc >= 0.0 { b.speed - a.speed } else { a.speed - b.speed };
    let orb_rate = if deviation >= 0.0 { separation_rate } else { -separation_rate };

    Some(Aspect {
        a: a.id,
        b: b.id,
        kind,
        orb: deviation.abs(),
        max_orb,
        applying: orb_rate < 0.0,
        out_of_sign,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point(body: Body, longitude: f64, speed: f64) -> AspectPoint {
        AspectPoint {
            id: ChartPoint::Body(body),
            longitude,
            speed,
        }
    }

    fn only(points: &[AspectPoint], orbs: &Orbs) -> Aspect {
        let found = find_aspects(points, orbs);
        assert_eq!(found.len(), 1, "expected one aspect, got {found:?}");
        found[0]
    }

    #[test]
    fn recognises_each_aspect_type() {
        let cases = [
            (10.0, AspectKind::Conjunction),
            (70.0, AspectKind::Sextile),
            (100.0, AspectKind::Square),
            (130.0, AspectKind::Trine),
            (190.0, AspectKind::Opposition),
        ];
        for (moon, kind) in cases {
            let aspect = only(
                &[point(Body::Sun, 10.0, 1.0), point(Body::Moon, moon, 13.0)],
                &Orbs::default(),
            );
            assert_eq!(aspect.kind, kind);
            assert!(aspect.orb.abs() < 1e-9);
            assert!(!aspect.out_of_sign);
        }
    }

    #[test]
    fn orb_limit_is_inclusive_and_per_type() {
        let points = [point(Body::Sun, 0.0, 1.0), point(Body::Mars, 97.0, 0.5)];
        assert_eq!(only(&points, &Orbs::default()).orb, 7.0);

        let mut tight_squares = Orbs::default();
        tight_squares.square = 6.9;
        assert!(find_aspects(&points, &tight_squares).is_empty());
    }

    #[test]
    fn a_points_own_orb_replaces_the_aspect_types() {
        let (sun, mars) = (ChartPoint::Body(Body::Sun), ChartPoint::Body(Body::Mars));
        let mut orbs = Orbs { square: 5.0, ..Orbs::default() };
        orbs.points.insert(sun, 10.0);
        assert_eq!(orbs.for_point(AspectKind::Square, sun), 10.0);
        assert_eq!(orbs.for_point(AspectKind::Square, mars), 5.0);

        // 97° apart: 7° from a square.
        let points = [point(Body::Sun, 0.0, 1.0), point(Body::Mars, 97.0, 0.5)];
        assert_eq!(only(&points, &orbs).max_orb, 7.5);
        orbs.pair = PairOrb::Largest;
        assert_eq!(only(&points, &orbs).max_orb, 10.0);
        orbs.pair = PairOrb::Smallest;
        assert!(find_aspects(&points, &orbs).is_empty());

        // 0 is an orb of its own, not a missing one.
        orbs.points.insert(sun, 0.0);
        assert_eq!(orbs.for_point(AspectKind::Square, sun), 0.0);
    }

    #[test]
    fn reads_orbs_as_the_interface_sends_them() {
        let kinds = r#""conjunction":4,"sextile":3,"square":5,"trine":5,"opposition":5"#;
        let plain: Orbs = serde_json::from_str(&format!("{{{kinds}}}")).unwrap();
        assert!(plain.points.is_empty());
        let own: Orbs = serde_json::from_str(&format!(
            r#"{{{kinds},"points":{{"moon":8,"northNode":1.5,"ascendant":2}},"pair":"largest"}}"#
        ))
        .unwrap();
        assert_eq!(own.points[&ChartPoint::Body(Body::Moon)], 8.0);
        assert_eq!(own.points[&ChartPoint::Angle(AngleId::Ascendant)], 2.0);
        assert_eq!(own.pair, PairOrb::Largest);
        assert!(own.is_valid());
        assert!(!Orbs::uniform(-1.0).is_valid());
    }

    #[test]
    fn works_across_the_aries_point() {
        // 355° and 3° are 8° apart: no conjunction at 7°, one at 8°.
        let points = [point(Body::Sun, 355.0, 1.0), point(Body::Mars, 3.0, 0.5)];
        assert!(find_aspects(&points, &Orbs::default()).is_empty());
        let aspect = only(&points, &Orbs::uniform(8.0));
        assert_eq!(aspect.kind, AspectKind::Conjunction);
        assert!((aspect.orb - 8.0).abs() < 1e-9);
        // Different signs (Pisces, Aries) for a conjunction: out of sign.
        assert!(aspect.out_of_sign);
    }

    #[test]
    fn out_of_sign_sextile() {
        // 29° Aries to 1° Cancer is 62°: a sextile by degree, a square by sign.
        let aspect = only(
            &[point(Body::Venus, 29.0, 1.0), point(Body::Jupiter, 91.0, 0.1)],
            &Orbs::default(),
        );
        assert_eq!(aspect.kind, AspectKind::Sextile);
        assert!(aspect.out_of_sign);
    }

    #[test]
    fn faster_planet_closing_in_is_applying() {
        // Sun at 10° moving toward a sextile (70° - 60°) with a slow planet at 75°.
        let aspect = only(
            &[point(Body::Sun, 10.0, 1.0), point(Body::Saturn, 75.0, 0.05)],
            &Orbs::default(),
        );
        assert_eq!(aspect.kind, AspectKind::Sextile);
        assert!(aspect.applying);
    }

    #[test]
    fn faster_planet_past_exact_is_separating() {
        let aspect = only(
            &[point(Body::Sun, 20.0, 1.0), point(Body::Saturn, 75.0, 0.05)],
            &Orbs::default(),
        );
        assert_eq!(aspect.kind, AspectKind::Sextile);
        assert!(!aspect.applying);
    }

    #[test]
    fn retrograde_planet_can_apply_backwards() {
        // Mercury retrograde at 15°, moving back toward a conjunction with Saturn at 12°.
        let aspect = only(
            &[point(Body::Mercury, 15.0, -1.0), point(Body::Saturn, 12.0, 0.05)],
            &Orbs::default(),
        );
        assert!(aspect.applying);
    }

    #[test]
    fn applying_does_not_depend_on_point_order() {
        let sun = point(Body::Sun, 10.0, 1.0);
        let saturn = point(Body::Saturn, 75.0, 0.05);
        assert_eq!(
            only(&[sun, saturn], &Orbs::default()).applying,
            only(&[saturn, sun], &Orbs::default()).applying
        );
    }

    #[test]
    fn each_pair_appears_once_in_point_order() {
        let points = [
            point(Body::Sun, 0.0, 1.0),
            point(Body::Moon, 90.0, 13.0),
            point(Body::Mercury, 180.0, 1.2),
        ];
        let found = find_aspects(&points, &Orbs::default());
        let pairs: Vec<_> = found.iter().map(|x| (x.a, x.b, x.kind)).collect();
        assert_eq!(
            pairs,
            [
                (ChartPoint::Body(Body::Sun), ChartPoint::Body(Body::Moon), AspectKind::Square),
                (
                    ChartPoint::Body(Body::Sun),
                    ChartPoint::Body(Body::Mercury),
                    AspectKind::Opposition
                ),
                (
                    ChartPoint::Body(Body::Moon),
                    ChartPoint::Body(Body::Mercury),
                    AspectKind::Square
                ),
            ]
        );
    }

    #[test]
    fn nodes_and_angles_are_not_compared_with_each_other() {
        let points = [
            point(Body::NorthNode, 10.0, -0.05),
            point(Body::SouthNode, 190.0, -0.05),
            AspectPoint {
                id: ChartPoint::Angle(AngleId::Ascendant),
                longitude: 100.0,
                speed: 0.0,
            },
            AspectPoint {
                id: ChartPoint::Angle(AngleId::Midheaven),
                longitude: 10.0,
                speed: 0.0,
            },
        ];
        let found = find_aspects(&points, &Orbs::default());
        // Node–node and ASC–MC are skipped; node–angle aspects remain.
        assert!(found.iter().all(|x| !(x.a.is_node() && x.b.is_node())));
        assert!(found.iter().all(|x| !(x.a.is_angle() && x.b.is_angle())));
        assert_eq!(found.len(), 4);
    }

    #[test]
    fn points_serialize_as_plain_names() {
        let json = serde_json::to_string(&[
            ChartPoint::Body(Body::NorthNode),
            ChartPoint::Angle(AngleId::Midheaven),
        ])
        .unwrap();
        assert_eq!(json, r#"["northNode","midheaven"]"#);
    }
}
