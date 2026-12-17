use uuid::Uuid;

/// 0〜n-1 のどれかを返す乱数。攻撃対象の抽選に使う
pub fn random_picker() -> impl FnMut(usize) -> usize {
    |n| {
        if n == 0 {
            return 0;
        }
        let bytes = Uuid::new_v4().into_bytes();
        let value = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
        value as usize % n
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_stay_within_range() {
        let mut pick = random_picker();
        for _ in 0..1000 {
            assert!(pick(7) < 7);
        }
        assert_eq!(pick(1), 0);
        assert_eq!(pick(0), 0);
    }
}