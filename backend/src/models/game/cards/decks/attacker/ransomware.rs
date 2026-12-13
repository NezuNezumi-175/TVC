use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Attack,
    name: CardName::Ransomware,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 0,
        stealth: 0,
        force: 2,
    },
    effect: CardEffect::HeavyDamage,
    effect_text: "通常より1多くダメージ",
    damage: Some(1),
};
