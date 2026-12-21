# HOME から FAST を開く

HOME にあるのは FAST を開くボタンだけです。会話やセッションの操作は FAST の画面で行います。
以前あった HOME 内の試験版画面、Codex チャット、セッション一覧は削除しました（#546）。

## ローカル利用

FAST が稼働中で HOME をループバックから開いた場合、既存の FAST のループバック URL を使用します。

## 遠隔利用（管理者による明示設定）

- FAST をループバック待受のまま維持します。
- HOME とは異なるホスト名を持つ、管理者管理下のプライベート HTTPS リバースプロキシを用意します。ポートだけを変えても Cookie は分離されないため不可です。公開 Funnel は不要です。
- プロキシは FAST の HTTP と WebSocket を扱い、正規の Host と HTTPS オリジンに対応させます。FAST の既存認証・端末登録・操作承認は無効化しません。
- HOME の env の明示設定をインストーラーが検査し、FAST の DEVMOTER_PUBLIC_ORIGIN に反映します。既存の許可ホスト設定は必要に応じて管理者が検査します。
- HOME の env に以下を設定し、`devmoter` を実行してユニットを更新します（ホスト名とアカウントは実際の値を指定）。

```ini
DEVMOTER_HOME_AUTH=required
DEVMOTER_HOME_ALLOWED_HOSTS=home.example.net
DEVMOTER_HOME_FAST_FULL_URL=https://fast.example.net
DEVMOTER_SECURITY_AGENT_SIGN_IN_USER=devmoter
```

既存の HOME 許可ホストは維持してください。上記は例であり、そのまま上書きする設定ではありません。
以前手動で FAST の systemd ドロップインに DEVMOTER_PUBLIC_ORIGIN を設定した場合、生成ユニットより優先されることがあります。内容を確認し、当該設定のみ整合させてください。既存のドロップインを自動削除しません。
env に残っている `DEVMOTER_HOME_FAST_UI_*`、`DEVMOTER_HOME_FAST_CHAT` などの古い設定は無視されます。`devmoter config validate` が警告するので、削除してください。

この設定は URL の表示・画面遷移と FAST の既存オリジン検査の設定を変更します。自動的なプロキシ作成、外部へのアクセス、資格情報の転送、セッション共有はありません。
専用接続先がない場合、遠隔端末の HOME には FAST を開けない理由と設定方法を表示します。
遠隔完全版の実機接続と機能別動作検証は別途必要です。
