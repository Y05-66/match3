export type GemType = number;

type SpecialKind = 'row' | 'col' | 'bomb' | 'rainbow';

type ItemKind = 'row' | 'bomb' | 'rainbow' | 'time';

export type ShopItemKind = 'hammer' | 'move' | 'row' | 'bomb' | 'rainbow' | 'time';

interface LevelConfig {
  target: number;
  moves: number;
  time: number;
  ice?: number;
  iceDepth?: number; // 冰块层数，越厚需要越多次相邻消除
  box?: number;
}

interface Gem {
  type: GemType;
  special: SpecialKind | null;
  ice: number; // 冰块层数，0 表示无冰
  box: boolean; // 木箱障碍：不可交换/匹配，需爆炸类效果清除
}

interface Cell {
  row: number;
  col: number;
}

interface Run {
  cells: Cell[];
  horizontal: boolean;
}

interface FallMove {
  gem: Gem;
  col: number;
  fromRow: number;
  toRow: number;
}

interface SwapAnim {
  a: Cell;
  b: Cell;
  t: number;
}

interface RemoveAnim {
  cells: Cell[];
  t: number;
}

interface FallAnim {
  moves: FallMove[];
  t: number;
}

interface ActiveTween {
  start: number;
  duration: number;
  onProgress: (t: number) => void;
  resolve: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
}

export interface HudState {
  score: number;
  best: number;
  moves: number;
  target: number;
  level: number;
  totalLevels: number;
  time: number;
  hammerCount: number;
  moveItemCount: number;
  hammerActive: boolean;
  // 关卡障碍目标
  iceGoal: number;
  iceCleared: number;
  boxGoal: number;
  boxCleared: number;
  // 道具数量
  rowItemCount: number;
  bombItemCount: number;
  rainbowItemCount: number;
  timeItemCount: number;
  // 状态
  paused: boolean;
  activeItem: ItemKind | null;
  coins: number;
}

export interface GameOverResult {
  won: boolean;
  lastLevel: boolean;
  stars: number;
  reason?: 'moves' | 'time';
}

export interface GameCallbacks {
  onHud(state: HudState): void;
  onGameOver(result: GameOverResult): void;
  onToast(message: string): void;
}

type Board = (Gem | null)[][];

const ROWS = 8;
const COLS = 8;
const TYPES = 6;
const CELL_SIZE = 60;
const PADDING = 10;
const CANVAS_PX = ROWS * CELL_SIZE + PADDING * 2;

const SWAP_MS = 180;
const REMOVE_MS = 220;
const FALL_BASE_MS = 180;
const FALL_PER_ROW_MS = 50;

const GEM_COLORS = ['#f43f5e', '#fb923c', '#facc15', '#22c55e', '#3b82f6', '#a855f7'];
const PLANTS = ['🍒', '🥜', '🌻', '🫛', '🥔', '🌶️'];
const EMOJI_FONT =
  '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", system-ui, sans-serif';

// 关卡配置：目标分数逐关提高，步数与时间逐关收紧，难度递增
const LEVELS: LevelConfig[] = [
  { target: 1000, moves: 30, time: 120 },
  { target: 1600, moves: 28, time: 115 },
  { target: 2400, moves: 27, time: 110, ice: 6, iceDepth: 1 },
  { target: 3400, moves: 26, time: 105, ice: 10, iceDepth: 1 },
  { target: 4500, moves: 25, time: 100, ice: 12, iceDepth: 2, box: 3 },
  { target: 5800, moves: 24, time: 95, ice: 16, iceDepth: 2, box: 4 },
  { target: 7200, moves: 23, time: 90, ice: 18, iceDepth: 2, box: 6 },
  { target: 8800, moves: 22, time: 85, ice: 20, iceDepth: 3, box: 8 },
  { target: 10500, moves: 21, time: 80, ice: 24, iceDepth: 3, box: 10 },
  { target: 12500, moves: 20, time: 75, ice: 28, iceDepth: 4, box: 12 },
];

const STORAGE_KEY = 'match3.best';
const SAVE_KEY = 'match3.save';

const AUTO_PLAY_DELAY = 30000;

const BGM_NOTES = [261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 293.66, 261.63];

const key = (row: number, col: number): string => `${row},${col}`;
const randomType = (): GemType => Math.floor(Math.random() * TYPES);
const makeGem = (type: GemType, special: SpecialKind | null = null, ice = 0, box = false): Gem => ({
  type,
  special,
  ice,
  box,
});

interface SaveData {
  level: number;
  stars: number[];
  volume: number;
  sfxOn: boolean;
  bgmOn: boolean;
  coins: number;
  items: {
    hammer: number;
    move: number;
    row: number;
    bomb: number;
    rainbow: number;
    time: number;
  };
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeInOutQuad = (t: number): number =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

const easeOutBounce = (t: number): number => {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
  return n1 * (t -= 2.625 / d1) * t + 0.984375;
};

export class GameScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly callbacks: GameCallbacks;

  private board: Board;
  private score = 0;
  private best: number;
  private level = 0;
  private movesLeft: number;
  private timeLeft: number;
  private ended = false;
  private lastActionAt = performance.now();

  private iceCleared = 0;
  private boxCleared = 0;

  private busy = false;
  private paused = false;
  private selected: Cell | null = null;
  private hintCells: Cell[] = [];
  private hintUntil = 0;
  private drag: { cell: Cell; dx: number; dy: number } | null = null;

  private swapAnim: SwapAnim | null = null;
  private removeAnim: RemoveAnim | null = null;
  private fallAnim: FallAnim | null = null;

  private tweens: ActiveTween[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private lastFrameTime = 0;
  private shake = 0;

  private audio: AudioContext | null = null;

  private hammerActive = false;
  private hammerCount = 1;
  private moveItemCount = 1;
  private rowItemCount = 1;
  private bombItemCount = 1;
  private rainbowItemCount = 1;
  private timeItemCount = 1;
  private activeItem: ItemKind | null = null;
  private coins = 100;

  private bgmOn = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  private sfxOn = true;
  private volume = 0.5;
  private levelStars: number[] = [];

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法获取 Canvas 2D 上下文');
    this.ctx = ctx;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = CANVAS_PX * dpr;
    canvas.height = CANVAS_PX * dpr;
    ctx.scale(dpr, dpr);

    this.best = this.loadBest();
    this.loadSave();
    this.movesLeft = this.levelMoves;
    this.timeLeft = this.levelTime;
    this.board = this.generateBoard();
    this.bindInput();
    this.emitHud();
    this.start();
  }

  private get target(): number {
    return LEVELS[this.level].target;
  }

  private get levelMoves(): number {
    return LEVELS[this.level].moves;
  }

  private get levelTime(): number {
    return LEVELS[this.level].time;
  }

  private get iceGoal(): number {
    return LEVELS[this.level].ice ?? 0;
  }

  private get iceDepth(): number {
    return LEVELS[this.level].iceDepth ?? 1;
  }

  private get boxGoal(): number {
    return LEVELS[this.level].box ?? 0;
  }

  private get isLastLevel(): boolean {
    return this.level >= LEVELS.length - 1;
  }

  // ---------- 对外操作 ----------

  public hint(): void {
    if (this.busy) return;
    this.lastActionAt = performance.now();
    const move = this.findHintMove();
    if (!move) return;
    this.selected = null;
    this.hintCells = [move.a, move.b];
    this.hintUntil = performance.now() + 3000;
  }

  public shuffle(): void {
    if (this.busy) return;
    this.lastActionAt = performance.now();
    this.board = this.shuffleBoard();
    this.selected = null;
    this.clearHint();
    this.callbacks.onToast('已重新洗牌');
  }

  public restart(): void {
    if (this.busy) return;
    this.lastActionAt = performance.now();
    this.level = 0;
    this.resetForLevel();
  }

  public nextLevel(): void {
    if (this.busy) return;
    this.lastActionAt = performance.now();
    if (this.isLastLevel) {
      this.restart();
      return;
    }
    this.level++;
    this.resetForLevel();
  }

  public retryLevel(): void {
    if (this.busy) return;
    this.lastActionAt = performance.now();
    this.resetForLevel();
  }

