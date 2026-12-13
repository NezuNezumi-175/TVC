use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Firewall,
    name: CardName::Firewall,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 2,
        stealth: 0,
        force: 2,
    },
    effect: CardEffect::None,
    effect_text: "隣接マスの間に設置し、進行を遮断（耐久3）",
    damage: Some(3),
};
