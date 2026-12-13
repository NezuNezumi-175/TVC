use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Attack,
    name: CardName::PromptInjection,
    attributes: CardAttributes {
        secrecy: 2,
        distribution: 0,
        stealth: 1,
        force: 0,
    },
    effect: CardEffect::CoreStrike,
    effect_text: "核拠点に追加2ダメージ",
    damage: Some(1),
};
