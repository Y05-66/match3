import { GameScene, type ShopItemKind } from './scenes/GameScene';
import './style.css';

const $ = <T extends HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

const canvas = $<HTMLCanvasElement>('game');
const scoreEl = $<HTMLElement>('score');
const bestEl = $<HTMLElement>('best');
const levelEl = $<HTMLElement>('level');
const targetEl = $<HTMLElement>('target');
const movesEl = $<HTMLElement>('moves');
const timeEl = $<HTMLElement>('time');
const overlay = $<HTMLElement>('overlay');
const overlayTitle = $<HTMLElement>('overlay-title');
const overlayStars = $<HTMLElement>('overlay-stars');
const overlayText = $<HTMLElement>('overlay-text');
const overlayPrimary = $<HTMLButtonElement>('overlay-primary');
const toast = $<HTMLElement>('toast');
const goalsEl = $<HTMLElement>('goals');
const coinsEl = $<HTMLElement>('coins');

const hammerBtn = $<HTMLButtonElement>('hammer');
const hammerCountEl = $<HTMLElement>('hammer-count');
const moveItemBtn = $<HTMLButtonElement>('move-item');
const moveItemCountEl = $<HTMLElement>('move-item-count');
const rowItemBtn = $<HTMLButtonElement>('row-item');
const rowItemCountEl = $<HTMLElement>('row-item-count');
const bombItemBtn = $<HTMLButtonElement>('bomb-item');
const bombItemCountEl = $<HTMLElement>('bomb-item-count');
const rainbowItemBtn = $<HTMLButtonElement>('rainbow-item');
const rainbowItemCountEl = $<HTMLElement>('rainbow-item-count');
const timeItemBtn = $<HTMLButtonElement>('time-item');
const timeItemCountEl = $<HTMLElement>('time-item-count');
const bgmBtn = $<HTMLButtonElement>('bgm');

if (!canvas) {
  throw new Error('找不到 #game 画布元素');
}

type PrimaryAction = 'next' | 'retry' | 'restart';
let primaryAction: PrimaryAction = 'retry';

const ITEM_BUTTONS: { kind: 'row' | 'bomb' | 'rainbow' | 'time'; btn: HTMLButtonElement | null }[] = [
  { kind: 'row', btn: rowItemBtn },
  { kind: 'bomb', btn: bombItemBtn },
  { kind: 'rainbow', btn: rainbowItemBtn },
  { kind: 'time', btn: timeItemBtn },
];

