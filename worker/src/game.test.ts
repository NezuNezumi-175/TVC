import { describe, expect, it } from "vitest";
import { applyGameMessage, gameView, newGame, parseGame } from "./game";
import type { Game, Side } from "./game";

const at = (q: number, r: number) => ({ q, r });
const send = (g: Game, side: Side, message: Record<string, unknown>) =>
  applyGameMessage(g, side, message);
const tileAt = (g: Game, q: number, r: number) =>
  g.board.tiles.find((t) => t.coord.q === q && t.coord.r === r)!;
const pieceAt = (g: Game, q: number, r: number) => {
  const worldPiece = tileAt(g, q, r).piece;
  const attackerPiece = g.player_boards.attacker.tiles.find(
    (t) => t.coord.q === q && t.coord.r === r,
  )!.piece;
  const defenderPiece = g.player_boards.defender.tiles.find(
    (t) => t.coord.q === q && t.coord.r === r,
  )!.piece;
  if (attackerPiece !== worldPiece) return attackerPiece;
  if (defenderPiece !== worldPiece) return defenderPiece;
  return worldPiece;
};
const confirmBoth = (g: Game) => {
  send(g, "Attacker", { type: "confirm" });
  send(g, "Defender", { type: "confirm" });
};

const backups = [
  [1, 0],
  [-1, 0],
  [0, 1],
] as const;

/** 攻撃側の最初の駒(5,0)とバックアップ駒3個を置いて、初期探知の場面にする */
function inInitialScan(): Game {
  const g = newGame();
  send(g, "Attacker", { type: "start_attacker", coord: at(5, 0) });
  for (const [q, r] of backups)
    send(g, "Defender", { type: "place_backup", coord: at(q, r) });
  return g;
}

/** 行動決定（Planning）の場面にする */
function inPlanning(): Game {
  const g = inInitialScan();
  confirmBoth(g);
  return g;
}

describe("セットアップ", () => {
  it("場面が順番どおりに進む", () => {
    const g = newGame();
    expect(g.phase).toBe("AttackerStart");
    expect(() =>
      send(g, "Attacker", { type: "start_attacker", coord: at(2, 0) }),
    ).toThrow("外周");
    send(g, "Attacker", { type: "start_attacker", coord: at(5, 0) });
    expect(g.phase).toBe("BackupPlacement");
    expect(() =>
      send(g, "Defender", { type: "place_backup", coord: at(5, -1) }),
    ).toThrow("外周");
    for (const [q, r] of backups)
      send(g, "Defender", { type: "place_backup", coord: at(q, r) });
    expect(g.phase).toBe("InitialScan");
    confirmBoth(g);
    expect(g.phase).toBe("Planning");
  });

  it("相手陣営の操作は拒否される", () => {
    expect(() =>
      send(newGame(), "Defender", { type: "start_attacker", coord: at(5, 0) }),
    ).toThrow("攻撃側だけ");
  });
});

describe("見える情報", () => {
  it("自分の駒だけが見え、内部情報は送られない", () => {
    const g = inPlanning();
    const pieces = (side: Side) =>
      gameView(g, side)
        .board.tiles.filter((t) => t.piece)
        .map((t) => t.piece);
    expect(pieces("Attacker")).toEqual(["Distributed"]);
    expect(pieces("Defender")).toEqual(["Backup", "Backup", "Backup"]);
    expect(JSON.stringify(gameView(g, "Attacker"))).not.toContain(
      "scan_immune",
    );
  });
});

