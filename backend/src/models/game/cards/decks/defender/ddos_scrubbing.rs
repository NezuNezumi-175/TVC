use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Placement,
    name: CardName::DdosScrubbing,
    attributes: CardAttributes {
        secrecy: 0,
        distribution: 2,
        stealth: 0,
        force: 1,
    },
    effect: CardEffect::None,
    effect_text: "配置の耐久を5にする",
    damage: None,
};
