use serde::{Deserialize, Serialize};

use super::{
    board::{GameCell, PlacedCard, build_cells},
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
    Occupy {
        card_id: u32,
        target_id: String,
    },
    Attack {
        card_id: u32,
        target_id: String,
    },
    Base {
        card_id: u32,
        target_id: String,
    },
    Firewall {
        card_id: u32,
        edge_from: String,
        edge_to: String,
    },
    Reclaim {
        card_id: u32,
        target_id: String,
    },
}

#[derive(Clone, Deserialize, Serialize)]
pub struct FirewallEdge {
    pub from: String,
    pub to: String,
    pub health: u8,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GamePhase {
    ChoosingPosition,
    Planning,
    Resolving,
}

#[derive(Clone, Serialize)]
pub struct GameLegalTargets {
    pub occupy: Vec<String>,
    pub attacker_attack: Vec<String>,
    pub defender_attack: Vec<String>,
    pub base: Vec<String>,
    pub firewall: Vec<String>,
    pub reclaim: Vec<String>,
}

#[derive(Clone, Serialize)]
pub struct GamePublicView {
    pub cells: Vec<GameCell>,
    pub firewalls: Vec<FirewallEdge>,
    pub core_health: u8,
    pub attacker_health: u8,
    pub round: u32,
    pub active_role: PlayerRole,
    pub phase: GamePhase,
    pub winner: Option<PlayerRole>,
    pub attacker_submitted: bool,
    pub defender_submitted: bool,
    pub resolution_step: Option<u8>,
    pub last_resolution: Option<String>,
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

#[derive(Clone, Deserialize, Serialize)]
pub struct Game {
    cells: Vec<GameCell>,
    firewalls: Vec<FirewallEdge>,
    core_health: u8,
    attacker_health: u8,
    round: u32,
    active_role: PlayerRole,
    phase: GamePhase,
    winner: Option<PlayerRole>,
    attacker_cards: PlayerCards,
    defender_cards: PlayerCards,
    attacker_plan: Option<Vec<GameAction>>,
    defender_plan: Option<Vec<GameAction>>,
    resolution_step: Option<u8>,
    last_resolution: Option<String>,
}

/// The target a player declared and the single object that actually receives an attack.
#[derive(Clone, Debug, PartialEq, Eq)]
enum AttackTarget {
    Cell(String),
    Firewall(String, String),
}

struct AttackContext<'a> {
    role: PlayerRole,
    declared_target: &'a str,
    resolved_target: AttackTarget,
    damage: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum AttackPriority {
    Redirect = 100,
    Block = 200,
    Mitigate = 300,
    CalculateDamage = 400,
    Apply = 500,
}

struct AttackEffect {
    priority: AttackPriority,
    stable_key: String,
    kind: AttackEffectKind,
}

enum AttackEffectKind {
    RedirectToFirewall(String, String),
}

impl Game {
    pub fn new() -> Self {
        let mut game = Self {
            cells: build_cells(),
            firewalls: Vec::new(),
            core_health: CORE_HEALTH,
            attacker_health: STARTING_HEALTH,
            round: 1,
            active_role: PlayerRole::Attacker,
            phase: GamePhase::ChoosingPosition,
            winner: None,
            attacker_cards: PlayerCards::new(PlayerRole::Attacker),
            defender_cards: PlayerCards::new(PlayerRole::Defender),
            attacker_plan: None,
            defender_plan: None,
            resolution_step: None,
            last_resolution: None,
        };
        game.cards_for_mut(PlayerRole::Attacker)
            .draw_to(STARTING_HAND_SIZE);
        game
    }