describe("探知", () => {
  it("結果は周辺の駒の総数だけで、本人にだけ記録される", () => {
    const g = inInitialScan();
    const view = send(g, "Defender", { type: "scan", coord: at(0, 0) });
    expect(view.my_scan_records[0].result.count).toBe(3);
    expect(view.my_scans_remaining).toBe(2);
    expect(gameView(g, "Attacker").my_scan_records).toHaveLength(0);
  });

  it("探知は3回まで", () => {
    const g = inInitialScan();
    for (let i = 0; i < 3; i++)
      send(g, "Defender", { type: "scan", coord: at(0, 0) });
    expect(() =>
      send(g, "Defender", { type: "scan", coord: at(0, 0) }),
    ).toThrow("使い切り");
  });

  it("匿名駒は防衛側の最初の探知を1回だけ避ける", () => {
    const g = inInitialScan();
    const tile = tileAt(g, 1, -1);
    tile.piece = "Anonymous";
    tile.scan_immune = true;
    const first = send(g, "Defender", { type: "scan", coord: at(0, 0) });
    const second = send(g, "Defender", { type: "scan", coord: at(0, 0) });
    expect(first.my_scan_records[0].result.count).toBe(3);
    expect(second.my_scan_records[1].result.count).toBe(4);
  });
});