  public useHammer(): boolean {
    if (this.busy) return this.hammerActive;
    if (this.hammerCount <= 0) {
      this.callbacks.onToast('锤子用完了');
      return false;
    }
    this.hammerActive = !this.hammerActive;
    if (this.hammerActive) {
      this.selected = null;
      this.clearHint();
      this.callbacks.onToast('点击一个棋子来消除它');
    }
    return this.hammerActive;
  }

  public addExtraMoves(): boolean {
    if (this.moveItemCount <= 0) {
      this.callbacks.onToast('步数道具用完了');
      return false;
    }
    this.moveItemCount--;
    this.movesLeft += 5;
    this.saveGame();
    this.sfxSpecial();
    this.callbacks.onToast('+5 步！');
    this.emitHud();
    return true;
  }

  public toggleBgm(): boolean {
    this.bgmOn = !this.bgmOn;
    if (this.bgmOn) this.startBgm();
    else this.stopBgm();
    this.saveGame();
    return this.bgmOn;
  }

  public goToLevel(n: number): void {
    if (this.busy) return;
    if (n < 0 || n >= LEVELS.length) return;
    this.lastActionAt = performance.now();
    this.level = n;
    this.resetForLevel();
  }

  public getTotalLevels(): number {
    return LEVELS.length;
  }

  public getStars(): number[] {
    return [...this.levelStars];
  }

  public getUnlockedLevel(): number {
    let unlocked = 0;
    for (let i = 0; i < LEVELS.length; i++) {
      if ((this.levelStars[i] ?? 0) > 0) unlocked = i + 1;
    }
    return Math.min(unlocked, LEVELS.length - 1);
  }

  public togglePause(): boolean {
    if (this.ended) return false;
    this.paused = !this.paused;
    this.lastActionAt = performance.now();
    this.emitHud();
    return this.paused;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.saveGame();
  }

  public setSfxOn(on: boolean): void {
    this.sfxOn = on;
    this.saveGame();
  }

  public getSettings(): { volume: number; sfxOn: boolean; bgmOn: boolean } {
    return { volume: this.volume, sfxOn: this.sfxOn, bgmOn: this.bgmOn };
  }

  public getCoins(): number {
    return this.coins;
  }

  public getItemPrices(): Record<ShopItemKind, number> {
    return { hammer: 30, move: 40, row: 40, bomb: 50, rainbow: 60, time: 30 };
  }

  public buyItem(kind: ShopItemKind): boolean {
    const price = this.getItemPrices()[kind];
    if (this.coins < price) {
      this.callbacks.onToast('金币不足，通关可赚取金币！');
      return false;
    }
    this.coins -= price;
    switch (kind) {
      case 'hammer': this.hammerCount++; break;
      case 'move': this.moveItemCount++; break;
      case 'row': this.rowItemCount++; break;
      case 'bomb': this.bombItemCount++; break;
      case 'rainbow': this.rainbowItemCount++; break;
      case 'time': this.timeItemCount++; break;
    }
    this.saveGame();
    this.sfxSpecial();
    this.callbacks.onToast('购买成功！');
    this.emitHud();
    return true;
  }

  public useItem(kind: ItemKind): boolean {
    if (this.busy || this.paused || this.ended) return false;
    if (this.getItemCount(kind) <= 0) {
      this.callbacks.onToast('道具用完了');
      return false;
    }
    if (kind === 'time') {
      this.timeItemCount--;
      this.timeLeft += 10;
      this.saveGame();
      this.sfxSpecial();
      this.callbacks.onToast('+10 秒！');
      this.emitHud();
      return true;
    }
    this.activeItem = this.activeItem === kind ? null : kind;
    this.selected = null;
    this.hammerActive = false;
    this.clearHint();
    this.callbacks.onToast(this.activeItem ? '点击一个棋子来放置特殊棋子' : '已取消放置');
    this.emitHud();
    return true;
  }

  private getItemCount(kind: ItemKind): number {
    switch (kind) {
      case 'row': return this.rowItemCount;
      case 'bomb': return this.bombItemCount;
      case 'rainbow': return this.rainbowItemCount;
      case 'time': return this.timeItemCount;
    }
  }

  private decrementItem(kind: ItemKind): void {
    switch (kind) {
      case 'row': this.rowItemCount--; break;
      case 'bomb': this.bombItemCount--; break;
      case 'rainbow': this.rainbowItemCount--; break;
      case 'time': this.timeItemCount--; break;
    }
  }

  private placeItem(cell: Cell): void {
    const gem = this.board[cell.row][cell.col];
    if (!gem || gem.box || gem.ice > 0) return;
    const kind = this.activeItem;
    if (!kind) return;
    const special: SpecialKind =
      kind === 'row' ? 'row' : kind === 'bomb' ? 'bomb' : 'rainbow';
    this.decrementItem(kind);
    this.board[cell.row][cell.col] = { ...gem, special };
    this.activeItem = null;
    this.saveGame();
    this.sfxSpecial();
    this.spawnFloater(this.cellX(cell.col), this.cellY(cell.row), '✨', '#fde047');
    this.callbacks.onToast('已放置，点击它触发消除！');
    this.emitHud();
  }

  private resetForLevel(): void {
    this.score = 0;
    this.iceCleared = 0;
    this.boxCleared = 0;
    this.movesLeft = this.levelMoves;
    this.timeLeft = this.levelTime;
    this.ended = false;
    this.board = this.generateBoard();
    this.selected = null;
    this.hammerActive = false;
    this.activeItem = null;
    this.paused = false;
    this.clearHint();
    this.swapAnim = null;
    this.removeAnim = null;
    this.fallAnim = null;
    this.tweens = [];
    this.particles = [];
    this.floaters = [];
    this.emitHud();
  }

  // ---------- 游戏主循环 ----------

  private start(): void {
    requestAnimationFrame(this.loop);
  }

  private loop = (now: number): void => {
    const dt = this.lastFrameTime ? now - this.lastFrameTime : 16;
    this.lastFrameTime = now;
    this.update(now, dt);
    this.render();
    requestAnimationFrame(this.loop);
  };

  private update(now: number, dt: number): void {
    if (this.hintCells.length > 0 && now >= this.hintUntil) {
      this.clearHint();
    }

    this.shake = Math.max(0, this.shake - dt);

    if (!this.ended && !this.paused) {
      const prevSec = Math.ceil(this.timeLeft);
      this.timeLeft -= dt / 1000;
      if (this.timeLeft <= 0) {
        this.timeUp();
      } else if (Math.ceil(this.timeLeft) !== prevSec) {
        this.emitHud();
      }
    }

    if (!this.ended && !this.busy && !this.paused && now - this.lastActionAt > AUTO_PLAY_DELAY) {
      this.lastActionAt = now;
      this.hint();
    }

    const remaining: ActiveTween[] = [];
    for (const tween of this.tweens) {
      const t = Math.min(1, (now - tween.start) / tween.duration);
      tween.onProgress(t);
      if (t >= 1) {
        tween.resolve();
      } else {
        remaining.push(tween);
      }
    }
    this.tweens = remaining;

    const step = dt / 1000;
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += 900 * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= 40 * step;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  private animate(duration: number, onProgress: (t: number) => void): Promise<void> {
    return new Promise<void>((resolve) => {
      this.tweens.push({ start: performance.now(), duration, onProgress, resolve });
    });
  }

  // ---------- 交互 ----------

  private bindInput(): void {
    let downCell: Cell | null = null;
    let downPos: { x: number; y: number } | null = null;

    const dragOffset = (e: PointerEvent): { dx: number; dy: number } => {
      const rect = this.canvas.getBoundingClientRect();
      const dx = ((e.clientX - downPos!.x) / rect.width) * CANVAS_PX;
      const dy = ((e.clientY - downPos!.y) / rect.height) * CANVAS_PX;
      return { dx, dy };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.lastActionAt = performance.now();
      if (this.busy || this.paused) return;
      const cell = this.pointToCell(e);
      if (!cell || this.board[cell.row][cell.col] === null) return;

      if (this.hammerActive) {
        void this.removeSingleGem(cell);
        return;
      }

      if (this.activeItem) {
        this.placeItem(cell);
        return;
      }

      downCell = cell;
      downPos = { x: e.clientX, y: e.clientY };
      this.clearHint();
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.busy || this.paused || !downCell || !downPos) return;
      const { dx, dy } = dragOffset(e);
      if (Math.hypot(dx, dy) < 6) {
        this.drag = null;
        return;
      }
      this.selected = null;
      this.drag = { cell: downCell, dx, dy };
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this.paused) {
        downCell = null;
        downPos = null;
        this.drag = null;
        return;
      }
      if (this.busy || !downCell || !downPos) {
        downCell = null;
        downPos = null;
        this.drag = null;
        return;
      }

      const start = downCell;
      const pos = downPos;
      downCell = null;
      downPos = null;
      this.drag = null;

      const dx = e.clientX - pos.x;
      const dy = e.clientY - pos.y;
      const threshold = 24;

      if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
        const target: Cell =
          Math.abs(dx) > Math.abs(dy)
            ? { row: start.row, col: start.col + (dx > 0 ? 1 : -1) }
            : { row: start.row + (dy > 0 ? 1 : -1), col: start.col };
        if (this.isInBounds(target)) {
          void this.trySwap(start, target);
          return;
        }
      }