    pub fn public_view(&self) -> GamePublicView {
        GamePublicView {
            cells: self.cells.clone(),
            firewalls: self.firewalls.clone(),
            core_health: self.core_health,
            attacker_health: self.attacker_health,
            round: self.round,
            active_role: self.active_role,
            phase: self.phase,
            winner: self.winner,
            attacker_submitted: self.attacker_plan.is_some(),
            defender_submitted: self.defender_plan.is_some(),
            resolution_step: self.resolution_step,
            last_resolution: self.last_resolution.clone(),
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
        self.phase = GamePhase::Planning;
        self.cards_for_mut(PlayerRole::Attacker)
            .draw_to(STARTING_HAND_SIZE);
        self.cards_for_mut(PlayerRole::Defender)
            .draw_to(STARTING_HAND_SIZE);
        Ok(())
    }

    pub fn submit_turn(&mut self, role: PlayerRole, actions: &[GameAction]) -> Result<(), String> {
        let mut next = self.clone();
        next.commit_plan(role, actions)?;
        *self = next;
        Ok(())
    }

    /// Rebuilds a selection preview from the live game for each request. The clone is
    /// never stored, so preview actions cannot affect turn resolution.
    pub fn preview_turn(
        &self,
        role: PlayerRole,
        actions: &[GameAction],
    ) -> Result<GamePublicView, String> {
        if self.phase != GamePhase::Planning || self.winner.is_some() {
            return Err("The round is not accepting selections".to_string());
        }
        if actions.len() > MAX_CARDS_PER_TURN {
            return Err("You can select up to three cards per round".to_string());
        }
        let mut preview = self.clone();
        let mut played_ids = Vec::new();
        for action in actions {
            let (card_id, expected_kind) = action.card_details();
            if played_ids.contains(&card_id) {
                return Err("A card can only be played once per turn".to_string());
            }
            let card = preview
                .cards_for(role)
                .hand
                .iter()
                .find(|card| card.id == card_id)
                .ok_or_else(|| "The selected card is not in your hand".to_string())?
                .clone();
            if card.kind != expected_kind {
                return Err("The selected card does not match this action".to_string());
            }
            let mut next = preview.clone();
            next.resolve_action(role, action, &card)?;
            preview = next;
            played_ids.push(card_id);
        }
        Ok(preview.public_view())
    }

    pub fn redraw_card(&mut self, role: PlayerRole, card_id: u32) -> Result<(), String> {
        if self.phase != GamePhase::Planning
            || self.winner.is_some()
            || self.plan_for(role).is_some()
        {
            return Err("カード交換は選択確定前に行えます".to_string());
        }
        let cards = self.cards_for_mut(role);
        let index = cards
            .hand
            .iter()
            .position(|card| card.id == card_id)
            .ok_or_else(|| "交換するカードが手札にありません".to_string())?;
        let card = cards.hand.remove(index);
        cards.discard(card);
        cards.draw_one();
        Ok(())
    }

    fn commit_plan(&mut self, role: PlayerRole, actions: &[GameAction]) -> Result<(), String> {
        if self.winner.is_some() {
            return Err("The game has already ended".to_string());
        }
        if self.phase != GamePhase::Planning {
            return Err("The round is not accepting selections".to_string());
        }
        if self.plan_for(role).is_some() {
            return Err("Your selection is already confirmed".to_string());
        }
        if actions.len() > MAX_CARDS_PER_TURN {
            return Err("You can select up to three cards per round".to_string());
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

        self.set_plan(role, Some(actions.to_vec()));
        if self.attacker_plan.is_some() && self.defender_plan.is_some() {
            self.phase = GamePhase::Resolving;
            self.resolution_step = Some(0);
            self.active_role = PlayerRole::Attacker;
            self.last_resolution = Some("両陣営の選択が確定しました".to_string());
        }
        Ok(())
    }

    pub fn advance_resolution(&mut self) -> Result<(), String> {
        if self.phase != GamePhase::Resolving {
            return Err("The round is not resolving".to_string());
        }
        if self.winner.is_some() {
            return Err("The game has already ended".to_string());
        }
        let step = self
            .resolution_step
            .ok_or_else(|| "Resolution step is missing".to_string())?;
        if step >= 6 {
            return Err("The round has already resolved".to_string());
        }
        let role = if step % 2 == 0 {
            PlayerRole::Attacker
        } else {
            PlayerRole::Defender
        };
        let slot = (step / 2) as usize;
        self.active_role = role;
        let action = self.plan_for(role).and_then(|plan| plan.get(slot)).cloned();
        let outcome = if let Some(action) = action {
            let (card_id, _) = action.card_details();
            let index = self
                .cards_for(role)
                .hand
                .iter()
                .position(|card| card.id == card_id);
            if let Some(index) = index {
                let card = self.cards_for_mut(role).hand.remove(index);
                let result = self.resolve_action(role, &action, &card);
                self.cards_for_mut(role).discard(card);
                match result {
                    Ok(()) => format!("{}{}番を解決しました", role_label(role), slot + 1),
                    Err(reason) => format!("{}{}番は不発: {}", role_label(role), slot + 1, reason),
                }
            } else {
                format!(
                    "{}{}番は不発: カードが手札にありません",
                    role_label(role),
                    slot + 1
                )
            }
        } else {
            format!("{}{}番はパス", role_label(role), slot + 1)
        };
        self.last_resolution = Some(outcome);
        if self.winner.is_some() {
            self.resolution_step = Some(step + 1);
            return Ok(());
        }
        if step == 5 {
            self.phase = GamePhase::Planning;
            self.resolution_step = None;
            self.attacker_plan = None;
            self.defender_plan = None;
            self.round += 1;
            self.active_role = PlayerRole::Attacker;
            self.cards_for_mut(PlayerRole::Attacker)
                .draw_to(STARTING_HAND_SIZE);
            self.cards_for_mut(PlayerRole::Defender)
                .draw_to(STARTING_HAND_SIZE);
            self.last_resolution = Some("ラウンドの解決が完了しました".to_string());
        } else {
            self.resolution_step = Some(step + 1);
            self.active_role = if step % 2 == 0 {
                PlayerRole::Defender
            } else {
                PlayerRole::Attacker
            };
        }
        Ok(())
    }

    fn plan_for(&self, role: PlayerRole) -> Option<&Vec<GameAction>> {
        match role {
            PlayerRole::Attacker => self.attacker_plan.as_ref(),
            PlayerRole::Defender => self.defender_plan.as_ref(),
        }
    }

    fn set_plan(&mut self, role: PlayerRole, plan: Option<Vec<GameAction>>) {
        match role {
            PlayerRole::Attacker => self.attacker_plan = plan,
            PlayerRole::Defender => self.defender_plan = plan,
        }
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
                let target = self.cell_mut(target_id).expect("validated target exists");
                target.placed_card = Some(PlacedCard {
                    owner: PlayerRole::Attacker,
                    kind: card.kind,
                    name: card.name,
                    attributes: card.attributes,
                    effect_text: card.effect_text.clone(),
                    health: None,
                });
            }
            (PlayerRole::Attacker, GameAction::Attack { .. }) => {
                self.resolve_attack(role, target_id, card)?;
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
                self.cells[target_index].base_health = Some(match card.name {
                    super::cards::CardName::VpnEquipment
                    | super::cards::CardName::Vpn
                    | super::cards::CardName::Sandbox
                    | super::cards::CardName::Edr
                    | super::cards::CardName::Waf => 4,
                    super::cards::CardName::DdosScrubbing | super::cards::CardName::Backup => 5,
                    super::cards::CardName::Decoy => 2,
                    _ => BASE_HEALTH,
                });
                self.cells[target_index].placed_card = Some(PlacedCard {
                    owner: PlayerRole::Defender,
                    kind: card.kind,
                    name: card.name,
                    attributes: card.attributes,
                    effect_text: card.effect_text.clone(),
                    health: self.cells[target_index].base_health,
                });
            }
            (PlayerRole::Defender, GameAction::Reclaim { .. }) => {
                let target = self
                    .cell_mut(target_id)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                if !target.occupied_by_attacker {
                    return Err("Choose a cell occupied by the attacker".to_string());
                }
                target.occupied_by_attacker = false;
                target.placed_card = None;
            }
            (
                PlayerRole::Defender,
                GameAction::Firewall {
                    edge_from, edge_to, ..
                },
            ) => {
                let from = self
                    .cell(edge_from)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                if !from.neighbors.iter().any(|id| id == edge_to) {
                    return Err("Choose two adjacent cells".to_string());
                }
                let (from, to) = ordered_edge(edge_from, edge_to);
                let borders_defense = self
                    .cell(edge_from)
                    .is_some_and(|cell| cell.base_health.is_some())
                    || self
                        .cell(edge_to)
                        .is_some_and(|cell| cell.base_health.is_some());
                if !borders_defense {
                    return Err("防御側の配置マスと隣接マスの間に設置してください".to_string());
                }
                if self
                    .firewalls
                    .iter()
                    .any(|edge| edge.from == from && edge.to == to)
                {
                    return Err("A firewall already blocks that path".to_string());
                }
                self.firewalls.push(FirewallEdge {
                    from,
                    to,
                    health: card.damage.unwrap_or(3),
                });
            }
            (PlayerRole::Defender, GameAction::Attack { .. }) => {
                let target = self
                    .cell(target_id)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                if !target.occupied_by_attacker {
                    return Err("Choose a cell occupied by the attacker".to_string());
                }
                let damage =
                    (super::cards::handler)(card.effect)(card, target_id, card.damage.unwrap_or(1));
                self.attacker_health = self.attacker_health.saturating_sub(damage);
                if self.attacker_health == 0 {
                    self.winner = Some(PlayerRole::Defender);
                }
            }
            _ => return Err("This card cannot be used by your side".to_string()),
        }
        Ok(())
    }

