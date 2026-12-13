use serde::{Deserialize, Serialize};

use super::{
    board::{GameCell, build_cells},
    cards::{Card, CardKind, MAX_CARDS_PER_TURN, PlayerCards, STARTING_HAND_SIZE},
};

const STARTING_HEALTH: u8 = 20;
const CORE_HEALTH: u8 = 5;
const BASE_HEALTH: u8 = 3;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PlayerRole {
    Attacker,
    Defender,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum GameAction {
    Occupy { card_id: u32, target_id: String },
    Attack { card_id: u32, target_id: String },
    Base { card_id: u32, target_id: String },
}

#[derive(Clone, Copy, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GamePhase {
    ChoosingPosition,
    Playing,
}

#[derive(Clone, Serialize)]
pub struct GameLegalTargets {
    pub occupy: Vec<String>,
    pub attacker_attack: Vec<String>,
    pub defender_attack: Vec<String>,
    pub base: Vec<String>,
}

#[derive(Clone, Serialize)]
pub struct GamePublicView {
    pub cells: Vec<GameCell>,
    pub core_health: u8,
    pub attacker_health: u8,
    pub round: u32,
    pub active_role: PlayerRole,
    pub phase: GamePhase,
    pub winner: Option<PlayerRole>,
    pub attacker_hand_size: usize,
    pub defender_hand_size: usize,
    pub attacker_deck_size: usize,
    pub defender_deck_size: usize,
    pub legal_targets: GameLegalTargets,
}

#[derive(Serialize)]
pub struct GameView {
    pub public: GamePublicView,
    pub hand: Vec<Card>,
}

#[derive(Clone)]
pub struct Game {
    cells: Vec<GameCell>,
    core_health: u8,
    attacker_health: u8,
    round: u32,
    active_role: PlayerRole,
    phase: GamePhase,
    winner: Option<PlayerRole>,
    attacker_cards: PlayerCards,
    defender_cards: PlayerCards,
}

impl Game {
    pub fn new() -> Self {
        let mut game = Self {
            cells: build_cells(),
            core_health: CORE_HEALTH,
            attacker_health: STARTING_HEALTH,
            round: 1,
            active_role: PlayerRole::Attacker,
            phase: GamePhase::ChoosingPosition,
            winner: None,
            attacker_cards: PlayerCards::new(PlayerRole::Attacker),
            defender_cards: PlayerCards::new(PlayerRole::Defender),
        };
        game.cards_for_mut(PlayerRole::Attacker)
            .draw_to(STARTING_HAND_SIZE);
        game
    }

    pub fn public_view(&self) -> GamePublicView {
        GamePublicView {
            cells: self.cells.clone(),
            core_health: self.core_health,
            attacker_health: self.attacker_health,
            round: self.round,
            active_role: self.active_role,
            phase: self.phase,
            winner: self.winner,
            attacker_hand_size: self.attacker_cards.hand.len(),
            defender_hand_size: self.defender_cards.hand.len(),
            attacker_deck_size: self.attacker_cards.deck_size(),
            defender_deck_size: self.defender_cards.deck_size(),
            legal_targets: self.legal_targets(),
        }
    }

    pub fn view_for(&self, role: PlayerRole) -> GameView {
        GameView {
            public: self.public_view(),
            hand: self.cards_for(role).hand.clone(),
        }
    }

    pub fn choose_start(&mut self, role: PlayerRole, position_id: &str) -> Result<(), String> {
        if self.phase != GamePhase::ChoosingPosition {
            return Err("Starting position has already been selected".to_string());
        }
        if role != PlayerRole::Attacker {
            return Err("Only the attacker can choose the starting position".to_string());
        }
        let start = self
            .cell_mut(position_id)
            .filter(|cell| cell.ring == 3 && cell.midpoint)
            .ok_or_else(|| "Choose one of the six outer midpoint cells".to_string())?;
        start.occupied_by_attacker = true;
        self.phase = GamePhase::Playing;
        Ok(())
    }

    pub fn submit_turn(&mut self, role: PlayerRole, actions: &[GameAction]) -> Result<(), String> {
        let mut next = self.clone();
        next.process_turn(role, actions)?;
        *self = next;
        Ok(())
    }

