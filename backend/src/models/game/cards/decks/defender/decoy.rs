use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Placement,
    name: CardName::Decoy,
    attributes: CardAttributes {
        secrecy: 2,
        distribution: 1,
        stealth: 2,
        force: 0,
    },
    effect: CardEffect::None,
    effect_text: "配置の耐久を2にする",
    damage: None,
};