    /// Attack effects are evaluated against the live board in this fixed order:
    /// redirect (Firewall), block, mitigate, card damage calculation, apply.
    /// Within redirect candidates, the canonical edge id gives a stable tie break.
    fn resolve_attack(
        &mut self,
        role: PlayerRole,
        declared_target: &str,
        card: &Card,
    ) -> Result<(), String> {
        let (initial, direct_firewall) = if let Some((a, b)) = parse_edge(declared_target) {
            let (from, to) = ordered_edge(&a, &b);
            let edge = self
                .firewalls
                .iter()
                .find(|e| e.from == from && e.to == to)
                .ok_or_else(|| "There is no firewall on that path".to_string())?;
            if !self.is_on_or_adjacent_to_territory(&edge.from)
                && !self.is_on_or_adjacent_to_territory(&edge.to)
            {
                return Err("Attack a firewall next to your territory".to_string());
            }
            (AttackTarget::Firewall(from, to), true)
        } else {
            if self.cell(declared_target).is_none() {
                return Err("That cell does not exist".to_string());
            }
            if !self.has_open_attack_route(declared_target)
                && !self.has_attack_route(declared_target)
            {
                return Err("Attack a cell next to your territory".to_string());
            }
            (AttackTarget::Cell(declared_target.to_string()), false)
        };
        let mut context = AttackContext {
            role,
            declared_target,
            resolved_target: initial,
            damage: card.damage.unwrap_or(1),
        };

        // Gather live effects and evaluate them by stage, then by a stable key.
        // Direct Firewall attacks remain direct and cannot redirect to another Firewall.
        let mut effects = Vec::new();
        if !direct_firewall {
            if let AttackTarget::Cell(target) = &context.resolved_target {
                let blockers: Vec<_> = self
                    .firewalls
                    .iter()
                    .filter(|edge| {
                        (edge.from == *target || edge.to == *target)
                            && self
                                .cell(if edge.from == *target {
                                    &edge.to
                                } else {
                                    &edge.from
                                })
                                .is_some_and(|cell| cell.occupied_by_attacker)
                    })
                    .map(|edge| (edge.from.clone(), edge.to.clone()))
                    .collect();
                for (from, to) in blockers {
                    effects.push(AttackEffect {
                        priority: AttackPriority::Redirect,
                        stable_key: format!("{from}>{to}"),
                        kind: AttackEffectKind::RedirectToFirewall(from, to),
                    });
                }
            }
        }
        effects.sort_by(|a, b| {
            a.priority
                .cmp(&b.priority)
                .then_with(|| a.stable_key.cmp(&b.stable_key))
        });
        for effect in effects {
            match effect.kind {
                AttackEffectKind::RedirectToFirewall(from, to) => {
                    context.resolved_target = AttackTarget::Firewall(from, to);
                    break;
                }
            }
        }
        // Block and mitigation stages currently have no installed effects. They precede
        // card damage calculation; future effects can be added to the same ordered list.
        let effect_target = match &context.resolved_target {
            AttackTarget::Cell(id) => id.clone(),
            AttackTarget::Firewall(from, to) => format!("{from}>{to}"),
        };
        context.damage = (super::cards::handler)(card.effect)(card, &effect_target, context.damage);
        match context.resolved_target {
            AttackTarget::Firewall(from, to) => {
                let index = self
                    .firewalls
                    .iter()
                    .position(|e| e.from == from && e.to == to)
                    .ok_or_else(|| "The firewall is no longer present".to_string())?;
                self.firewalls[index].health =
                    self.firewalls[index].health.saturating_sub(context.damage);
                if self.firewalls[index].health == 0 {
                    self.firewalls.remove(index);
                }
            }
            AttackTarget::Cell(id) if id == "core" => {
                self.core_health = self.core_health.saturating_sub(context.damage);
                if self.core_health == 0 {
                    self.winner = Some(PlayerRole::Attacker);
                }
            }
            AttackTarget::Cell(id) => {
                let target = self
                    .cell_mut(&id)
                    .ok_or_else(|| "That cell does not exist".to_string())?;
                let health = target
                    .base_health
                    .as_mut()
                    .ok_or_else(|| "There is no base on that cell".to_string())?;
                *health = health.saturating_sub(context.damage);
                if *health == 0 {
                    target.base_health = None;
                    target.placed_card = None;
                } else if let Some(placed) = target.placed_card.as_mut() {
                    placed.health = Some(*health);
                }
            }
        }
        let _ = (context.role, context.declared_target);
        Ok(())
    }