    fn process_turn(&mut self, role: PlayerRole, actions: &[GameAction]) -> Result<(), String> {
        if self.winner.is_some() {
            return Err("The game has already ended".to_string());
        }
        if self.phase != GamePhase::Playing {
            return Err("Choose a starting position first".to_string());
        }
        if role != self.active_role {
            return Err("It is not your turn".to_string());
        }
        if actions.len() > MAX_CARDS_PER_TURN {
            return Err("You can play at most three cards per turn".to_string());
        }

        let mut played_ids = Vec::new();
        for action in actions {
            let (card_id, expected_kind) = action.card_details();
            if played_ids.contains(&card_id) {
                return Err("A card can only be played once per turn".to_string());
            }
            let card = self
                .cards_for(role)
                .hand
                .iter()
                .find(|card| card.id == card_id)
                .ok_or_else(|| "The selected card is not in your hand".to_string())?;
            if card.kind != expected_kind {
                return Err("The selected card does not match this action".to_string());
            }
            played_ids.push(card_id);
        }

        for action in actions {
            let (card_id, _) = action.card_details();
            let card = {
                let player_cards = self.cards_for_mut(role);
                let card_index = player_cards
                    .hand
                    .iter()
                    .position(|card| card.id == card_id)
                    .expect("validated card remains in hand");
                player_cards.hand.remove(card_index)
            };
            self.resolve_action(role, action, &card)?;
            self.cards_for_mut(role).discard(card);
            if self.winner.is_some() {
                break;
            }
        }

        if self.winner.is_none() {
            self.active_role = match role {
                PlayerRole::Attacker => PlayerRole::Defender,
                PlayerRole::Defender => {
                    self.round += 1;
                    PlayerRole::Attacker
                }
            };
            self.cards_for_mut(self.active_role)
                .draw_to(STARTING_HAND_SIZE);
        }
        Ok(())
    }

    fn resolve_action(
        &mut self,
        role: PlayerRole,
        action: &GameAction,
        card: &Card,
    ) -> Result<(), String> {
        let target_id = action.target_id();
        match (role, action) {
            (PlayerRole::Attacker, GameAction::Occupy { .. }) => {
                let target = self
                    .cell(target_id)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                if target.id == "core"
                    || target.occupied_by_attacker
                    || target.base_health.is_some()
                {
                    return Err("Choose an empty cell without a base".to_string());
                }
                if !self.is_adjacent_to_territory(target_id) {
                    return Err("Occupy a cell next to your existing territory".to_string());
                }
                self.cell_mut(target_id)
                    .expect("validated target exists")
                    .occupied_by_attacker = true;
            }
            (PlayerRole::Attacker, GameAction::Attack { .. }) => {
                if !self.is_adjacent_to_territory(target_id) {
                    return Err("Attack a cell next to your territory".to_string());
                }
                let damage = card.damage.unwrap_or(1);
                if target_id == "core" {
                    self.core_health = self.core_health.saturating_sub(damage);
                    if self.core_health == 0 {
                        self.winner = Some(PlayerRole::Attacker);
                    }
                } else {
                    let target = self
                        .cell_mut(target_id)
                        .ok_or_else(|| "That cell does not exist".to_string())?;
                    let health = target
                        .base_health
                        .as_mut()
                        .ok_or_else(|| "There is no base on that cell".to_string())?;
                    *health = health.saturating_sub(damage);
                    if *health == 0 {
                        target.base_health = None;
                    }
                }
            }
            (PlayerRole::Defender, GameAction::Base { .. }) => {
                let target_index = self
                    .cells
                    .iter()
                    .position(|cell| cell.id == target_id)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                let target = &self.cells[target_index];
                if target.base_health.is_some() || target.occupied_by_attacker {
                    return Err("That cell is already occupied".to_string());
                }
                if !Self::is_base_target(&self.cells, target) {
                    return Err("Build on a first-ring corner or next to a base".to_string());
                }
                self.cells[target_index].base_health = Some(BASE_HEALTH);
            }
            (PlayerRole::Defender, GameAction::Attack { .. }) => {
                let target = self
                    .cell(target_id)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                if !target.occupied_by_attacker {
                    return Err("Choose a cell occupied by the attacker".to_string());
                }
                self.attacker_health = self
                    .attacker_health
                    .saturating_sub(card.damage.unwrap_or(1));
                if self.attacker_health == 0 {
                    self.winner = Some(PlayerRole::Defender);
                }
            }
            _ => return Err("This card cannot be used by your side".to_string()),
        }
        Ok(())
    }