const scene = new GameScene(canvas, {
  onHud: (state) => {
    if (scoreEl) scoreEl.textContent = String(state.score);
    if (bestEl) bestEl.textContent = String(state.best);
    if (levelEl) levelEl.textContent = `第 ${state.level}/${state.totalLevels} 关`;
    if (targetEl) targetEl.textContent = String(state.target);
    if (movesEl) movesEl.textContent = String(state.moves);
    if (coinsEl) coinsEl.textContent = String(state.coins);
    if (timeEl) {
      const m = Math.floor(state.time / 60);
      const s = state.time % 60;
      timeEl.textContent = `${m}:${String(s).padStart(2, '0')}`;
      timeEl.style.color = state.time <= 10 ? '#ff5a5f' : '';
    }

    if (hammerCountEl) hammerCountEl.textContent = String(state.hammerCount);
    if (moveItemCountEl) moveItemCountEl.textContent = String(state.moveItemCount);
    if (rowItemCountEl) rowItemCountEl.textContent = String(state.rowItemCount);
    if (bombItemCountEl) bombItemCountEl.textContent = String(state.bombItemCount);
    if (rainbowItemCountEl) rainbowItemCountEl.textContent = String(state.rainbowItemCount);
    if (timeItemCountEl) timeItemCountEl.textContent = String(state.timeItemCount);

    if (hammerBtn) {
      hammerBtn.disabled = state.hammerCount <= 0;
      hammerBtn.classList.toggle('active', state.hammerActive);
    }
    if (moveItemBtn) moveItemBtn.disabled = state.moveItemCount <= 0;
    if (rowItemBtn) rowItemBtn.disabled = state.rowItemCount <= 0;
    if (bombItemBtn) bombItemBtn.disabled = state.bombItemCount <= 0;
    if (rainbowItemBtn) rainbowItemBtn.disabled = state.rainbowItemCount <= 0;
    if (timeItemBtn) timeItemBtn.disabled = state.timeItemCount <= 0;
    for (const it of ITEM_BUTTONS) {
      it.btn?.classList.toggle('active', state.activeItem === it.kind);
    }

    if (goalsEl) {
      const parts: string[] = [];
      parts.push(`🎯 目标 ${Math.min(state.score, state.target)}/${state.target}`);
      if (state.iceGoal > 0) {
        parts.push(`🧊 冰块 ${Math.min(state.iceCleared, state.iceGoal)}/${state.iceGoal}`);
      }
      if (state.boxGoal > 0) {
        parts.push(`📦 木箱 ${Math.min(state.boxCleared, state.boxGoal)}/${state.boxGoal}`);
      }
      goalsEl.textContent = parts.join('　');
    }
  },
  onGameOver: ({ won, lastLevel, stars, reason }) => {
    if (!overlay) return;
    overlay.classList.remove('hidden');

    if (overlayStars) {
      overlayStars.textContent = won ? '★'.repeat(stars) : '';
    }

    if (won) {
      if (overlayTitle) overlayTitle.textContent = '恭喜过关！';
      if (overlayText) {
        overlayText.textContent = lastLevel
          ? '你已通关全部关卡！'
          : `目标达成！获得 ${50 + stars * 20} 金币`;
      }
      if (overlayPrimary) overlayPrimary.textContent = lastLevel ? '再来一局' : '下一关';
      primaryAction = lastLevel ? 'restart' : 'next';
    } else {
      if (overlayTitle) overlayTitle.textContent = '差一点点';
      if (overlayText) {
        overlayText.textContent = reason === 'time' ? '时间到了，再试一次吧' : '步数用完了，再试一次吧';
      }
      if (overlayPrimary) overlayPrimary.textContent = '重试本关';
      primaryAction = 'retry';
    }
  },
  onToast: (message) => {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    window.setTimeout(() => toast.classList.remove('show'), 1200);
  },
});

const hideOverlayAnd = (action: PrimaryAction): void => {
  overlay?.classList.add('hidden');
  if (action === 'next') scene.nextLevel();
  else if (action === 'retry') scene.retryLevel();
  else scene.restart();
};

// ---------- 基础操作 ----------
$<HTMLButtonElement>('hint')?.addEventListener('click', () => scene.hint());
$<HTMLButtonElement>('shuffle')?.addEventListener('click', () => scene.shuffle());
$<HTMLButtonElement>('restart')?.addEventListener('click', () => hideOverlayAnd('restart'));
overlayPrimary?.addEventListener('click', () => hideOverlayAnd(primaryAction));

hammerBtn?.addEventListener('click', () => {
  const active = scene.useHammer();
  hammerBtn.classList.toggle('active', active);
});

moveItemBtn?.addEventListener('click', () => scene.addExtraMoves());

for (const it of ITEM_BUTTONS) {
  it.btn?.addEventListener('click', () => {
    scene.useItem(it.kind);
  });
}

// ---------- 暂停 ----------
const pauseOverlay = $<HTMLElement>('pause-overlay');
const pauseBtn = $<HTMLButtonElement>('pause');
const resumeBtn = $<HTMLButtonElement>('pause-resume');
const pauseRestartBtn = $<HTMLButtonElement>('pause-restart');

const setPaused = (paused: boolean): void => {
  pauseOverlay?.classList.toggle('hidden', !paused);
  if (pauseBtn) pauseBtn.textContent = paused ? '▶️' : '⏸️';
};

