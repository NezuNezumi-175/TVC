//! Card domain facade. Definitions, attributes, effects, and deck lists have
//! separate modules so routine card edits stay out of turn-resolution rules.
mod attributes;
mod catalog;
mod decks;
mod effects;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::rules::PlayerRole;
pub use attributes::CardAttributes;
pub use catalog::{CardDefinition, CardKind, CardName};
pub use effects::CardEffect;
pub(super) use effects::handler;

pub(super) const STARTING_HAND_SIZE: usize = 6;
pub(super) const MAX_CARDS_PER_TURN: usize = 3;

#[derive(Clone, Deserialize, Serialize)]
pub struct Card {
    pub id: u32,
    pub kind: CardKind,
    pub name: CardName,
    pub attributes: CardAttributes,
    pub effect: CardEffect,
    pub effect_text: String,
    pub damage: Option<u8>,
}

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct PlayerCards {
    pub hand: Vec<Card>,
    deck: Vec<Card>,
    discard: Vec<Card>,
}

impl PlayerCards {
    pub fn new(role: PlayerRole) -> Self {
        let mut deck = decks::definitions_for(role)
            .into_iter()
            .enumerate()
            .map(|(id, definition)| Card {
                id: id as u32,
                kind: definition.kind,
                name: definition.name,
                attributes: definition.attributes,
                effect: definition.effect,
                effect_text: definition.effect_text.to_string(),
                damage: definition.damage,
            })
            .collect::<Vec<_>>();
        shuffle(&mut deck);
        Self {
            hand: Vec::new(),
            deck,
            discard: Vec::new(),
        }
    }

    pub fn draw_to(&mut self, target_size: usize) {
        while self.hand.len() < target_size {
            if !self.draw_one() {
                break;
            }
        }
    }

    pub fn draw_one(&mut self) -> bool {
        if self.deck.is_empty() {
            if self.discard.is_empty() {
                return false;
            }
            self.deck.append(&mut self.discard);
            shuffle(&mut self.deck);
        }
        if let Some(card) = self.deck.pop() {
            self.hand.push(card);
            true
        } else {
            false
        }
    }

    pub fn discard(&mut self, card: Card) {
        self.discard.push(card);
    }
    pub fn deck_size(&self) -> usize {
        self.deck.len()
    }
}

fn shuffle<T>(values: &mut [T]) {
    let mut random = u64::from_le_bytes(Uuid::new_v4().as_bytes()[..8].try_into().unwrap());
    for index in (1..values.len()).rev() {
        random ^= random << 13;
        random ^= random >> 7;
        random ^= random << 17;
        values.swap(index, (random as usize) % (index + 1));
    }
}
