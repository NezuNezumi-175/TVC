use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Placement,
    name: CardName::Edr,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 1,
        stealth: 1,
        force: 2,
    },
    effect: CardEffect::None,
    effect_text: "配置の耐久を4にする",
    damage: None,
};
