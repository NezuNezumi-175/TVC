use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Occupy,
    name: CardName::Standard,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 1,
        stealth: 1,
        force: 1,
    },
    effect: CardEffect::None,
    effect_text: "隣接する空きマスを占領",
    damage: None,
};
