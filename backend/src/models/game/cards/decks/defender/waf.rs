use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Placement,
    name: CardName::Waf,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 1,
        stealth: 0,
        force: 2,
    },
    effect: CardEffect::None,
    effect_text: "配置の耐久を4にする",
    damage: None,
};