describe("駒の配置", () => {
  it("自分の陣営の駒の隣にしか置けない（相手の駒の隣は数えない）", () => {
    const g = inPlanning();
    expect(() =>
      send(g, "Attacker", {
        type: "place",
        kind: "Anonymous",
        coord: at(2, 0),
      }),
    ).toThrow("隣");
    expect(() =>
      send(g, "Defender", { type: "place", kind: "Vpn", coord: at(4, 0) }),
    ).toThrow("隣");
    send(g, "Attacker", { type: "place", kind: "Anonymous", coord: at(4, 0) });
    expect(pieceAt(g, 4, 0)).toBe("Anonymous");
  });

  it("配置は各自のPboardに仮反映され、同じマスの配置は両方無効になる", () => {
    const g = inPlanning();
    for (const board of [
      g.board,
      g.player_boards.attacker,
      g.player_boards.defender,
    ]) {
      const anchor = board.tiles.find(
        (tile) => tile.coord.q === 2 && tile.coord.r === 0,
      )!;
      anchor.piece = "Vpn";
    }

    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(3, 0) });
    expect(g.board.tiles.find((tile) => tile.coord.q === 3 && tile.coord.r === 0)?.piece).toBeNull();
    expect(gameView(g, "Attacker").board.tiles.find(
      (tile) => tile.coord.q === 3 && tile.coord.r === 0,
    )?.piece).toBe("Trojan");
    expect(gameView(g, "Defender").board.tiles.find(
      (tile) => tile.coord.q === 3 && tile.coord.r === 0,
    )?.piece).toBeNull();

    send(g, "Defender", { type: "place", kind: "FW", coord: at(3, 0) });
    confirmBoth(g);

    expect(tileAt(g, 3, 0).piece).toBeNull();
    expect(tileAt(g, 3, 0).immobile_turns).toBe(1);
    expect(gameView(g, "Attacker").board.tiles.find(
      (tile) => tile.coord.q === 3 && tile.coord.r === 0,
    )?.piece).toBeNull();
    expect(() =>
      send(g, "Defender", { type: "place", kind: "FW", coord: at(3, 0) }),
    ).toThrow("不動");
  });

  it("バックアップ駒のマスは配置衝突でも消えず、不動化されない", () => {
    const g = inPlanning();
    for (const board of [
      g.board,
      g.player_boards.attacker,
      g.player_boards.defender,
    ]) {
      board.tiles.find((tile) => tile.coord.q === 2 && tile.coord.r === 0)!.piece =
        "Distributed";
    }

    expect(() =>
      send(g, "Attacker", { type: "place", kind: "Attack", coord: at(1, 0) }),
    ).toThrow("そこには置けません");
    expect(() =>
      send(g, "Defender", { type: "place", kind: "FW", coord: at(1, 0) }),
    ).toThrow("そこには置けません");

    // 統合時にも、既存のバックアップを衝突対象として扱わない。
    g.player_boards.attacker.tiles.find(
      (tile) => tile.coord.q === 1 && tile.coord.r === 0,
    )!.piece = "Attack";
    g.player_boards.defender.tiles.find(
      (tile) => tile.coord.q === 1 && tile.coord.r === 0,
    )!.piece = "FW";
    confirmBoth(g);

    expect(tileAt(g, 1, 0).piece).toBe("Backup");
    expect(tileAt(g, 1, 0).immobile_turns).toBe(0);
  });

  it("確定前の仮置きは取り消せて、配置枠と駒の上限が戻る", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "DDoS", coord: at(4, 0) });
    expect(gameView(g, "Attacker").board.tiles.find(
      (tile) => tile.coord.q === 4 && tile.coord.r === 0,
    )?.can_cancel).toBe(true);
    expect(gameView(g, "Attacker").my_attack_count).toBe(2);
    expect(gameView(g, "Attacker").my_placements_left).toBe(2);

    send(g, "Attacker", { type: "cancel_place", coord: at(4, 0) });
    expect(gameView(g, "Attacker").my_attack_count).toBe(0);
    expect(gameView(g, "Attacker").my_placements_left).toBe(3);
    expect(gameView(g, "Attacker").my_kinds_placed_total.DDoS).toBeUndefined();
    expect(pieceAt(g, 4, 0)).toBeNull();

    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    expect(pieceAt(g, 4, 0)).toBe("Attack");
  });

  it("確定後は仮置きを取り消せない", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    send(g, "Attacker", { type: "confirm" });

    expect(() =>
      send(g, "Attacker", { type: "cancel_place", coord: at(4, 0) }),
    ).toThrow("すでに確定");
    expect(gameView(g, "Attacker").board.tiles.find(
      (tile) => tile.coord.q === 4 && tile.coord.r === 0,
    )?.can_cancel).toBe(false);

    send(g, "Defender", { type: "confirm" });
    expect(tileAt(g, 4, 0).piece).toBe("Attack");
  });

  it("1ターンに3個まで。次のターンで数が戻る", () => {
    const g = inPlanning();
    for (const [q, r] of [
      [4, 0],
      [4, 1],
      [5, -1],
    ] as const) {
      send(g, "Attacker", {
        type: "place",
        kind: "Distributed",
        coord: at(q, r),
      });
    }
    expect(() =>
      send(g, "Attacker", {
        type: "place",
        kind: "Distributed",
        coord: at(3, 0),
      }),
    ).toThrow("3個");
    confirmBoth(g);
    send(g, "Attacker", {
      type: "place",
      kind: "Distributed",
      coord: at(3, 0),
    });
    expect(pieceAt(g, 3, 0)).toBe("Distributed");
  });

  it("匿名駒は攻撃側だけが、分散駒に1回だけ変えられる", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Anonymous", coord: at(4, 0) });
    expect(() =>
      send(g, "Defender", { type: "transform", coord: at(4, 0) }),
    ).toThrow("攻撃側");
    send(g, "Attacker", { type: "transform", coord: at(4, 0) });
    expect(pieceAt(g, 4, 0)).toBe("Distributed");
    expect(() =>
      send(g, "Attacker", { type: "transform", coord: at(4, 0) }),
    ).toThrow("匿名駒ではありません");
  });
  it("攻撃駒・セキュア駒・アンチウイルス駒は、それぞれ1ターンに1個まで", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    expect(() =>
      send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 1) }),
    ).toThrow("1ターンに置ける数");
    send(g, "Attacker", {
      type: "place",
      kind: "Distributed",
      coord: at(4, 1),
    }); // ほかの駒は置ける

    send(g, "Defender", { type: "place", kind: "AntiVirus", coord: at(-2, 0) });
    expect(() =>
      send(g, "Defender", {
        type: "place",
        kind: "AntiVirus",
        coord: at(0, 2),
      }),
    ).toThrow("1ターンに置ける数");
    send(g, "Defender", { type: "place", kind: "Secure", coord: at(0, 2) }); // 種類が違えば置ける

    confirmBoth(g);
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(5, -1) }); // 次のターンは置ける
    expect(gameView(g, "Attacker").my_attack_count).toBe(2);
  });

  it("今ターン置いた種類の数は、自分の駒だけが画面に送られる", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    expect(gameView(g, "Attacker").my_kinds_placed_this_turn).toEqual({
      Attack: 1,
    });
    expect(gameView(g, "Defender").my_kinds_placed_this_turn).toEqual({});
  });
});