      this.handleClick(start);
    });

    this.canvas.addEventListener('pointercancel', () => {
      downCell = null;
      downPos = null;
      this.drag = null;
    });
  }

  private handleClick(cell: Cell): void {
    const gem = this.board[cell.row][cell.col];
    if (!gem) {
      this.selected = null;
      return;
    }
    if (gem.box || gem.ice > 0) {
      this.selected = null;
      this.callbacks.onToast(
        gem.ice > 0 ? '冰块被冻住了，消除它旁边的棋子来解冻！' : '木箱需要条纹或炸弹才能清除！',
      );
      return;
    }

    // 特殊棋子（四连/五连/炸弹等）：点击直接触发消除，无需交换匹配
    if (gem.special) {
      this.selected = null;
      void this.activateSpecialGem(cell);
      return;
    }

    if (!this.selected) {
      this.selected = cell;
    } else if (this.selected.row === cell.row && this.selected.col === cell.col) {
      this.selected = null;
    } else if (this.areAdjacent(this.selected, cell)) {
      const a = this.selected;
      this.selected = null;
      void this.trySwap(a, cell);
    } else {
      this.selected = cell;
    }
  }

  private pointToCell(e: PointerEvent): Cell | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_PX;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_PX;
    const col = Math.floor((x - PADDING) / CELL_SIZE);
    const row = Math.floor((y - PADDING) / CELL_SIZE);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
    return { row, col };
  }

  private areAdjacent(a: Cell, b: Cell): boolean {
    return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
  }

  private isInBounds(cell: Cell): boolean {
    return cell.row >= 0 && cell.row < ROWS && cell.col >= 0 && cell.col < COLS;
  }

  // ---------- 核心玩法 ----------

  private async trySwap(a: Cell, b: Cell): Promise<void> {
    if (this.busy) return;
    const ga = this.board[a.row][a.col];
    const gb = this.board[b.row][b.col];
    if (!ga || !gb || ga.box || gb.box || ga.ice > 0 || gb.ice > 0) return;

    this.busy = true;
    this.selected = null;
    this.clearHint();

    const specialA = this.board[a.row][a.col]?.special ?? null;
    const specialB = this.board[b.row][b.col]?.special ?? null;
    const isCombo = !!specialA && !!specialB;
    const hasRainbow = specialA === 'rainbow' || specialB === 'rainbow';

    this.sfxSwap();
    await this.playSwap(a, b);

    const createsMatch = this.findRuns(this.board).length > 0;
    if (!isCombo && !hasRainbow && !createsMatch) {
      this.sfxInvalid();
      await this.playSwap(a, b);
      this.busy = false;
      return;
    }

    this.movesLeft--;
    this.emitHud();

    if (hasRainbow && !isCombo) {
      await this.resolveRainbowSwap(a, b, specialA, specialB);
    } else if (isCombo) {
      await this.resolveSpecialCombo(a, b, specialA!, specialB!);
    } else {
      await this.resolveBoard(b);
    }

    this.afterResolve();
  }

  private get stars(): number {
    const ratio = this.score / this.target;
    if (ratio >= 2) return 3;
    if (ratio >= 1.5) return 2;
    return 1;
  }

  private get levelComplete(): boolean {
    return (
      this.score >= this.target &&
      this.iceCleared >= this.iceGoal &&
      this.boxCleared >= this.boxGoal
    );
  }

  private afterResolve(): void {
    if (this.ended) return;

    if (this.levelComplete) {
      this.ended = true;
      this.sfxWin();
      const stars = this.stars;
      this.levelStars[this.level] = Math.max(this.levelStars[this.level] ?? 0, stars);
      this.coins += 50 + stars * 20;
      this.saveGame();
      this.callbacks.onGameOver({ won: true, lastLevel: this.isLastLevel, stars });
      this.busy = false;
      return;
    }

    if (this.movesLeft <= 0) {
      this.ended = true;
      this.sfxLose();
      this.callbacks.onGameOver({ won: false, lastLevel: this.isLastLevel, stars: 0, reason: 'moves' });
      this.busy = false;
      return;
    }

    if (!this.hasMove(this.board)) {
      this.callbacks.onToast('无可消除组合，自动洗牌');
      this.board = this.shuffleBoard();
    }

    this.busy = false;
  }

  private timeUp(): void {
    if (this.ended) return;
    this.timeLeft = 0;
    this.ended = true;
    this.busy = false;
    this.sfxLose();
    this.emitHud();
    this.callbacks.onGameOver({ won: false, lastLevel: this.isLastLevel, stars: 0, reason: 'time' });
  }

  private async resolveSpecialCombo(
    a: Cell,
    b: Cell,
    ka: SpecialKind,
    kb: SpecialKind,
  ): Promise<void> {
    const effectCells = this.comboEffectCells(a, b, ka, kb);
    const removal = new Set(effectCells.map((c) => key(c.row, c.col)));
    const cells = this.finalizeRemoval(removal);
    const isRainbow = ka === 'rainbow' && kb === 'rainbow';
    const hasRainbow = ka === 'rainbow' || kb === 'rainbow';
    const isBombs = ka === 'bomb' && kb === 'bomb';
    const isBombLine =
      (ka === 'bomb' && (kb === 'row' || kb === 'col')) ||
      ((ka === 'row' || ka === 'col') && kb === 'bomb');
    const factor = isRainbow ? 25 : isBombs ? 22 : hasRainbow ? 20 : 15;
    const points = effectCells.length * factor;

    let toast = '超级消除！';
    let shake = 340;
    if (isRainbow) {
      toast = '双魔力鸟，全屏清除！';
      shake = 520;
    } else if (isBombs) {
      toast = '双炸弹，超大爆炸！';
      shake = 460;
    } else if (isBombLine) {
      toast = '炸弹 + 条纹，三排清除！';
      shake = 420;
    } else if (hasRainbow) {
      toast = '魔力鸟 + 特殊，全色清除！';
      shake = 400;
    }

    this.score += points;
    this.emitHud();
    this.sfxSpecial();
    this.callbacks.onToast(toast);
    this.shake = shake;
    this.spawnRemovalEffects(effectCells, points);

    await this.playRemove(cells);

    const result = this.applyGravity(this.board);
    this.board = result.board;
    if (result.moves.length > 0) {
      await this.playFall(result.moves);
    }

    await this.resolveBoard(b);
  }

  private comboEffectCells(a: Cell, b: Cell, ka: SpecialKind, kb: SpecialKind): Cell[] {
    const set = new Set<string>();
    const add = (r: number, c: number): void => {
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) set.add(key(r, c));
    };
    const addRow = (row: number): void => {
      for (let c = 0; c < COLS; c++) add(row, c);
    };
    const addCol = (col: number): void => {
      for (let r = 0; r < ROWS; r++) add(r, col);
    };
    const addSameType = (cell: Cell): void => {
      const gem = this.board[cell.row][cell.col];
      if (!gem) return;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const g = this.board[r][c];
          if (g && !g.box && g.type === gem.type) add(r, c);
        }
      }
    };
    const addBlast = (cell: Cell, radius: number): void => {
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          add(cell.row + dr, cell.col + dc);
        }
      }
    };
    const isLine = (k: SpecialKind): boolean => k === 'row' || k === 'col';

    if (ka === 'rainbow' && kb === 'rainbow') {
      // 魔力鸟 + 魔力鸟：全屏清除
      for (let r = 0; r < ROWS; r++) addRow(r);
    } else if (ka === 'rainbow' || kb === 'rainbow') {
      // 魔力鸟 + 条纹/炸弹：消除所有同色 + 附加效果
      const rainbowCell = ka === 'rainbow' ? b : a; // 交换后魔力鸟所在位置
      const otherCell = ka === 'rainbow' ? a : b; // 交换后另一个特殊棋子所在位置
      const other = ka === 'rainbow' ? kb : ka;
      addSameType(otherCell);
      add(rainbowCell.row, rainbowCell.col); // 魔力鸟本身也消耗
      if (other === 'row') addRow(otherCell.row);
      else if (other === 'col') addCol(otherCell.col);
      else if (other === 'bomb') addBlast(otherCell, 1);
    } else if (ka === 'bomb' && kb === 'bomb') {
      // 炸弹 + 炸弹：5x5 大爆炸
      addBlast(a, 2);
    } else if (ka === 'bomb' || kb === 'bomb') {
      // 炸弹 + 条纹：三行或三列
      const line = isLine(ka) ? ka : kb;
      const lineOrig = isLine(ka) ? a : b;
      if (line === 'row') {
        for (let dr = -1; dr <= 1; dr++) addRow(lineOrig.row + dr);
      } else {
        for (let dc = -1; dc <= 1; dc++) addCol(lineOrig.col + dc);
      }
    } else {
      // 条纹 + 条纹：十字（一行 + 一列）
      addRow(a.row);
      addCol(b.col);
    }

    return [...set].map((k) => this.keyToCell(k));
  }

  private async resolveRainbowSwap(
    a: Cell,
    b: Cell,
    ka: SpecialKind | null,
    _kb: SpecialKind | null,
  ): Promise<void> {
    // 魔力鸟 + 普通棋子：消除所有同色，魔力鸟本身也消耗
    const rainbowIsA = ka === 'rainbow'; // 原 a 是魔力鸟 → 交换后在 b
    const rainbowCell = rainbowIsA ? b : a; // 交换后魔力鸟所在位置
    const otherCell = rainbowIsA ? a : b; // 交换后普通棋子所在位置
    const gem = this.board[otherCell.row][otherCell.col];

    const set = new Set<string>();
    const add = (r: number, c: number): void => {
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) set.add(key(r, c));
    };
    if (gem) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const g = this.board[r][c];
          if (g && !g.box && g.type === gem.type) add(r, c);
        }
      }
    }
    add(rainbowCell.row, rainbowCell.col);

    const cells = this.finalizeRemoval(set);
    const points = cells.length * 20;
    this.score += points;
    this.emitHud();
    this.sfxSpecial();
    this.callbacks.onToast('魔力鸟，消除全部同色！');
    this.shake = 380;
    this.spawnRemovalEffects(cells, points);

    await this.playRemove(cells);

    const result = this.applyGravity(this.board);
    this.board = result.board;
    if (result.moves.length > 0) {
      await this.playFall(result.moves);
    }

    await this.resolveBoard(b);
  }

  private async removeSingleGem(cell: Cell): Promise<void> {
    if (this.board[cell.row][cell.col] === null) return;
    if (this.hammerCount <= 0) return;

    this.hammerActive = false;
    this.hammerCount--;
    this.saveGame();
    this.busy = true;
    this.emitHud();

    const removal = new Set([key(cell.row, cell.col)]);
    const cells = this.finalizeRemoval(removal);
    const points = 20;
    this.score += points;
    this.sfxHammer();
    this.spawnRemovalEffects(cells, points);

    await this.playRemove(cells);

    const result = this.applyGravity(this.board);
    this.board = result.board;
    if (result.moves.length > 0) {
      await this.playFall(result.moves);
    }

    await this.resolveBoard(cell);
    this.afterResolve();
  }

  // 点击特殊棋子直接激活其效果（无需交换匹配）
  private async activateSpecialGem(cell: Cell): Promise<void> {
    if (this.busy) return;
    const gem = this.board[cell.row][cell.col];
    if (!gem || !gem.special) return;

    this.busy = true;
    this.selected = null;
    this.clearHint();

    const special = gem.special;
    const set = new Set<string>();
    if (special === 'rainbow') {
      // 魔力鸟单点激活：消除数量最多的一种颜色（参考经典三消设计）
      const counts = new Map<number, number>();
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const g = this.board[r][c];
          if (g && !g.box) counts.set(g.type, (counts.get(g.type) ?? 0) + 1);
        }
      }
      let bestType = -1;
      let bestCount = -1;
      for (const [t, n] of counts) {
        if (n > bestCount) {
          bestCount = n;
          bestType = t;
        }
      }
      if (bestType >= 0) {
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const g = this.board[r][c];
            if (g && !g.box && g.type === bestType) set.add(key(r, c));
          }
        }
      }
    } else {
      for (const c of this.specialEffectCells(cell, special)) {
        set.add(key(c.row, c.col));
      }
    }
    set.add(key(cell.row, cell.col));

    const cells = this.finalizeRemoval(set);
    const points = cells.length * 10;

    this.movesLeft--;
    this.score += points;
    this.emitHud();
    this.sfxSpecial();

    const toastMap: Record<SpecialKind, string> = {
      row: '条纹消除整行！',
      col: '条纹消除整列！',
      bomb: '炸弹爆炸！',
      rainbow: '魔力鸟，消除全部同色！',
    };
    this.callbacks.onToast(toastMap[special]);
    this.shake = special === 'rainbow' ? 380 : special === 'bomb' ? 320 : 260;
    this.spawnRemovalEffects(cells, points);

    await this.playRemove(cells);

    const result = this.applyGravity(this.board);
    this.board = result.board;
    if (result.moves.length > 0) {
      await this.playFall(result.moves);
    }

    await this.resolveBoard(cell);
    this.afterResolve();
  }

  private async resolveBoard(focus: Cell | null): Promise<void> {
    let combo = 0;

    while (true) {
      const runs = this.findRuns(this.board);
      if (runs.length === 0) break;

      combo++;

      const matched = new Set<string>();
      for (const run of runs) {
        for (const c of run.cells) matched.add(key(c.row, c.col));
      }

      // 特殊棋子生成（经典三消规则）：
      // - 直线 4 连 → 横/竖条纹；直线 5 连及以上 → 魔力鸟
      // - 横三 + 竖三交叉（L/T 形，共 5 个）→ 炸弹
      const created = new Set<string>();
      const markSpecial = (cell: Cell, special: SpecialKind): void => {
        const k = key(cell.row, cell.col);
        if (created.has(k)) return;
        created.add(k);
        const gem = this.board[cell.row][cell.col];
        if (gem) {
          const wasIce = gem.ice > 0;
          this.board[cell.row][cell.col] = { ...gem, special, ice: 0 };
          if (wasIce) {
            this.iceCleared++;
            this.spawnParticles(this.cellX(cell.col), this.cellY(cell.row), '#7dd3fc', 12);
          }
        }
      };

      for (const run of runs) {
        if (run.cells.length < 4) continue;
        const special: SpecialKind =
          run.cells.length >= 5 ? 'rainbow' : run.horizontal ? 'row' : 'col';

        let cell = this.chooseSpecialCell(run, focus);
        if (created.has(key(cell.row, cell.col))) {
          const alt = run.cells.find((c) => !created.has(key(c.row, c.col)));
          if (!alt) continue;
          cell = alt;
        }
        markSpecial(cell, special);
      }

      // L/T 形交叉（横三 + 竖三共享一格）生成炸弹
      const h3 = runs.filter((r) => r.horizontal && r.cells.length === 3);
      const v3 = runs.filter((r) => !r.horizontal && r.cells.length === 3);
      for (const h of h3) {
        for (const v of v3) {
          const shared = h.cells.find((hc) =>
            v.cells.some((vc) => vc.row === hc.row && vc.col === hc.col),
          );
          if (shared) markSpecial(shared, 'bomb');
        }
      }

      const removal = new Set<string>();
      for (const k of matched) {
        if (!created.has(k)) removal.add(k);
      }

      const specialTriggered = this.activateSpecials(removal);

      const cells = this.finalizeRemoval(removal);
      const points = cells.length * 10 * combo;
      this.score += points;
      if (combo > 1) {
        this.callbacks.onToast(`连击 x${combo}！`);
        this.shake = Math.max(this.shake, 140);
      }
      this.emitHud();
      this.sfxClear(combo);
      if (specialTriggered > 0) this.sfxSpecial();
      this.spawnRemovalEffects(cells, points);

      await this.playRemove(cells);

      const result = this.applyGravity(this.board);
      this.board = result.board;
      if (result.moves.length > 0) {
        await this.playFall(result.moves);
      }
    }
  }

  private findRuns(board: Board): Run[] {
    const runs: Run[] = [];

    for (let r = 0; r < ROWS; r++) {
      let c = 0;
      while (c < COLS) {
        const gem = board[r][c];
        if (!gem || gem.box || gem.ice > 0) {
          c++;
          continue;
        }
        let end = c;
        while (end + 1 < COLS) {
          const next = board[r][end + 1];
          if (next && !next.box && next.ice === 0 && next.type === gem.type) end++;
          else break;
        }
        if (end - c + 1 >= 3) {
          const cells: Cell[] = [];
          for (let k = c; k <= end; k++) cells.push({ row: r, col: k });
          runs.push({ cells, horizontal: true });
        }
        c = end + 1;
      }
    }

    for (let c = 0; c < COLS; c++) {
      let r = 0;
      while (r < ROWS) {
        const gem = board[r][c];
        if (!gem || gem.box || gem.ice > 0) {
          r++;
          continue;
        }
        let end = r;
        while (end + 1 < ROWS) {
          const next = board[end + 1][c];
          if (next && !next.box && next.ice === 0 && next.type === gem.type) end++;
          else break;
        }
        if (end - r + 1 >= 3) {
          const cells: Cell[] = [];
          for (let k = r; k <= end; k++) cells.push({ row: k, col: c });
          runs.push({ cells, horizontal: false });
        }
        r = end + 1;
      }
    }

    return runs;
  }

  private chooseSpecialCell(run: Run, focus: Cell | null): Cell {
    // 优先在非特殊、非冰封的格子里选生成点，避免覆盖已有特殊棋子或冰块
    const nonSpecial = run.cells.filter((c) => {
      const g = this.board[c.row][c.col];
      return g && !g.special && g.ice === 0;
    });
    const pool = nonSpecial.length > 0 ? nonSpecial : run.cells;

    if (focus) {
      const found = pool.find((c) => c.row === focus.row && c.col === focus.col);
      if (found) return found;
    }
    return pool[Math.floor(pool.length / 2)];
  }

  private activateSpecials(removal: Set<string>): number {
    const queue: Cell[] = [];
    let triggered = 0;

    for (const k of [...removal]) {
      const cell = this.keyToCell(k);
      const gem = this.board[cell.row][cell.col];
      if (gem && gem.special) {
        queue.push(cell);
        triggered++;
      }
    }

    while (queue.length > 0) {
      const cell = queue.pop()!;
      const gem = this.board[cell.row][cell.col];
      if (!gem || !gem.special) continue;

      for (const e of this.specialEffectCells(cell, gem.special)) {
        const k = key(e.row, e.col);
        if (removal.has(k)) continue;
        removal.add(k);
        const eg = this.board[e.row][e.col];
        if (eg && eg.special) {
          queue.push(e);
          triggered++;
        }
      }
    }

    return triggered;
  }

  private specialEffectCells(cell: Cell, special: SpecialKind): Cell[] {
    const cells: Cell[] = [];

    if (special === 'row') {
      for (let c = 0; c < COLS; c++) cells.push({ row: cell.row, col: c });
    } else if (special === 'col') {
      for (let r = 0; r < ROWS; r++) cells.push({ row: r, col: cell.col });
    } else if (special === 'rainbow') {
      // 魔力鸟：消除所有同色（木箱除外）
      const gem = this.board[cell.row][cell.col];
      if (gem) {
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const g = this.board[r][c];
            if (g && !g.box && g.type === gem.type) cells.push({ row: r, col: c });
          }
        }
      }
    } else if (special === 'bomb') {
      // 炸弹：3x3 范围爆炸
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const r = cell.row + dr;
          const c = cell.col + dc;
          if (r >= 0 && r < ROWS && c >= 0 && c < COLS) cells.push({ row: r, col: c });
        }
      }
    }

    return cells;
  }

  // 将待消除格分类处理：木箱移除、冰块减层（相邻消除解冻）、普通/特殊棋子消除
  private finalizeRemoval(removal: Set<string>): Cell[] {
    const cells: Cell[] = [];
    const melt = new Set<string>(); // 本次行动需破冰的格子（去重，每格最多减一层）

    for (const k of [...removal]) {
      const cell = this.keyToCell(k);
      const gem = this.board[cell.row][cell.col];
      if (!gem) continue;
      if (gem.box) {
        this.boxCleared++;
        cells.push(cell);
        continue;
      }
      if (gem.ice > 0) {
        melt.add(k);
        continue;
      }
      cells.push(cell);
    }

    // 被消除棋子的上下左右相邻冰封格，一并减一层冰（相邻消除解冻）
    for (const cell of cells) {
      this.collectAdjacentIce(cell, melt);
    }

    for (const k of melt) {
      const cell = this.keyToCell(k);
      const gem = this.board[cell.row][cell.col];
      if (!gem) continue;
      gem.ice--;
      if (gem.ice <= 0) {
        gem.ice = 0;
        this.iceCleared++;
        this.spawnParticles(this.cellX(cell.col), this.cellY(cell.row), '#7dd3fc', 16);
      } else {
        this.spawnParticles(this.cellX(cell.col), this.cellY(cell.row), '#a5d8ff', 8);
      }
    }

    return cells;
  }

  private collectAdjacentIce(cell: Cell, melt: Set<string>): void {
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dr, dc] of dirs) {
      const r = cell.row + dr;
      const c = cell.col + dc;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
      const g = this.board[r][c];
      if (g && g.ice > 0) melt.add(key(r, c));
    }
  }

  private applyGravity(board: Board): { board: Board; moves: FallMove[] } {
    const next: Board = Array.from({ length: ROWS }, () => Array<Gem | null>(COLS).fill(null));
    const moves: FallMove[] = [];

    for (let c = 0; c < COLS; c++) {
      const boxRows = new Set<number>();
      const fallers: { gem: Gem; fromRow: number }[] = [];
      for (let r = ROWS - 1; r >= 0; r--) {
        const g = board[r][c];
        if (!g) continue;
        if (g.box || g.ice > 0) boxRows.add(r);
        else fallers.push({ gem: g, fromRow: r });
      }

      let fi = 0;
      for (let row = ROWS - 1; row >= 0; row--) {
        if (boxRows.has(row)) {
          next[row][c] = board[row][c];
          continue;
        }
        if (fi < fallers.length) {
          const f = fallers[fi++];
          next[row][c] = f.gem;
          if (f.fromRow !== row) {
            moves.push({ gem: f.gem, col: c, fromRow: f.fromRow, toRow: row });
          }
        } else {
          const gem = makeGem(randomType());
          next[row][c] = gem;
          moves.push({ gem, col: c, fromRow: row - ROWS, toRow: row });
        }
      }
    }

    return { board: next, moves };
  }

  private hasMove(board: Board): boolean {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c + 1 < COLS && this.swapCreatesMatch(board, r, c, r, c + 1)) return true;
        if (r + 1 < ROWS && this.swapCreatesMatch(board, r, c, r + 1, c)) return true;
      }
    }
    return false;
  }

  private swapCreatesMatch(board: Board, r1: number, c1: number, r2: number, c2: number): boolean {
    const a = board[r1][c1];
    const b = board[r2][c2];
    if (!a || !b || a.box || b.box || a.ice > 0 || b.ice > 0) return false;
    this.swapCells(board, r1, c1, r2, c2);
    const has = this.findRuns(board).length > 0;
    this.swapCells(board, r1, c1, r2, c2);
    return has;
  }

  private findHintMove(): { a: Cell; b: Cell } | null {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (c + 1 < COLS && this.swapCreatesMatch(this.board, r, c, r, c + 1)) {
          return { a: { row: r, col: c }, b: { row: r, col: c + 1 } };
        }
        if (r + 1 < ROWS && this.swapCreatesMatch(this.board, r, c, r + 1, c)) {
          return { a: { row: r, col: c }, b: { row: r + 1, col: c } };
        }
      }
    }
    return null;
  }

  private swapCells(board: Board, r1: number, c1: number, r2: number, c2: number): void {
    const tmp = board[r1][c1];
    board[r1][c1] = board[r2][c2];
    board[r2][c2] = tmp;
  }

  private keyToCell(k: string): Cell {
    const [r, c] = k.split(',').map(Number);
    return { row: r, col: c };
  }

  private shuffleBoard(): Board {
    const board = this.board.map((row) => row.map((g) => (g ? { ...g } : null)));
    for (let attempt = 0; attempt < 200; attempt++) {
      const movable: Cell[] = [];
      const types: GemType[] = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const g = board[r][c];
          if (g && !g.box && !g.special && g.ice === 0) {
            movable.push({ row: r, col: c });
            types.push(g.type);
          }
        }
      }
      for (let i = types.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [types[i], types[j]] = [types[j], types[i]];
      }
      for (let i = 0; i < movable.length; i++) {
        const g = board[movable[i].row][movable[i].col];
        if (g) board[movable[i].row][movable[i].col] = { ...g, type: types[i] };
      }
      if (this.findRuns(board).length === 0 && this.hasMove(board)) return board;
    }
    return board;
  }

  private generateBoard(): Board {
    for (let i = 0; i < 100; i++) {
      const board = this.buildNoMatchBoard();
      this.placeObstacles(board);
      if (this.hasMove(board)) return board;
    }
    const board = this.buildNoMatchBoard();
    this.placeObstacles(board);
    return board;
  }

  private placeObstacles(board: Board): void {
    const iceCount = this.iceGoal;
    const boxCount = this.boxGoal;
    if (iceCount <= 0 && boxCount <= 0) return;

    const free: Cell[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) free.push({ row: r, col: c });
    }
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }

    let idx = 0;
    for (let b = 0; b < boxCount && idx < free.length; b++, idx++) {
      const cell = free[idx];
      board[cell.row][cell.col] = makeGem(0, null, 0, true);
    }
    for (let i = 0; i < iceCount && idx < free.length; i++, idx++) {
      const cell = free[idx];
      const gem = board[cell.row][cell.col];
      board[cell.row][cell.col] = makeGem(gem ? gem.type : randomType(), null, this.iceDepth, false);
    }
  }

  private buildNoMatchBoard(): Board {
    const board: Board = Array.from({ length: ROWS }, () => Array<Gem | null>(COLS).fill(null));

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let type = randomType();
        let guard = 0;
        while (this.createsMatch(board, r, c, type) && guard++ < 50) {
          type = randomType();
        }
        board[r][c] = makeGem(type);
      }
    }

    return board;
  }

  private createsMatch(board: Board, row: number, col: number, type: GemType): boolean {
    if (col >= 2 && board[row][col - 1]?.type === type && board[row][col - 2]?.type === type) {
      return true;
    }
    if (row >= 2 && board[row - 1][col]?.type === type && board[row - 2][col]?.type === type) {
      return true;
    }
    return false;
  }

  // ---------- 动画 ----------

  private playSwap(a: Cell, b: Cell): Promise<void> {
    this.swapAnim = { a, b, t: 0 };
    return this.animate(SWAP_MS, (t) => {
      if (this.swapAnim) this.swapAnim.t = t;
    }).then(() => {
      this.swapCells(this.board, a.row, a.col, b.row, b.col);
      this.swapAnim = null;
    });
  }

  private playRemove(cells: Cell[]): Promise<void> {
    this.removeAnim = { cells, t: 0 };
    return this.animate(REMOVE_MS, (t) => {
      if (this.removeAnim) this.removeAnim.t = t;
    }).then(() => {
      for (const cell of cells) {
        this.board[cell.row][cell.col] = null;
      }
      this.removeAnim = null;
    });
  }

  private playFall(moves: FallMove[]): Promise<void> {
    this.fallAnim = { moves, t: 0 };
    const maxDistance = Math.max(...moves.map((m) => m.toRow - m.fromRow));
    const duration = FALL_BASE_MS + maxDistance * FALL_PER_ROW_MS;
    return this.animate(duration, (t) => {
      if (this.fallAnim) this.fallAnim.t = t;
    }).then(() => {
      this.fallAnim = null;
    });
  }

  // ---------- 特效 ----------

  private spawnRemovalEffects(cells: Cell[], points: number): void {
    let cx = 0;
    let cy = 0;

    for (const cell of cells) {
      const x = this.cellX(cell.col);
      const y = this.cellY(cell.row);
      cx += x;
      cy += y;
      const gem = this.board[cell.row][cell.col];
      const color = gem ? GEM_COLORS[gem.type] : '#ffffff';
      this.spawnParticles(x, y, color, 6);
    }

    cx /= cells.length;
    cy /= cells.length;
    this.spawnFloater(cx, cy, `+${points}`, '#ffd60a');
  }

  private spawnParticles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 160;
      const life = 400 + Math.random() * 400;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        life,
        maxLife: life,
        size: 3 + Math.random() * 4,
        color,
      });
    }
  }

  private spawnFloater(x: number, y: number, text: string, color: string): void {
    this.floaters.push({ x, y, text, life: 900, color });
  }

  // ---------- 音效 ----------

  private ensureAudio(): AudioContext | null {
    if (this.audio) return this.audio;
    try {
      this.audio = new AudioContext();
      if (this.audio.state === 'suspended') void this.audio.resume();
    } catch {
      return null;
    }
    return this.audio;
  }

  private tone(freq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    if (!this.sfxOn) return;
    const ctx = this.ensureAudio();
    if (!ctx || volume <= 0) return;
    const master = this.volume / 100;
    if (master <= 0) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(volume * master, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    } catch {
      // 音效失败不影响游戏
    }
  }

  private sfxSwap(): void {
    this.tone(520, 0.08, 'sine', 0.2);
    this.tone(700, 0.06, 'sine', 0.15, 0.05);
  }

  private sfxInvalid(): void {
    this.tone(220, 0.15, 'triangle', 0.25);
  }

  private sfxClear(combo: number): void {
    const base = 440 + Math.min(combo, 6) * 80;
    this.tone(base, 0.12, 'square', 0.15);
    this.tone(base * 1.5, 0.1, 'square', 0.12, 0.03);
  }

  private sfxSpecial(): void {
    this.tone(180, 0.3, 'sawtooth', 0.2);
    this.tone(120, 0.3, 'square', 0.15, 0.05);
  }

  private sfxWin(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.2, i * 0.12));
  }

  private sfxLose(): void {
    [400, 350, 300].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.2, i * 0.15));
  }

  private sfxHammer(): void {
    this.tone(90, 0.15, 'square', 0.3);
    this.tone(60, 0.2, 'sawtooth', 0.2, 0.03);
  }

  private startBgm(): void {
    if (this.bgmTimer !== null) return;
    const stepMs = 320;
    const playNote = (): void => {
      const freq = BGM_NOTES[this.bgmStep % BGM_NOTES.length];
      this.tone(freq, 0.5, 'sine', 0.05);
      if (this.bgmStep % 4 === 0) this.tone(freq / 2, 0.6, 'triangle', 0.04);
      this.bgmStep++;
    };
    playNote();
    this.bgmTimer = window.setInterval(playNote, stepMs);
  }

  private stopBgm(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  // ---------- 渲染 ----------

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_PX, CANVAS_PX);

    if (this.shake > 0) {
      ctx.save();
      const mag = this.shake * 0.06;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    this.drawBackground();

    const swap = this.swapAnim;
    const remove = this.removeAnim;
    const removeKeys = remove ? new Set(remove.cells.map((c) => key(c.row, c.col))) : null;
    const fallMap = this.fallAnim
      ? new Map(this.fallAnim.moves.map((m) => [key(m.toRow, m.col), m]))
      : null;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const gem = this.board[r][c];
        if (!gem) continue;

        let x = this.cellX(c);
        let y = this.cellY(r);
        let scale = 1;
        let alpha = 1;

        if (swap) {
          const et = easeInOutQuad(swap.t);
          if (r === swap.a.row && c === swap.a.col) {
            x = lerp(this.cellX(swap.a.col), this.cellX(swap.b.col), et);
            y = lerp(this.cellY(swap.a.row), this.cellY(swap.b.row), et);
          } else if (r === swap.b.row && c === swap.b.col) {
            x = lerp(this.cellX(swap.b.col), this.cellX(swap.a.col), et);
            y = lerp(this.cellY(swap.b.row), this.cellY(swap.a.row), et);
          }
        }

        if (fallMap) {
          const move = fallMap.get(key(r, c));
          if (move) {
            const et = easeOutBounce(this.fallAnim!.t);
            x = this.cellX(move.col);
            y = lerp(this.cellY(move.fromRow), this.cellY(move.toRow), et);
          }
        }

        if (removeKeys && removeKeys.has(key(r, c))) {
          const t = this.removeAnim!.t;
          const pop = 1 + 0.35 * Math.sin(Math.min(t * 1.6, 1) * Math.PI);
          scale = (1 - t) * pop;
          alpha = 1 - t;
        }

        if (this.drag && this.drag.cell.row === r && this.drag.cell.col === c) {
          x += this.drag.dx;
          y += this.drag.dy;
          scale *= 1.08;
        } else if (this.selected && this.selected.row === r && this.selected.col === c) {
          scale *= 1.06;
        }

        this.drawGem(gem, x, y, scale, alpha);
      }
    }

    this.drawParticles();
    this.drawFloaters();
    this.drawHighlights();

    if (this.shake > 0) this.ctx.restore();
  }

  private drawBackground(): void {
    const ctx = this.ctx;

    ctx.fillStyle = '#241438';
    this.roundRectPath(ctx, 0, 0, CANVAS_PX, CANVAS_PX, 18);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        this.roundRectPath(
          ctx,
          PADDING + c * CELL_SIZE + 4,
          PADDING + r * CELL_SIZE + 4,
          CELL_SIZE - 8,
          CELL_SIZE - 8,
          8,
        );
        ctx.fill();
      }
    }
  }

  private drawGem(gem: Gem, x: number, y: number, scale: number, alpha: number): void {
    if (scale <= 0 || alpha <= 0) return;
    const now = performance.now();
    if (gem.box) {
      this.drawBox(x, y, scale, alpha);
      return;
    }
    if (gem.special === 'bomb') {
      this.drawBomb(x, y, scale, alpha, now);
      return;
    }

    const ctx = this.ctx;
    const size = CELL_SIZE * 0.84 * scale;
    const half = size / 2;
    const color = GEM_COLORS[gem.type];
    const isStripe = gem.special === 'row' || gem.special === 'col';
    const isRainbow = gem.special === 'rainbow';

    ctx.save();
    ctx.globalAlpha = alpha;

    // 只加光卷、不改图标：五连双层彩虹光卷，四连单层金色光卷
    if (isRainbow) {
      this.drawLightRing(x, y, half + 4, now, {
        colors: ['#ff3b3b', '#ff9d3b', '#ffd93b', '#3bd65a', '#3b82f6', '#a855f7'],
        count: 8,
        speed: 0.0016,
        dotRadius: size * 0.07,
        ringAlpha: 0.5,
        glow: 18,
        lineWidth: 3,
      });
      this.drawLightRing(x, y, half - 1, now, {
        colors: ['#ffffff', '#ffd60a', '#fff7c2'],
        count: 5,
        speed: -0.0022,
        dotRadius: size * 0.05,
        ringAlpha: 0.35,
        glow: 10,
        lineWidth: 1.5,
      });
    } else if (isStripe) {
      this.drawLightRing(x, y, half + 3, now, {
        colors: ['#ffd60a', '#fff3a0', '#ffb300'],
        count: 5,
        speed: 0.0014,
        dotRadius: size * 0.085,
        ringAlpha: 0.55,
        glow: 12,
        lineWidth: 2.5,
      });
    }

    const gradient = ctx.createLinearGradient(x - half, y - half, x - half, y + half);
    gradient.addColorStop(0, this.shade(color, 0.12));
    gradient.addColorStop(1, this.shade(color, -0.22));
    ctx.fillStyle = gradient;
    this.roundRectPath(ctx, x - half, y - half, size, size, size * 0.32);
    ctx.fill();

    ctx.lineWidth = Math.max(1, size * 0.06);
    ctx.strokeStyle = this.shade(color, -0.42);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    this.roundRectPath(
      ctx,
      x - half + size * 0.12,
      y - half + size * 0.07,
      size * 0.76,
      size * 0.28,
      size * 0.14,
    );
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(x, y + size * 0.02, size * 0.33, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `${Math.round(size * 0.6)}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(PLANTS[gem.type], x, y + size * 0.03);

    if (gem.ice > 0) {
      this.drawIce(x, y, size, gem.ice);
    }

    ctx.restore();
  }

  private drawBox(x: number, y: number, scale: number, alpha: number): void {
    const ctx = this.ctx;
    const size = CELL_SIZE * 0.84 * scale;
    const half = size / 2;

    ctx.save();
    ctx.globalAlpha = alpha;

    // 木箱主体
    const g = ctx.createLinearGradient(x - half, y - half, x - half, y + half);
    g.addColorStop(0, '#d99a55');
    g.addColorStop(0.5, '#b0763a');
    g.addColorStop(1, '#8a5524');
    ctx.fillStyle = g;
    this.roundRectPath(ctx, x - half, y - half, size, size, size * 0.14);
    ctx.fill();
    ctx.lineWidth = Math.max(1, size * 0.07);
    ctx.strokeStyle = '#5d3513';
    ctx.stroke();

    // 木板横纹
    ctx.strokeStyle = 'rgba(93, 53, 19, 0.5)';
    ctx.lineWidth = Math.max(1, size * 0.035);
    for (let i = 1; i <= 2; i++) {
      const yy = y - half + (size * i) / 3;
      ctx.beginPath();
      ctx.moveTo(x - half + size * 0.08, yy);
      ctx.lineTo(x + half - size * 0.08, yy);
      ctx.stroke();
    }

    // 对角加固木条
    ctx.strokeStyle = 'rgba(93, 53, 19, 0.4)';
    ctx.lineWidth = Math.max(1, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(x - half + size * 0.12, y - half + size * 0.12);
    ctx.lineTo(x + half - size * 0.12, y + half - size * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + half - size * 0.12, y - half + size * 0.12);
    ctx.lineTo(x - half + size * 0.12, y + half - size * 0.12);
    ctx.stroke();

    // 顶部高光
    ctx.fillStyle = 'rgba(255, 235, 200, 0.22)';
    this.roundRectPath(
      ctx,
      x - half + size * 0.1,
      y - half + size * 0.07,
      size * 0.8,
      size * 0.2,
      size * 0.1,
    );
    ctx.fill();

    ctx.restore();
  }

  private drawIce(x: number, y: number, size: number, level: number): void {
    const ctx = this.ctx;
    const half = size / 2;
    const pad = size * 0.03;
    const opacity = Math.min(0.38 + level * 0.1, 0.62);

    ctx.save();

    // 冰晶底色
    const ig = ctx.createLinearGradient(x - half, y - half, x + half, y + half);
    ig.addColorStop(0, `rgba(195, 235, 255, ${opacity})`);
    ig.addColorStop(0.5, `rgba(145, 208, 255, ${opacity - 0.1})`);
    ig.addColorStop(1, `rgba(105, 185, 248, ${opacity})`);
    ctx.fillStyle = ig;
    this.roundRectPath(ctx, x - half - pad, y - half - pad, size + pad * 2, size + pad * 2, size * 0.34);
    ctx.fill();

    // 冰面高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    this.roundRectPath(
      ctx,
      x - half + size * 0.06,
      y - half + size * 0.04,
      size * 0.72,
      size * 0.22,
      size * 0.12,
    );
    ctx.fill();

    // 冰裂纹
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = Math.max(1, size * 0.035);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - half + size * 0.16, y - half + size * 0.2);
    ctx.lineTo(x - half + size * 0.42, y - half + size * 0.56);
    ctx.lineTo(x - half + size * 0.28, y + half - size * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + half - size * 0.18, y - half + size * 0.14);
    ctx.lineTo(x + half - size * 0.46, y - half + size * 0.5);
    ctx.lineTo(x + half - size * 0.24, y + half - size * 0.22);
    ctx.stroke();

    // 冰壳描边
    ctx.lineWidth = Math.max(1.5, size * 0.06);
    ctx.strokeStyle = 'rgba(232, 246, 255, 0.95)';
    this.roundRectPath(ctx, x - half - pad, y - half - pad, size + pad * 2, size + pad * 2, size * 0.34);
    ctx.stroke();

    // 多层冰：右下角显示剩余层数，方便玩家判断还需几次相邻消除
    if (level >= 2) {
      const bx = x + half - size * 0.2;
      const by = y + half - size * 0.2;
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(bx, by, size * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1, size * 0.03);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(size * 0.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(level), bx, by + size * 0.01);
    }

    ctx.restore();
  }

  private drawBomb(x: number, y: number, scale: number, alpha: number, now: number): void {
    const ctx = this.ctx;
    const size = CELL_SIZE * 0.84 * scale;
    const half = size / 2;

    ctx.save();
    ctx.globalAlpha = alpha;

    // 橙色脉冲光晕外圈
    const pulse = 0.5 + 0.5 * Math.sin(now / 180);
    ctx.save();
    ctx.shadowColor = '#ff8c00';
    ctx.shadowBlur = 14 + 12 * pulse;
    ctx.strokeStyle = `rgba(255, 140, 0, ${0.5 + 0.4 * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, half + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 深色球体
    const r = size * 0.34;
    const gradient = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    gradient.addColorStop(0, '#6b7280');
    gradient.addColorStop(0.55, '#1f2937');
    gradient.addColorStop(1, '#0b0f19');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1, size * 0.04);
    ctx.strokeStyle = '#0b0f19';
    ctx.stroke();

    // 高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.3, y - r * 0.35, r * 0.28, r * 0.18, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // 金色警戒环
    ctx.strokeStyle = '#ffb300';
    ctx.lineWidth = Math.max(1.5, size * 0.035);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();

    // 引线
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = Math.max(1.5, size * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.55, y - r * 0.6);
    ctx.quadraticCurveTo(x + r * 0.95, y - r * 0.95, x + r * 1.05, y - r * 0.7);
    ctx.stroke();

    // 火花（闪烁）
    const spark = 0.7 + 0.3 * Math.sin(now / 60);
    const sx = x + r * 1.05;
    const sy = y - r * 0.7;
    const sparkR = size * 0.12 * spark;
    ctx.save();
    ctx.shadowColor = '#ffdd00';
    ctx.shadowBlur = 12;
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sparkR * 1.6);
    sg.addColorStop(0, '#fff7c2');
    sg.addColorStop(0.4, '#ffb300');
    sg.addColorStop(1, 'rgba(255, 60, 0, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, sparkR * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private drawLightRing(
    x: number,
    y: number,
    radius: number,
    now: number,
    opts: {
      colors: string[];
      count: number;
      speed: number;
      dotRadius: number;
      ringAlpha: number;
      glow: number;
      lineWidth: number;
    },
  ): void {
    const ctx = this.ctx;
    if (radius <= 0) return;
    ctx.save();

    // 旋转的虚线光环（光卷主体）
    ctx.strokeStyle = `rgba(255, 255, 255, ${opts.ringAlpha})`;
    ctx.lineWidth = opts.lineWidth;
    ctx.setLineDash([6, 8]);
    ctx.lineDashOffset = now * opts.speed * radius;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 沿光环旋转的发光光点
    for (let i = 0; i < opts.count; i++) {
      const angle = now * opts.speed + (i * Math.PI * 2) / opts.count;
      const dx = x + Math.cos(angle) * radius;
      const dy = y + Math.sin(angle) * radius;
      const color = opts.colors[i % opts.colors.length];
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = opts.glow;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(dx, dy, opts.dotRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawFloaters(): void {
    const ctx = this.ctx;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floaters) {
      const a = Math.max(0, f.life / 900);
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  private drawHighlights(): void {
    const ctx = this.ctx;

    if (this.selected && !this.drag) {
      const { row, col } = this.selected;
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160);
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 + 0.4 * pulse})`;
      ctx.lineWidth = 3 + 1.5 * pulse;
      this.roundRectPath(
        ctx,
        PADDING + col * CELL_SIZE + 4,
        PADDING + row * CELL_SIZE + 4,
        CELL_SIZE - 8,
        CELL_SIZE - 8,
        10,
      );
      ctx.stroke();
    }

    if (this.hintCells.length === 2) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 120);
      ctx.strokeStyle = `rgba(255, 214, 10, ${0.5 + 0.5 * pulse})`;
      ctx.lineWidth = 4;
      for (const cell of this.hintCells) {
        this.roundRectPath(
          ctx,
          PADDING + cell.col * CELL_SIZE + 4,
          PADDING + cell.row * CELL_SIZE + 4,
          CELL_SIZE - 8,
          CELL_SIZE - 8,
          10,
        );
        ctx.stroke();
      }
    }
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  private shade(hex: string, amount: number): string {
    const n = parseInt(hex.slice(1), 16);
    const r = this.clamp255((n >> 16) & 0xff, amount);
    const g = this.clamp255((n >> 8) & 0xff, amount);
    const b = this.clamp255(n & 0xff, amount);
    return `rgb(${r},${g},${b})`;
  }

  private clamp255(value: number, amount: number): number {
    return Math.max(0, Math.min(255, Math.round(value + 255 * amount)));
  }

  private cellX(col: number): number {
    return PADDING + col * CELL_SIZE + CELL_SIZE / 2;
  }

  private cellY(row: number): number {
    return PADDING + row * CELL_SIZE + CELL_SIZE / 2;
  }

  private clearHint(): void {
    this.hintCells = [];
    this.hintUntil = 0;
  }

  private loadBest(): number {
    try {
      return Number(localStorage.getItem(STORAGE_KEY) ?? 0) || 0;
    } catch {
      return 0;
    }
  }

  private saveBest(): void {
    try {
      localStorage.setItem(STORAGE_KEY, String(this.best));
    } catch {
      // 存储不可用时忽略
    }
  }

  private loadSave(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<SaveData>;
      this.level =
        typeof data.level === 'number' ? Math.min(data.level, LEVELS.length - 1) : 0;
      this.levelStars = Array.isArray(data.stars)
        ? data.stars.slice(0, LEVELS.length)
        : [];
      this.volume = typeof data.volume === 'number' ? data.volume : 0.5;
      this.sfxOn = typeof data.sfxOn === 'boolean' ? data.sfxOn : true;
      this.bgmOn = typeof data.bgmOn === 'boolean' ? data.bgmOn : false;
      this.coins = typeof data.coins === 'number' ? data.coins : 100;
      const it = data.items;
      this.hammerCount = it?.hammer ?? 1;
      this.moveItemCount = it?.move ?? 1;
      this.rowItemCount = it?.row ?? 1;
      this.bombItemCount = it?.bomb ?? 1;
      this.rainbowItemCount = it?.rainbow ?? 1;
      this.timeItemCount = it?.time ?? 1;
    } catch {
      // 忽略损坏的存档
    }
  }

  private saveGame(): void {
    try {
      const data: SaveData = {
        level: this.level,
        stars: this.levelStars,
        volume: this.volume,
        sfxOn: this.sfxOn,
        bgmOn: this.bgmOn,
        coins: this.coins,
        items: {
          hammer: this.hammerCount,
          move: this.moveItemCount,
          row: this.rowItemCount,
          bomb: this.bombItemCount,
          rainbow: this.rainbowItemCount,
          time: this.timeItemCount,
        },
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // 存储不可用时忽略
    }
  }

  private emitHud(): void {
    if (this.score > this.best) {
      this.best = this.score;
      this.saveBest();
    }
    this.callbacks.onHud({
      score: this.score,
      best: this.best,
      moves: this.movesLeft,
      target: this.target,
      level: this.level + 1,
      totalLevels: LEVELS.length,
      time: Math.max(0, Math.ceil(this.timeLeft)),
      hammerCount: this.hammerCount,
      moveItemCount: this.moveItemCount,
      hammerActive: this.hammerActive,
      iceGoal: this.iceGoal,
      iceCleared: this.iceCleared,
      boxGoal: this.boxGoal,
      boxCleared: this.boxCleared,
      rowItemCount: this.rowItemCount,
      bombItemCount: this.bombItemCount,
      rainbowItemCount: this.rainbowItemCount,
      timeItemCount: this.timeItemCount,
      paused: this.paused,
      activeItem: this.activeItem,
      coins: this.coins,
    });
  }
}