pauseBtn?.addEventListener('click', () => setPaused(scene.togglePause()));
resumeBtn?.addEventListener('click', () => setPaused(scene.togglePause()));
pauseRestartBtn?.addEventListener('click', () => {
  setPaused(scene.togglePause());
  scene.restart();
});

// ---------- 选关地图 ----------
const mapOverlay = $<HTMLElement>('map-overlay');
const mapGrid = $<HTMLElement>('map-grid');
const mapProgress = $<HTMLElement>('map-progress');
const mapTrack = $<HTMLElement>('map-track');
const mapPath = document.querySelector<SVGSVGElement>('.map-path');
const mapPathOuter = document.querySelector<SVGPolylineElement>('.map-path-outer');
const mapPathInner = document.querySelector<SVGPolylineElement>('.map-path-inner');

// 糖果藤蔓路径参数（像素）
const MAP_W = 340;
const MAP_GAP_Y = 72;
const MAP_TOP_Y = 30;
const MAP_LEFT_X = 85;
const MAP_RIGHT_X = 255;

// 根据关卡总数自动生成蛇形路径坐标，新增关卡无需手动调整
const buildLevelPath = (total: number): { points: { x: number; y: number }[]; height: number } => {
  const leftCount = Math.ceil(total / 2);
  const bottomY = MAP_TOP_Y + (leftCount - 1) * MAP_GAP_Y;
  const height = leftCount * MAP_GAP_Y + MAP_TOP_Y * 2;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < total; i++) {
    if (i < leftCount) {
      points.push({ x: MAP_LEFT_X, y: MAP_TOP_Y + i * MAP_GAP_Y });
    } else {
      const j = i - leftCount;
      points.push({ x: MAP_RIGHT_X, y: bottomY - j * MAP_GAP_Y });
    }
  }
  return { points, height };
};

const renderMap = (): void => {
  if (!mapGrid) return;
  const total = scene.getTotalLevels();
  const stars = scene.getStars();
  const unlocked = scene.getUnlockedLevel();
  if (mapProgress) {
    mapProgress.textContent = `已解锁 ${unlocked + 1}/${total} 关`;
  }

  const { points, height } = buildLevelPath(total);
  if (mapTrack) {
    mapTrack.style.height = `${height}px`;
    mapTrack.style.setProperty('--map-h', `${height}px`);
  }
  if (mapPath) mapPath.setAttribute('viewBox', `0 0 ${MAP_W} ${height}`);
  const pts = points.map((p) => `${p.x},${p.y}`).join(' ');
  if (mapPathOuter) mapPathOuter.setAttribute('points', pts);
  if (mapPathInner) mapPathInner.setAttribute('points', pts);

  mapGrid.innerHTML = '';
  for (let i = 0; i < total; i++) {
    const star = stars[i] ?? 0;
    const locked = i > unlocked;
    const done = star > 0;
    const current = !locked && !done;
    const p = points[i];
    const btn = document.createElement('button');
    btn.className = `level-node${locked ? ' locked' : ''}${done ? ' done' : ''}${current ? ' current' : ''}`;
    btn.style.left = `${p.x}px`;
    btn.style.top = `${p.y}px`;
    btn.disabled = locked;
    btn.innerHTML = `<span class="level-num">${i + 1}</span>${
      locked
        ? '<span class="level-lock">🔒</span>'
        : done
          ? `<span class="level-stars">${'★'.repeat(star)}</span>`
          : ''
    }`;
    if (!locked) {
      btn.addEventListener('click', () => {
        mapOverlay?.classList.add('hidden');
        scene.goToLevel(i);
      });
    }
    mapGrid.appendChild(btn);
  }
};

$<HTMLButtonElement>('map')?.addEventListener('click', () => {
  renderMap();
  mapOverlay?.classList.remove('hidden');
});
$<HTMLButtonElement>('map-close')?.addEventListener('click', () => mapOverlay?.classList.add('hidden'));

// ---------- 商店 ----------
const shopOverlay = $<HTMLElement>('shop-overlay');
const shopList = $<HTMLElement>('shop-list');
const shopCoinsEl = $<HTMLElement>('shop-coins');