describe("トロイの木馬", () => {
  it("隣接マスにも、最大2マス先にも置ける", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(4, 0) });
    expect(pieceAt(g, 4, 0)).toBe("Trojan");
  });

  it("2マス先なら、一直線でなくてもよい", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(4, -1) });
    expect(pieceAt(g, 4, -1)).toBe("Trojan");
  });

  it("使ったら次のターンは使えず、その次のターンから使える", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(3, 0) });
    expect(gameView(g, "Attacker").my_next_available_turn).toEqual({
      Trojan: 3,
    });
    expect(() =>
      send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(4, -1) }),
    ).toThrow("3ターン目");
    confirmBoth(g); // 2ターン目
    expect(() =>
      send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(4, -1) }),
    ).toThrow("3ターン目");
    confirmBoth(g); // 3ターン目
    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(4, -1) });
    expect(pieceAt(g, 4, -1)).toBe("Trojan");
  });

  it("防衛側は置けず、画面に送られる周期の情報は自分の陣営だけ", () => {
    const g = inPlanning();
    expect(() =>
      send(g, "Defender", { type: "place", kind: "Trojan", coord: at(3, 0) }),
    ).toThrow("相手陣営");
    expect(gameView(g, "Attacker").my_next_available_turn).toEqual({
      Trojan: 1,
    });
    expect(gameView(g, "Defender").my_next_available_turn).toEqual({});
  });

  it("トロイの木馬も、ほかの駒を置くときの起点になる", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(3, 0) });
    send(g, "Attacker", {
      type: "place",
      kind: "Distributed",
      coord: at(2, 0),
    });
    expect(pieceAt(g, 2, 0)).toBe("Distributed");
  });

  it("Trojanの周囲にAttackが4個あれば攻撃回数が4増える", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Trojan", coord: at(3, 0) });
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    confirmBoth(g);
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, -1) });
    confirmBoth(g);
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(3, -1) });
    confirmBoth(g);
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(2, 0) });

    expect(gameView(g, "Attacker").my_attack_count).toBe(8);
  });
});

describe("攻撃", () => {
  it("壊れた駒のタイルは、次のターンの間だけ不動になる", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(2, 0) });
    send(g, "Attacker", { type: "toggle_flag", coord: at(2, 0) });
    confirmBoth(g);
    expect(pieceAt(g, 2, 0)).toBeNull();
    expect(g.turn).toBe(2);
    expect(() =>
      send(g, "Defender", { type: "place", kind: "Vpn", coord: at(2, 0) }),
    ).toThrow("不動");
    confirmBoth(g);
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(2, 0) });
    expect(pieceAt(g, 2, 0)).toBe("Vpn");
  });

  it("相互攻撃では両方の駒が壊れる", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(2, 0) });
    send(g, "Defender", { type: "place", kind: "AntiVirus", coord: at(-2, 0) });
    send(g, "Attacker", { type: "toggle_flag", coord: at(2, 0) });
    send(g, "Defender", { type: "toggle_flag", coord: at(4, 0) });
    confirmBoth(g);
    expect(pieceAt(g, 2, 0)).toBeNull();
    expect(pieceAt(g, 4, 0)).toBeNull();
    expect(pieceAt(g, 5, 0)).toBe("Distributed");
  });

  it("攻撃回数は攻撃駒の個数で、他の駒は数えない", () => {
    const g = inPlanning();
    expect(gameView(g, "Attacker").my_attack_count).toBe(0);
    send(g, "Attacker", { type: "place", kind: "Anonymous", coord: at(4, 0) });
    expect(gameView(g, "Attacker").my_attack_count).toBe(0);
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 1) });
    expect(gameView(g, "Attacker").my_attack_count).toBe(1);
  });
});