    fn legal_targets(&self) -> GameLegalTargets {
        let mut targets = GameLegalTargets {
            occupy: Vec::new(),
            attacker_attack: Vec::new(),
            defender_attack: Vec::new(),
            base: Vec::new(),
        };
        if self.winner.is_some() || self.phase != GamePhase::Playing {
            return targets;
        }

        for cell in &self.cells {
            if self.is_adjacent_to_territory(&cell.id) {
                if cell.id == "core" && self.core_health > 0 {
                    targets.attacker_attack.push(cell.id.clone());
                } else if cell.base_health.is_some() {
                    targets.attacker_attack.push(cell.id.clone());
                } else if cell.id != "core" && !cell.occupied_by_attacker {
                    targets.occupy.push(cell.id.clone());
                }
            }
            if cell.occupied_by_attacker {
                targets.defender_attack.push(cell.id.clone());
            }
            if !cell.occupied_by_attacker
                && cell.base_health.is_none()
                && Self::is_base_target(&self.cells, cell)
            {
                targets.base.push(cell.id.clone());
            }
        }
        targets
    }

    fn is_base_target(cells: &[GameCell], target: &GameCell) -> bool {
        let first_ring_corner = target.ring == 1 && !target.midpoint;
        let next_to_base = target.neighbors.iter().any(|neighbor_id| {
            neighbor_id == "core"
                || cells
                    .iter()
                    .any(|cell| cell.id == *neighbor_id && cell.base_health.is_some())
        });
        first_ring_corner || next_to_base
    }

    fn is_adjacent_to_territory(&self, target_id: &str) -> bool {
        self.cell(target_id).is_some_and(|target| {
            target.neighbors.iter().any(|neighbor_id| {
                self.cell(neighbor_id)
                    .is_some_and(|cell| cell.occupied_by_attacker)
            })
        })
    }

    fn cards_for(&self, role: PlayerRole) -> &PlayerCards {
        match role {
            PlayerRole::Attacker => &self.attacker_cards,
            PlayerRole::Defender => &self.defender_cards,
        }
    }

    fn cards_for_mut(&mut self, role: PlayerRole) -> &mut PlayerCards {
        match role {
            PlayerRole::Attacker => &mut self.attacker_cards,
            PlayerRole::Defender => &mut self.defender_cards,
        }
    }

    fn cell(&self, id: &str) -> Option<&GameCell> {
        self.cells.iter().find(|cell| cell.id == id)
    }

    fn cell_mut(&mut self, id: &str) -> Option<&mut GameCell> {
        self.cells.iter_mut().find(|cell| cell.id == id)
    }
}

impl GameAction {
    fn card_details(&self) -> (u32, CardKind) {
        match self {
            Self::Occupy { card_id, .. } => (*card_id, CardKind::Occupy),
            Self::Attack { card_id, .. } => (*card_id, CardKind::Attack),
            Self::Base { card_id, .. } => (*card_id, CardKind::Base),
        }
    }