const SHOP_ITEMS: { kind: ShopItemKind; icon: string; label: string }[] = [
  { kind: 'hammer', icon: '🔨', label: '锤子' },
  { kind: 'move', icon: '➕', label: '步数+5' },
  { kind: 'row', icon: '↔️', label: '整行消除' },
  { kind: 'bomb', icon: '💣', label: '炸弹' },
  { kind: 'rainbow', icon: '🌈', label: '彩虹鸟' },
  { kind: 'time', icon: '⏰', label: '时间+10秒' },
];

const renderShop = (): void => {
  if (!shopList) return;
  if (shopCoinsEl) shopCoinsEl.textContent = String(scene.getCoins());
  const prices = scene.getItemPrices();
  shopList.innerHTML = '';
  for (const item of SHOP_ITEMS) {
    const row = document.createElement('div');
    row.className = 'shop-row';
    const name = document.createElement('span');
    name.className = 'shop-name';
    name.textContent = `${item.icon} ${item.label}`;
    const buy = document.createElement('button');
    buy.className = 'btn btn-blue shop-buy';
    buy.textContent = `${prices[item.kind]} 金币`;
    buy.addEventListener('click', () => {
      scene.buyItem(item.kind);
      renderShop();
    });
    row.appendChild(name);
    row.appendChild(buy);
    shopList.appendChild(row);
  }
};

$<HTMLButtonElement>('shop')?.addEventListener('click', () => {
  renderShop();
  shopOverlay?.classList.remove('hidden');
});
$<HTMLButtonElement>('shop-close')?.addEventListener('click', () => shopOverlay?.classList.add('hidden'));

// ---------- 设置 ----------
const settingsOverlay = $<HTMLElement>('settings-overlay');
const volumeInput = $<HTMLInputElement>('volume');
const sfxToggleBtn = $<HTMLButtonElement>('sfx-toggle');
const bgmToggleBtn = $<HTMLButtonElement>('bgm-toggle');

const syncSettings = (): void => {
  const s = scene.getSettings();
  if (volumeInput) volumeInput.value = String(s.volume);
  if (sfxToggleBtn) sfxToggleBtn.textContent = s.sfxOn ? '开' : '关';
  if (bgmToggleBtn) bgmToggleBtn.textContent = s.bgmOn ? '开' : '关';
  if (bgmBtn) bgmBtn.textContent = s.bgmOn ? '🎵 音乐：开' : '🎵 音乐：关';
};

$<HTMLButtonElement>('settings')?.addEventListener('click', () => {
  syncSettings();
  settingsOverlay?.classList.remove('hidden');
});
$<HTMLButtonElement>('settings-close')?.addEventListener('click', () => settingsOverlay?.classList.add('hidden'));
volumeInput?.addEventListener('input', () => scene.setVolume(Number(volumeInput.value)));
sfxToggleBtn?.addEventListener('click', () => {
  scene.setSfxOn(!scene.getSettings().sfxOn);
  syncSettings();
});
bgmToggleBtn?.addEventListener('click', () => {
  scene.toggleBgm();
  syncSettings();
});

bgmBtn?.addEventListener('click', () => {
  scene.toggleBgm();
  syncSettings();
});

// ---------- 新手引导 ----------
const guide = $<HTMLElement>('guide');
const GUIDE_KEY = 'match3_guide_seen';
const startBtn = $<HTMLButtonElement>('guide-start');

let guideShown = false;
if (guide && startBtn) {
  if (!localStorage.getItem(GUIDE_KEY)) {
    guide.classList.remove('hidden');
    setPaused(scene.togglePause());
    guideShown = true;
  }
  startBtn.addEventListener('click', () => {
    guide.classList.add('hidden');
    localStorage.setItem(GUIDE_KEY, '1');
    if (guideShown) {
      setPaused(scene.togglePause());
      guideShown = false;
    }
  });
}

// 初始化设置按钮文字
syncSettings();