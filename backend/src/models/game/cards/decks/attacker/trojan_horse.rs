use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Attack,
    name: CardName::TrojanHorse,
    attributes: CardAttributes {
        secrecy: 2,
        distribution: 0,
        stealth: 1,
        force: 1,
    },
    effect: CardEffect::Damage,
    effect_text: "対象に1ダメージ",
    damage: Some(1),
};
