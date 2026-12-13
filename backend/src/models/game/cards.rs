use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::rules::PlayerRole;

pub(super) const STARTING_HAND_SIZE: usize = 6;
pub(super) const MAX_CARDS_PER_TURN: usize = 3;
const CARDS_PER_DECK: usize = 50;

#[derive(Clone, Copy, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CardKind {
    Occupy,
    Attack,
    Base,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Card {
    pub id: u32,
    pub kind: CardKind,
    pub damage: Option<u8>,
}

#[derive(Clone)]
pub(super) struct PlayerCards {
    pub hand: Vec<Card>,
    deck: Vec<Card>,
    discard: Vec<Card>,
}

impl PlayerCards {
    pub fn new(role: PlayerRole) -> Self {
        let mut deck = (0..CARDS_PER_DECK)
            .map(|id| {
                let kind = match (role, id % 2) {
                    (PlayerRole::Attacker, 0) => CardKind::Occupy,
                    (PlayerRole::Attacker, _) | (PlayerRole::Defender, 1) => CardKind::Attack,
                    (PlayerRole::Defender, _) => CardKind::Base,
                };
                Card {
                    id: id as u32,
                    kind,
                    damage: (kind == CardKind::Attack).then_some(1),
                }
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
            if self.deck.is_empty() {
                if self.discard.is_empty() {
                    break;
                }
                self.deck.append(&mut self.discard);
                shuffle(&mut self.deck);
            }
            if let Some(card) = self.deck.pop() {
                self.hand.push(card);
            }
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