    fn has_attack_route(&self, target_id: &str) -> bool {
        self.cell(target_id).is_some_and(|target| {
            target
                .neighbors
                .iter()
                .any(|id| self.cell(id).is_some_and(|cell| cell.occupied_by_attacker))
        })
    }

    fn is_on_or_adjacent_to_territory(&self, cell_id: &str) -> bool {
        self.cell(cell_id)
            .is_some_and(|cell| cell.occupied_by_attacker)
            || self.is_adjacent_to_territory(cell_id)
    }

    fn has_open_attack_route(&self, target_id: &str) -> bool {
        self.cell(target_id).is_some_and(|target| {
            target.neighbors.iter().any(|id| {
                self.cell(id).is_some_and(|cell| cell.occupied_by_attacker)
                    && !self.is_firewall_blocking(target_id, id)
            })
        })
    }

    fn legal_targets(&self) -> GameLegalTargets {
        let mut targets = GameLegalTargets {
            occupy: Vec::new(),
            attacker_attack: Vec::new(),
            defender_attack: Vec::new(),
            base: Vec::new(),
            firewall: Vec::new(),
            reclaim: Vec::new(),
        };
        if self.winner.is_some() || self.phase != GamePhase::Planning {
            return targets;
        }

        for cell in &self.cells {
            if self.has_open_attack_route(&cell.id) {
                if cell.id == "core" && self.core_health > 0 {
                    targets.attacker_attack.push(cell.id.clone());
                } else if cell.base_health.is_some() {
                    targets.attacker_attack.push(cell.id.clone());
                } else if cell.id != "core" && !cell.occupied_by_attacker {
                    targets.occupy.push(cell.id.clone());
                }
            } else if self.has_attack_route(&cell.id)
                && (cell.id == "core" || cell.base_health.is_some())
            {
                // A currently blocked path can still be declared; resolution redirects it
                // to the blocking Firewall using the then-current board state.
                targets.attacker_attack.push(cell.id.clone());
            }
            if cell.occupied_by_attacker {
                targets.defender_attack.push(cell.id.clone());
                targets.reclaim.push(cell.id.clone());
            }
            if !cell.occupied_by_attacker
                && cell.base_health.is_none()
                && Self::is_base_target(&self.cells, cell)
            {
                targets.base.push(cell.id.clone());
            }
        }
        for edge in &self.firewalls {
            if edge.health > 0
                && (self.is_adjacent_to_territory(&edge.from)
                    || self.is_adjacent_to_territory(&edge.to))
            {
                targets
                    .attacker_attack
                    .push(format!("{}>{}", edge.from, edge.to));
            }
        }
        for cell in &self.cells {
            if cell.base_health.is_none() {
                continue;
            }
            for neighbor in &cell.neighbors {
                if self.is_firewall_blocking(&cell.id, neighbor) {
                    continue;
                }
                let (from, to) = ordered_edge(&cell.id, neighbor);
                targets.firewall.push(format!("{from}>{to}"));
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
                if self.is_firewall_blocking(&target.id, neighbor_id) {
                    return false;
                }
                self.cell(neighbor_id)
                    .is_some_and(|cell| cell.occupied_by_attacker)
            })
        })
    }

