use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Reclaim,
    name: CardName::Reclaim,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 1,
        stealth: 0,
        force: 2,
    },
    effect: CardEffect::None,
    effect_text: "攻撃側が占領したマスを取り返す",
    damage: None,
};
