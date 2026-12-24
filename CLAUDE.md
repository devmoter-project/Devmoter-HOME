# CLAUDE.md

## 製品アイコンのルール（全製品共通）

製品アイコンは下の方式で作る。自作SVG・別のアイコンセット・絵文字など、ほかの方式は使わない。

### 方式
- 出典: OpenAI 公式の `@openai/apps-sdk-ui`（MIT License、Copyright 2025 OpenAI、v0.2.2）の `Icon/svg` にあるアイコン
- この製品のアイコン名: `Home`
- 配置先: `assets/icons/product.svg`
- サイズ（中）: 24 × 24 px（`width="24" height="24" viewBox="0 0 24 24"`）
- 色: `fill="currentColor"` のまま。色は親要素の `color` で指定する
- ライセンス文: `assets/icons/LICENSE.apps-sdk-ui` を消さない（MIT の条件）

### 生成手順
1. `npm i @openai/apps-sdk-ui@0.2.2 react react-dom`
2. `dist/es/components/Icon/svg/Home.js` の既定エクスポートを `renderToStaticMarkup(createElement(Icon, { width: 24, height: 24 }))` で SVG 文字列にする
3. `<svg ` の直後に `xmlns="http://www.w3.org/2000/svg" ` を入れて `assets/icons/product.svg` に保存する

### 禁止・注意
- OpenAI のロゴ（`OpenaiLogo*` など）や商標は製品アイコンに使わない（ブランド利用は OpenAI のブランドガイドラインに従う）
- 新しいアイコンを足すときも、この方式（apps-sdk-ui の SVG を 24px で使う）に従う
- アイコン名を変えるときは、このファイルと `assets/icons/product.svg` を一緒に更新する
