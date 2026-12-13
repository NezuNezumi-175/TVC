use super::{CardAttributes, CardEffect};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CardKind {
    Occupy,
    Attack,
    Placement,
    Firewall,
    Reclaim,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CardName {
    Standard,
    VpnEquipment,
    ZeroDay,
    Ransomware,
    Virus,
    Ddos,
    F5Attack,
    Worm,
    TrojanHorse,
    PromptInjection,
    Emot,
    Xss,
    Spyware,
    Firewall,
    Vpn,
    DdosScrubbing,
    Sandbox,
    Edr,
    Decoy,
    Waf,
    Backup,
    Reclaim,
}

#[derive(Clone, Copy)]
pub struct CardDefinition {
    pub kind: CardKind,
    pub name: CardName,
    pub attributes: CardAttributes,
    pub effect: CardEffect,
    pub effect_text: &'static str,
    pub damage: Option<u8>,
}
