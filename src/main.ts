import { Game } from "./game";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

// シェーダープレースホルダー（grass等が参照する windTime は grass側で管理）
const game = new Game(root);
game.start();

// デバッグ用にグローバルへ
(window as unknown as { game: Game }).game = game;