    fn is_firewall_blocking(&self, first: &str, second: &str) -> bool {
        let (from, to) = ordered_edge(first, second);
        self.firewalls
            .iter()
            .any(|edge| edge.from == from && edge.to == to && edge.health > 0)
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
            Self::Base { card_id, .. } => (*card_id, CardKind::Placement),
            Self::Firewall { card_id, .. } => (*card_id, CardKind::Firewall),
            Self::Reclaim { card_id, .. } => (*card_id, CardKind::Reclaim),
        }
    }

    fn target_id(&self) -> &str {
        match self {
            Self::Occupy { target_id, .. }
            | Self::Attack { target_id, .. }
            | Self::Base { target_id, .. } => target_id,
            Self::Firewall { edge_from, .. } => edge_from,
            Self::Reclaim { target_id, .. } => target_id,
        }
    }
}

fn ordered_edge(first: &str, second: &str) -> (String, String) {
    if first <= second {
        (first.to_string(), second.to_string())
    } else {
        (second.to_string(), first.to_string())
    }
}

fn parse_edge(value: &str) -> Option<(String, String)> {
    let (first, second) = value.split_once('>')?;
    Some((first.to_string(), second.to_string()))
}

fn role_label(role: PlayerRole) -> &'static str {
    match role {
        PlayerRole::Attacker => "攻撃",
        PlayerRole::Defender => "防御",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn resolve_round(game: &mut Game) {
        for _ in 0..6 {
            if game.winner.is_some() || game.phase != GamePhase::Resolving {
                break;
            }
            game.advance_resolution().unwrap();
        }
    }

    fn attack_fixture(effect: super::super::cards::CardEffect) -> (Game, Card) {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.cell_mut("r1-0").unwrap().occupied_by_attacker = true;
        game.cell_mut("r1-1").unwrap().base_health = Some(5);
        let mut card = game.attacker_cards.hand[0].clone();
        card.kind = CardKind::Attack;
        card.effect = effect;
        card.damage = Some(1);
        (game, card)
    }

    fn firewall(game: &mut Game, from: &str, to: &str, health: u8) {
        let (from, to) = ordered_edge(from, to);
        game.firewalls.push(FirewallEdge { from, to, health });
    }

    #[test]
    fn attack_hits_declared_base_when_route_is_open_and_intercepts_when_blocked() {
        let (mut open, card) = attack_fixture(super::super::cards::CardEffect::Damage);
        open.resolve_attack(PlayerRole::Attacker, "r1-1", &card)
            .unwrap();
        assert_eq!(open.cell("r1-1").unwrap().base_health, Some(4));

        let (mut blocked, card) = attack_fixture(super::super::cards::CardEffect::Damage);
        firewall(&mut blocked, "r1-0", "r1-1", 3);
        blocked
            .resolve_attack(PlayerRole::Attacker, "r1-1", &card)
            .unwrap();
        assert_eq!(blocked.firewalls[0].health, 2);
        assert_eq!(blocked.cell("r1-1").unwrap().base_health, Some(5));
    }

    #[test]
    fn firewall_selected_after_commit_intercepts_without_penetration() {
        let (mut game, mut card) = attack_fixture(super::super::cards::CardEffect::Damage);
        // Simulates a defense placement resolved after the attacker committed the target.
        firewall(&mut game, "r1-0", "r1-1", 1);
        card.damage = Some(3);
        game.resolve_attack(PlayerRole::Attacker, "r1-1", &card)
            .unwrap();
        assert!(game.firewalls.is_empty());
        assert_eq!(game.cell("r1-1").unwrap().base_health, Some(5));
    }

    #[test]
    fn multiple_blocking_firewalls_choose_the_lexically_first_edge() {
        let (mut game, card) = attack_fixture(super::super::cards::CardEffect::Damage);
        game.cell_mut("r1-2").unwrap().occupied_by_attacker = true;
        firewall(&mut game, "r1-2", "r1-1", 3);
        firewall(&mut game, "r1-0", "r1-1", 3);
        game.resolve_attack(PlayerRole::Attacker, "r1-1", &card)
            .unwrap();
        assert_eq!(
            game.firewalls
                .iter()
                .find(|edge| edge.from == "r1-0" && edge.to == "r1-1")
                .unwrap()
                .health,
            2
        );
        assert_eq!(
            game.firewalls
                .iter()
                .find(|edge| edge.from == "r1-1" && edge.to == "r1-2")
                .unwrap()
                .health,
            3
        );
    }

    #[test]
    fn direct_firewall_attack_uses_card_effect_and_is_deterministic() {
        let (mut game, card) = attack_fixture(super::super::cards::CardEffect::HeavyDamage);
        firewall(&mut game, "r1-0", "r1-1", 3);
        firewall(&mut game, "r1-1", "r1-2", 3);
        game.resolve_attack(PlayerRole::Attacker, "r1-0>r1-1", &card)
            .unwrap();
        // HeavyDamage adds one; a direct attack damages only its declared edge.
        assert_eq!(
            game.firewalls
                .iter()
                .find(|e| e.from == "r1-0" && e.to == "r1-1")
                .unwrap()
                .health,
            1
        );
        assert_eq!(
            game.firewalls
                .iter()
                .find(|e| e.from == "r1-1" && e.to == "r1-2")
                .unwrap()
                .health,
            3
        );
    }

    #[test]
    fn missing_firewall_attack_fails_without_changing_health_or_cards() {
        let (mut game, card) = attack_fixture(super::super::cards::CardEffect::Damage);
        let hand_before = game.attacker_cards.hand.len();
        assert!(
            game.resolve_attack(PlayerRole::Attacker, "r1-0>r1-1", &card)
                .is_err()
        );
        assert_eq!(game.cell("r1-1").unwrap().base_health, Some(5));
        assert_eq!(game.attacker_cards.hand.len(), hand_before);
    }

    #[test]
    fn attack_effect_stages_have_fixed_priority_and_core_win_still_works() {
        assert!(AttackPriority::Redirect < AttackPriority::Block);
        assert!(AttackPriority::Block < AttackPriority::Mitigate);
        assert!(AttackPriority::Mitigate < AttackPriority::CalculateDamage);
        assert!(AttackPriority::CalculateDamage < AttackPriority::Apply);
        let (mut game, card) = attack_fixture(super::super::cards::CardEffect::Damage);
        game.core_health = 1;
        game.cell_mut("r1-0")
            .unwrap()
            .neighbors
            .push("core".to_string());
        game.resolve_attack(PlayerRole::Attacker, "core", &card)
            .unwrap();
        assert_eq!(game.winner, Some(PlayerRole::Attacker));
    }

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
        game.submit_turn(PlayerRole::Defender, &[]).unwrap();
        resolve_round(&mut game);

        assert!(game.cell("r3m-0").unwrap().occupied_by_attacker);
        assert!(game.cell("r3-0").unwrap().occupied_by_attacker);
        assert!(game.cell("r2-0").unwrap().occupied_by_attacker);
    }

    #[test]
    fn preview_applies_occupy_then_exposes_new_attack_route_without_mutating_game() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        let occupy_target = "r3-0".to_string();
        let attack_target = "r1-0".to_string();
        game.cell_mut(&occupy_target)
            .unwrap()
            .neighbors
            .push(attack_target.clone());
        game.cell_mut(&attack_target)
            .unwrap()
            .neighbors
            .push(occupy_target.clone());
        game.cell_mut(&attack_target).unwrap().base_health = Some(3);
        let occupy_id = game.attacker_cards.hand[0].id;
        let attack_id = game.attacker_cards.hand[1].id;
        game.attacker_cards.hand[0].kind = CardKind::Occupy;
        game.attacker_cards.hand[1].kind = CardKind::Attack;
        let actions = [
            GameAction::Occupy {
                card_id: occupy_id,
                target_id: occupy_target.clone(),
            },
            GameAction::Attack {
                card_id: attack_id,
                target_id: attack_target.clone(),
            },
        ];
        let original_health = game.cell(&attack_target).unwrap().base_health;
        let preview = game.preview_turn(PlayerRole::Attacker, &actions).unwrap();
        assert!(
            preview
                .cells
                .iter()
                .find(|cell| cell.id == occupy_target)
                .unwrap()
                .occupied_by_attacker
        );
        assert_eq!(
            preview
                .cells
                .iter()
                .find(|cell| cell.id == attack_target)
                .unwrap()
                .base_health,
            Some(2)
        );
        assert_eq!(
            game.cell(&occupy_target).unwrap().occupied_by_attacker,
            false
        );
        assert_eq!(
            game.cell(&attack_target).unwrap().base_health,
            original_health
        );
        assert_eq!(game.attacker_cards.hand.len(), STARTING_HAND_SIZE);
    }

    #[test]
    fn invalid_preview_sequence_does_not_mutate_live_state() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.attacker_cards.hand[0].kind = CardKind::Occupy;
        let before = game.public_view();
        let result = game.preview_turn(
            PlayerRole::Attacker,
            &[GameAction::Occupy {
                card_id: game.attacker_cards.hand[0].id,
                target_id: "core".to_string(),
            }],
        );
        assert!(result.is_err());
        assert_eq!(game.public_view().cells[0].id, before.cells[0].id);
        assert_eq!(
            game.public_view().legal_targets.occupy,
            before.legal_targets.occupy
        );
        assert_eq!(game.attacker_cards.hand.len(), STARTING_HAND_SIZE);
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
        game.submit_turn(PlayerRole::Defender, &[]).unwrap();
        resolve_round(&mut game);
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

        game.submit_turn(
            PlayerRole::Attacker,
            &[GameAction::Occupy {
                card_id,
                target_id: "r1-0".to_string(),
            }],
        )
        .unwrap();
        assert!(
            game.attacker_cards
                .hand
                .iter()
                .any(|card| card.id == card_id)
        );
        game.submit_turn(PlayerRole::Defender, &[]).unwrap();
        game.advance_resolution().unwrap();
        assert!(!game.cell("r1-0").unwrap().occupied_by_attacker);
        assert!(
            !game
                .attacker_cards
                .hand
                .iter()
                .any(|card| card.id == card_id)
        );
    }

    #[test]
    fn company_attack_must_target_an_occupied_cell_and_damages_shared_health() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        game.defender_cards.hand[0].kind = CardKind::Attack;
        game.defender_cards.hand[0].damage = Some(1);
        let card_id = game.defender_cards.hand[0].id;

        game.submit_turn(
            PlayerRole::Defender,
            &[GameAction::Attack {
                card_id,
                target_id: "core".to_string(),
            }],
        )
        .unwrap();
        resolve_round(&mut game);
        assert_eq!(game.attacker_health, STARTING_HEALTH);

        let next_card = game.defender_cards.hand[0].id;
        game.defender_cards.hand[0].kind = CardKind::Attack;
        game.defender_cards.hand[0].damage = Some(1);
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        game.submit_turn(
            PlayerRole::Defender,
            &[GameAction::Attack {
                card_id: next_card,
                target_id: "r3m-0".to_string(),
            }],
        )
        .unwrap();
        resolve_round(&mut game);
        assert_eq!(game.attacker_health, STARTING_HEALTH - 1);
    }

    #[test]
    fn company_can_place_a_base_on_a_legal_empty_cell() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        game.defender_cards.hand[0].kind = CardKind::Placement;
        game.defender_cards.hand[0].name = super::super::cards::CardName::Standard;
        let card_id = game.defender_cards.hand[0].id;

        game.submit_turn(
            PlayerRole::Defender,
            &[GameAction::Base {
                card_id,
                target_id: "r1-0".to_string(),
            }],
        )
        .unwrap();
        resolve_round(&mut game);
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
        game.submit_turn(PlayerRole::Defender, &[]).unwrap();
        resolve_round(&mut game);
        assert_eq!(game.winner, Some(PlayerRole::Attacker));
        assert_eq!(game.core_health, 0);
    }

    #[test]
    fn turns_alternate_and_refill_each_hand_to_six() {
        let mut game = Game::new();
        game.choose_start(PlayerRole::Attacker, "r3m-0").unwrap();
        game.submit_turn(PlayerRole::Attacker, &[]).unwrap();
        assert_eq!(game.phase, GamePhase::Planning);
        assert_eq!(game.defender_cards.hand.len(), STARTING_HAND_SIZE);
        game.submit_turn(PlayerRole::Defender, &[]).unwrap();
        assert_eq!(game.phase, GamePhase::Resolving);
        resolve_round(&mut game);
        assert_eq!(game.active_role, PlayerRole::Attacker);
        assert_eq!(game.round, 2);
        assert_eq!(game.attacker_cards.hand.len(), STARTING_HAND_SIZE);
    }
}