    fn target_id(&self) -> &str {
        match self {
            Self::Occupy { target_id, .. }
            | Self::Attack { target_id, .. }
            | Self::Base { target_id, .. } => target_id,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn board_has_three_rings_and_six_start_positions() {
        let game = Game::new();
        assert_eq!(game.cells.len(), 25);
        assert_eq!(
            game.cells
                .iter()
                .filter(|cell| cell.ring == 3 && cell.midpoint)
                .count(),
            6
        );
        assert_eq!(game.cells[0].neighbors.len(), 6);
    }

    #[test]
    fn occupying_expands_and_keeps_the_existing_territory() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.attacker_cards.hand[0].kind = CardKind::Occupy;
        game.attacker_cards.hand[1].kind = CardKind::Occupy;
        let first_card = game.attacker_cards.hand[0].id;
        let second_card = game.attacker_cards.hand[1].id;

        game.submit_turn(
            PlayerRole::Attacker,
            &[
                GameAction::Occupy {
                    card_id: first_card,
                    target_id: "r3-0".to_string(),
                },
                GameAction::Occupy {
                    card_id: second_card,
                    target_id: "r2-0".to_string(),
                },
            ],
        )
        .unwrap();

        assert!(game.cell("r3m-0").unwrap().occupied_by_attacker);
        assert!(game.cell("r3-0").unwrap().occupied_by_attacker);
        assert!(game.cell("r2-0").unwrap().occupied_by_attacker);
    }

    #[test]
    fn public_legal_targets_show_territory_attack_and_build_options() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        let targets = game.public_view().legal_targets;
        assert!(targets.occupy.contains(&"r3-0".to_string()));
        assert!(targets.defender_attack.contains(&"r3m-0".to_string()));
        assert!(!targets.defender_attack.contains(&"core".to_string()));

        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        let targets = game.public_view().legal_targets;
        assert!(targets.base.contains(&"r1-0".to_string()));
        assert!(targets.defender_attack.contains(&"r3m-0".to_string()));
    }

    #[test]
    fn invalid_occupying_does_not_consume_the_card_or_turn() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.attacker_cards.hand[0].kind = CardKind::Occupy;
        let card_id = game.attacker_cards.hand[0].id;

        let result = game.submit_turn(
            PlayerRole::Attacker,
            &[GameAction::Occupy {
                card_id,
                target_id: "r1-0".to_string(),
            }],
        );

        assert!(result.is_err());
        assert!(
            game.attacker_cards
                .hand
                .iter()
                .any(|card| card.id == card_id)
        );
        assert_eq!(game.active_role, PlayerRole::Attacker);
    }

    #[test]
    fn company_attack_must_target_an_occupied_cell_and_damages_shared_health() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        game.defender_cards.hand[0].kind = CardKind::Attack;
        game.defender_cards.hand[0].damage = Some(1);
        let card_id = game.defender_cards.hand[0].id;

        let invalid = game.submit_turn(
            PlayerRole::Defender,
            &[GameAction::Attack {
                card_id,
                target_id: "core".to_string(),
            }],
        );
        assert!(invalid.is_err());
        assert_eq!(game.attacker_health, STARTING_HEALTH);

        game.submit_turn(
            PlayerRole::Defender,
            &[GameAction::Attack {
                card_id,
                target_id: "r3m-0".to_string(),
            }],
        )
        .unwrap();
        assert_eq!(game.attacker_health, STARTING_HEALTH - 1);
    }

    #[test]
    fn company_can_place_a_base_on_a_legal_empty_cell() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        game.defender_cards.hand[0].kind = CardKind::Base;
        let card_id = game.defender_cards.hand[0].id;

        game.submit_turn(
            PlayerRole::Defender,
            &[GameAction::Base {
                card_id,
                target_id: "r1-0".to_string(),
            }],
        )
        .unwrap();
        assert_eq!(game.cell("r1-0").unwrap().base_health, Some(BASE_HEALTH));
    }

    #[test]
    fn attacker_can_attack_the_core_from_adjacent_territory() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.cell_mut("r1-0").unwrap().occupied_by_attacker = true;
        game.core_health = 1;
        game.attacker_cards.hand[0].kind = CardKind::Attack;
        game.attacker_cards.hand[0].damage = Some(1);
        let card_id = game.attacker_cards.hand[0].id;

        game.submit_turn(
            PlayerRole::Attacker,
            &[GameAction::Attack {
                card_id,
                target_id: "core".to_string(),
            }],
        )
        .unwrap();
        assert_eq!(game.winner, Some(PlayerRole::Attacker));
        assert_eq!(game.core_health, 0);
    }

    #[test]
    fn turns_alternate_and_refill_each_hand_to_six() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        assert_eq!(game.active_role, PlayerRole::Defender);
        assert_eq!(game.defender_cards.hand.len(), STARTING_HAND_SIZE);
        game.submit_turn(PlayerRole::Defender, &[]).unwrap();
        assert_eq!(game.active_role, PlayerRole::Attacker);
        assert_eq!(game.round, 2);
        assert_eq!(game.attacker_cards.hand.len(), STARTING_HAND_SIZE);
    }
}
