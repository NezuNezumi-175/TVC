use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Attack,
    name: CardName::Ddos,
    attributes: CardAttributes {
        secrecy: 0,
        distribution: 2,
        stealth: 0,
        force: 1,
    },
    effect: CardEffect::HeavyDamage,
    effect_text: "対象に2ダメージ",
    damage: Some(1),
};