describe("勝敗", () => {
  const placeAttackPiece = (g: Game, q: number, r: number) =>
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(q, r) });

  it("バックアップ駒が残っている間は、核サーバーに当たらない", () => {
    const g = inPlanning();
    placeAttackPiece(g, 4, 0);
    send(g, "Attacker", { type: "toggle_flag", coord: at(0, 0) });
    confirmBoth(g);
    expect(g.core_hits).toBe(0);
  });

  it("バックアップ駒がなくなったあと、核サーバーに当て続けると攻撃側の勝ち", () => {
    const g = inPlanning();
    for (const [q, r] of backups) {
      tileAt(g, q, r).piece = null;
      for (const side of ["attacker", "defender"] as const) {
        g.player_boards[side].tiles.find(
          (tile) => tile.coord.q === q && tile.coord.r === r,
        )!.piece = null;
      }
    }
    placeAttackPiece(g, 4, 0);
    send(g, "Attacker", { type: "toggle_flag", coord: at(0, 0) });
    confirmBoth(g);
    expect(g.core_hits).toBe(1); // 攻撃駒1個で、攻撃1回
    expect(g.winner).toBeNull();

    placeAttackPiece(g, 4, 1);
    confirmBoth(g);
    expect(g.core_hits).toBe(3); // 攻撃駒2個で、攻撃2回
    expect(g.winner).toBe("Attacker");
    expect(g.phase).toBe("Finished");
    expect(() => send(g, "Attacker", { type: "confirm" })).toThrow();
  });

  it("15ターン経過で防衛側の勝ち", () => {
    const g = inPlanning();
    for (let i = 0; i < 14; i++) confirmBoth(g);
    expect(g.winner).toBeNull();
    confirmBoth(g);
    expect(g.winner).toBe("Defender");
    expect(g.phase).toBe("Finished");
  });
});

describe("保存データの検査", () => {
  it("正しいゲームは通り、壊れたデータは拒否される", () => {
    expect(() => parseGame(newGame())).not.toThrow();
    expect(() => parseGame({})).toThrow();
    const bad = newGame();
    bad.board.tiles[0].piece = "Unknown" as never;
    expect(() => parseGame(bad)).toThrow("不正");
  });
  it("バージョンのない古いデータは拒否される", () => {
    const old: Record<string, unknown> = { ...newGame() };
    delete old.version;
    expect(() => parseGame(old)).toThrow("不正");
  });
});

