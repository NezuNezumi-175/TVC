use serde::{Deserialize, Serialize};

/// Four attack attributes; each value is that attribute's resistance multiplier.
#[derive(Clone, Copy, Deserialize, Serialize)]
pub struct CardAttributes {
    pub secrecy: u8,
    pub distribution: u8,
    pub stealth: u8,
    pub force: u8,
}

impl Default for CardAttributes {
    fn default() -> Self {
        Self {
            secrecy: 0,
            distribution: 0,
            stealth: 0,
            force: 0,
        }
    }
}
