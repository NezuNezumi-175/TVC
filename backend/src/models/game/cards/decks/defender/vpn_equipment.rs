use crate::models::game::cards::{CardAttributes, CardDefinition, CardEffect, CardKind, CardName};
pub const CARD: CardDefinition = CardDefinition {
    kind: CardKind::Placement,
    name: CardName::VpnEquipment,
    attributes: CardAttributes {
        secrecy: 1,
        distribution: 2,
        stealth: 1,
        force: 1,
    },
    effect: CardEffect::None,
    effect_text: "空きマスに配置（耐久4）",
    damage: None,
};
