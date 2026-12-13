use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Attack,
    name: CardName::Worm,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 1,
        stealth: 2,
        force: 0,
    },
    effect: CardEffect::Damage,
    effect_text: "対象に1ダメージ",
    damage: Some(1),
};