describe("FWとDDoSスクラビング", () => {
  it("FWの周囲のバリアが攻撃を1回防ぐ", () => {
    const g = inPlanning();
    send(g, "Defender", { type: "place", kind: "FW", coord: at(2, 0) });
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(3, 0) });
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    send(g, "Attacker", { type: "toggle_flag", coord: at(3, 0) });

    expect(
      gameView(g, "Defender").board.tiles.find(
        (tile) => tile.coord.q === 3 && tile.coord.r === 0,
      )?.barrier,
    ).toBe(0);
    confirmBoth(g);
    expect(pieceAt(g, 3, 0)).toBe("Vpn");
    expect(tileAt(g, 3, 0).barrier).toBe(0);
  });

  it("スクラビング配置後の確定で周囲のランサムウェアを破壊し、マスを不動にしない", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(2, 0) });
    confirmBoth(g);
    send(g, "Defender", {
      type: "place",
      kind: "DDoSScrubbing",
      coord: at(3, 0),
    });

    expect(pieceAt(g, 4, 0)).toBe("Attack");
    confirmBoth(g);
    expect(pieceAt(g, 4, 0)).toBeNull();
    expect(tileAt(g, 4, 0).immobile_turns).toBe(0);
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });
  });

  it("スクラビングはワームやスパイウェアを破壊しない", () => {
    const g = inPlanning();
    send(g, "Attacker", { type: "place", kind: "Anonymous", coord: at(4, 0) });
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(2, 0) });
    confirmBoth(g);
    send(g, "Defender", {
      type: "place",
      kind: "DDoSScrubbing",
      coord: at(3, 0),
    });
    confirmBoth(g);

    expect(pieceAt(g, 4, 0)).toBe("Anonymous");
  });

  it("スクラビングの隣にFWが2個あれば3駒の周囲に2回分のバリアを付与する", () => {
    const g = inPlanning();
    send(g, "Defender", {
      type: "place",
      kind: "DDoSScrubbing",
      coord: at(1, 1),
    });
    send(g, "Defender", { type: "place", kind: "FW", coord: at(2, 1) });
    send(g, "Defender", { type: "place", kind: "FW", coord: at(0, 2) });

    expect(tileAt(g, 1, 0).barrier).toBe(0);
    confirmBoth(g);
    expect(tileAt(g, 1, 0).barrier).toBe(2);
    expect(tileAt(g, 3, 1).barrier).toBe(0);
    expect(
      gameView(g, "Attacker").board.tiles.find(
        (tile) => tile.coord.q === 1 && tile.coord.r === 0,
      )?.barrier,
    ).toBe(0);
  });

  it("FWを先に置いた場合も確定後にシナジーのバリアを付与する", () => {
    const g = inPlanning();
    send(g, "Defender", { type: "place", kind: "FW", coord: at(2, 0) });
    send(g, "Defender", { type: "place", kind: "FW", coord: at(0, 2) });
    send(g, "Defender", {
      type: "place",
      kind: "DDoSScrubbing",
      coord: at(1, 1),
    });

    expect(tileAt(g, 1, 0).barrier).toBe(0);
    expect(tileAt(g, 0, 1).barrier).toBe(0);
    confirmBoth(g);
    expect(tileAt(g, 1, 0).barrier).toBe(2);
    expect(tileAt(g, 0, 1).barrier).toBe(2);
  });

  it("FWは確定後に周囲の会社側の駒だけにバリアを付与する", () => {
    const g = inPlanning();
    send(g, "Defender", { type: "place", kind: "FW", coord: at(2, 0) });
    send(g, "Defender", { type: "place", kind: "Vpn", coord: at(3, 0) });
    send(g, "Attacker", { type: "place", kind: "Attack", coord: at(4, 0) });

    expect(tileAt(g, 3, 0).barrier).toBe(0);
    confirmBoth(g);
    expect(tileAt(g, 3, 0).barrier).toBe(1);
    expect(tileAt(g, 2, 1).barrier).toBe(0);
    expect(tileAt(g, 4, 0).barrier).toBe(0);
  });

  it("複数のFWの範囲が重なるとバリアが加算される", () => {
    const g = inPlanning();
    send(g, "Defender", { type: "place", kind: "FW", coord: at(2, 0) });
    confirmBoth(g);
    expect(tileAt(g, 1, 0).barrier).toBe(1);

    send(g, "Defender", { type: "place", kind: "FW", coord: at(1, 1) });
    confirmBoth(g);
    expect(tileAt(g, 1, 0).barrier).toBe(2);
  });

  it("FWはゲーム全体で5個まで", () => {
    const g = inPlanning();
    send(g, "Defender", { type: "place", kind: "FW", coord: at(2, 0) });
    send(g, "Defender", { type: "place", kind: "FW", coord: at(3, 0) });
    send(g, "Defender", { type: "place", kind: "FW", coord: at(4, 0) });
    confirmBoth(g);
    send(g, "Defender", { type: "place", kind: "FW", coord: at(4, -1) });
    send(g, "Defender", { type: "place", kind: "FW", coord: at(3, -1) });

    expect(() =>
      send(g, "Defender", { type: "place", kind: "FW", coord: at(2, -1) }),
    ).toThrow("上限");
  });
});
