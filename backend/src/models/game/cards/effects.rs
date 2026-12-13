use super::Card;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CardEffect {
    None,
    Damage,
    HeavyDamage,
    CoreStrike,
}

/// Runtime behavior is represented by a handler function, while the serializable
/// effect id and player-facing text live on each card instance.
pub type EffectHandler = fn(&Card, &str, u8) -> u8;

pub fn handler(effect: CardEffect) -> EffectHandler {
    match effect {
        CardEffect::None | CardEffect::Damage => normal_damage,
        CardEffect::HeavyDamage => heavy_damage,
        CardEffect::CoreStrike => core_strike,
    }
}

fn normal_damage(_card: &Card, _target_id: &str, damage: u8) -> u8 {
    damage
}
fn heavy_damage(_card: &Card, _target_id: &str, damage: u8) -> u8 {
    damage.saturating_add(1)
}
fn core_strike(_card: &Card, target_id: &str, damage: u8) -> u8 {
    if target_id == "core" {
        damage.saturating_add(2)
    } else {
        damage
    }
}
