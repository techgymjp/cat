# このリポジトリでの作業ルール

## 言語
- ユーザーへの返答・説明・質問・まとめは **必ず日本語** で書くこと。英語での返答は禁止。
- コミットメッセージ、README、コード中のコメントも日本語で書く。

## プロジェクト
- 「猫ボール」：Three.js で作る 3D 前進スクロールゲーム。構成は README.md を参照。
- `main` に push すると GitHub Actions で GitHub Pages（https://techgymjp.github.io/cat/）に自動公開される。
- Android アプリは Capacitor 8（パッケージ名 `jp.techgym.cat`）。構成は techgymjp/jet-fighter の `docs/ANDROID_PORTING.md` に合わせている。
  クラウドの環境では Android SDK を入れられないので、APK / AAB のビルドは GitHub Actions（`.github/workflows/android.yml`）に任せる。

## アイコン（2026-12-23 に刷新済み）
- アプリとストアのアイコンは、小さくても見やすい新しい絵に変えた。前の絵に戻さない。
- 作業を始める前に、既定ブランチの最新の状態を取り込む。古いブランチのアイコン画像で上書きしない。
- アイコンの元画像：このリポジトリでは `docs/store/icon-512.png`、`assets/icon-only.png`、`assets/icon-background.png`、`android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_background.png`（ストア用 512×512 と、アダプティブアイコンの背景用の1枚絵。前景 ic_launcher_foreground は透明、monochrome は使わない）。原本は techgymjp/play-publisher の `store/icons-20261223/store/cat.png`（512×512）と `store/icons-20261223/app/cat.png`（432×432、背景用）。アイコンやストア用の画像を作り直すときは、必ずこの元画像を使う。
- 前のアイコンの控えは、techgymjp/play-publisher の `store/icons-backup/`（ブランチ `claude/magical-albattani-2b4u6f`。main には未反映）にある。
- `tools/make-icons.js` は前の絵を描いてアイコン画像を書き出すスクリプト。実行するとアイコンが前の絵に戻るので、アイコン作りには使わない（新しい絵に合わせて直すまで）。
