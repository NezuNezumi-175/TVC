use serde::{Deserialize, Serialize};

use super::{
    cards::{CardAttributes, CardKind, CardName},
    rules::PlayerRole,
};

#[derive(Clone, Deserialize, Serialize)]
pub struct PlacedCard {
    pub owner: PlayerRole,
    pub kind: CardKind,
    pub name: CardName,
    pub attributes: CardAttributes,
    pub effect_text: String,
    pub health: Option<u8>,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct GameCell {
    pub id: String,
    pub ring: u8,
    pub sector: u8,
    pub midpoint: bool,
    pub neighbors: Vec<String>,
    pub base_health: Option<u8>,
    pub occupied_by_attacker: bool,
    pub placed_card: Option<PlacedCard>,
}

pub(super) fn build_cells() -> Vec<GameCell> {
    let mut cells = vec![GameCell {
        id: "core".to_string(),
        ring: 0,
        sector: 0,
        midpoint: false,
        neighbors: Vec::new(),
        base_health: None,
        occupied_by_attacker: false,
        placed_card: None,
    }];

    for ring in 1..=3 {
        for sector in 0..6 {
            cells.push(GameCell {
                id: format!("r{ring}-{sector}"),
                ring,
                sector,
                midpoint: false,
                neighbors: Vec::new(),
                base_health: None,
                occupied_by_attacker: false,
                placed_card: None,
            });
        }
    }

    for sector in 0..6 {
        cells.push(GameCell {
            id: format!("r3m-{sector}"),
            ring: 3,
            sector,
            midpoint: true,
            neighbors: Vec::new(),
            base_health: None,
            occupied_by_attacker: false,
            placed_card: None,
        });
    }

    for sector in 0..6 {
        link(&mut cells, "core", &format!("r1-{sector}"));
        for ring in 1..=3 {
            let current = format!("r{ring}-{sector}");
            let next_sector = (sector + 1) % 6;
            link(&mut cells, &current, &format!("r{ring}-{next_sector}"));
            if ring < 3 {
                link(&mut cells, &current, &format!("r{}-{sector}", ring + 1));
            }
        }
        link(
            &mut cells,
            &format!("r3-{sector}"),
            &format!("r3m-{sector}"),
        );
        link(
            &mut cells,
            &format!("r3m-{sector}"),
            &format!("r3-{}", (sector + 1) % 6),
        );
    }
    cells
}

fn link(cells: &mut [GameCell], first: &str, second: &str) {
    let first_index = cells.iter().position(|cell| cell.id == first).unwrap();
    let second_index = cells.iter().position(|cell| cell.id == second).unwrap();
    cells[first_index].neighbors.push(second.to_string());
    cells[second_index].neighbors.push(first.to_string());
}
