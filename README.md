# 植物消消大战

一款可爱的植物主题三消（Match-3）小游戏，可打包成 Android APK 在手机上运行。

## ✨ 功能特性

- **经典三消玩法**：交换相邻植物棋子，三个及以上连线即可消除得分
- **6 种植物棋子**：🍒 🥜 🌻 🫛 🥔 🌶️
- **特殊棋子**
  - 四连消除 → 条纹棋子（横排 / 竖排）
  - L / T 形交叉消除 → 炸弹（范围爆炸）
  - 五连直线消除 → 彩虹球（消除场上所有同色棋子）
- **障碍机制**
  - 🧊 冰块：冰封棋子不可移动、不可交换，需相邻消除逐层解冻（最多 4 层）
  - 📦 木箱：不可交换、不可匹配，需炸弹等爆炸效果清除
- **关卡系统**：10 个关卡，目标分数逐关提高，步数与时间逐关收紧
- **藤蔓路径选关地图**：自适应生成的选关界面，直观展示关卡进度
- **商店与道具**：金币购买 锤子 / +步数 / 横排 / 炸弹 / 彩虹 / +时间
- **星级评价**：每关按表现评定 1-3 星
- **背景音乐**：Web Audio API 合成，可随时开关
- **本地存档**：关卡进度、金币、道具自动保存

## 🛠 技术栈

- [Vite](https://vitejs.dev/) + [TypeScript](https://www.typescriptlang.org/)
- HTML5 Canvas 渲染
- [Capacitor](https://capacitorjs.com/) 打包 Android APK

## 📁 目录结构

```
match3/
├── src/
│   ├── main.ts            # 入口：HUD、商店、选关地图、结算等 UI 逻辑
│   ├── style.css          # 全局样式
│   └── scenes/
│       └── GameScene.ts   # 游戏核心：棋盘、消除、特殊棋子、障碍、关卡
├── android/               # Capacitor 生成的 Android 原生工程
├── index.html             # 页面入口
├── capacitor.config.ts    # Capacitor 配置（应用名、包名、Web 目录）
├── vite.config.ts         # Vite 配置
├── tsconfig.json          # TypeScript 配置
└── package.json
```

## 🚀 快速开始

### 环境要求

- Node.js 18+
- （打包 APK 时）JDK 21 + Android SDK

### 安装依赖

```bash
npm install
```

### 本地开发

```bash
npm run dev
```

浏览器打开终端输出的地址（默认 http://localhost:5173）即可游玩。

### 类型检查

```bash
npm run typecheck
```

## 📱 打包 Android APK

### 1. 构建 Web 资源

```bash
npm run build
```

### 2. 同步到 Android 工程

```bash
npx cap sync android
```

> 首次需先执行 `npx cap add android` 生成 Android 工程。

### 3. 编译 APK

```bash
cd android
gradlew assembleDebug
```

生成的安装包位于：

```
android/app/build/outputs/apk/debug/app-debug.apk
```

> 提示：
> - 本项目路径含中文，`android/gradle.properties` 中已配置 `android.overridePathCheck=true`，请勿删除，否则 Windows 上会构建失败。
> - 若需正式发布，请使用 `assembleRelease` 并配置签名。

## 🎮 玩法说明

1. 点击两个相邻的植物棋子进行交换
2. 三个及以上相同植物连线即可消除得分
3. 达成关卡目标分数即可过关
4. 步数或时间耗尽则挑战失败
5. 善用特殊棋子和道具，应对冰块与木箱障碍

## 📄 许可证

MIT