mod attacker;
mod defender;

use super::super::rules::PlayerRole;
use super::CardDefinition;

/// Each entry is (card definition, number of copies) for a 50-card deck.
const ATTACKER_DECK: [(&CardDefinition, usize); 13] = [
    (&attacker::occupy::CARD, 25),
    (&attacker::standard_attack::CARD, 2),
    (&attacker::zero_day::CARD, 2),
    (&attacker::ransomware::CARD, 2),
    (&attacker::virus::CARD, 2),
    (&attacker::ddos::CARD, 3),
    (&attacker::f5_attack::CARD, 2),
    (&attacker::worm::CARD, 2),
    (&attacker::trojan_horse::CARD, 2),
    (&attacker::prompt_injection::CARD, 2),
    (&attacker::emot::CARD, 2),
    (&attacker::xss::CARD, 2),
    (&attacker::spyware::CARD, 2),
];

const DEFENDER_DECK: [(&CardDefinition, usize); 11] = [
    (&defender::standard_attack::CARD, 5),
    (&defender::vpn_equipment::CARD, 4),
    (&defender::firewall::CARD, 4),
    (&defender::vpn::CARD, 4),
    (&defender::ddos_scrubbing::CARD, 5),
    (&defender::sandbox::CARD, 5),
    (&defender::edr::CARD, 5),
    (&defender::decoy::CARD, 4),
    (&defender::waf::CARD, 4),
    (&defender::backup::CARD, 4),
    (&defender::reclaim::CARD, 6),
];

pub(super) fn definitions_for(role: PlayerRole) -> Vec<CardDefinition> {
    let entries = match role {
        PlayerRole::Attacker => &ATTACKER_DECK[..],
        PlayerRole::Defender => &DEFENDER_DECK[..],
    };
    let mut definitions = Vec::with_capacity(50);
    for (definition, copies) in entries {
        definitions.extend(std::iter::repeat(**definition).take(*copies));
    }
    debug_assert_eq!(definitions.len(), 50);
    definitions
}
