import type { Locale } from "@devmoter/contracts";

export type RuleLocale = Locale;
export type RuleExecutionState = "checked" | "unexecuted";

type LocalizedRuleText = Record<Locale, string>;

export interface SecurityRuleExplanation {
  ruleId: string;
  purpose: LocalizedRuleText;
  meaning: LocalizedRuleText;
  howToCheck: LocalizedRuleText;
}

const STATUS_LABELS: Record<RuleExecutionState, LocalizedRuleText> = {
  checked: { ja: "検査済み", en: "Checked", "zh-Hans": "已检查", "zh-Hant": "已檢查" },
  unexecuted: { ja: "未実行", en: "Not executed", "zh-Hans": "未执行", "zh-Hant": "未執行" }
};

const UNKNOWN_RULE_TEXT: Record<"purpose" | "meaning" | "howToCheck", LocalizedRuleText> = {
  purpose: {
    ja: "セキュリティ検査ルールに基づく確認項目です。",
    en: "Verification item defined by the security check rules.",
    "zh-Hans": "这是根据安全检查规则定义的确认项。",
    "zh-Hant": "這是依據安全檢查規則定義的確認項目。"
  },
  meaning: {
    ja: "対象箇所が検査ルールの条件に一致しました。",
    en: "The target matched the condition of this security rule.",
    "zh-Hans": "目标符合该安全规则的条件。",
    "zh-Hant": "目標符合此安全規則的條件。"
  },
  howToCheck: {
    ja: "対象ファイルと設定を確認し、必要に応じてローカル設定へ分離してください。",
    en: "Review the target file and configuration, and isolate local settings if needed.",
    "zh-Hans": "请检查目标文件与配置，必要时将本地设置隔离出来。",
    "zh-Hant": "請檢查目標檔案與設定，必要時將本機設定隔離出來。"
  }
};

export const SECURITY_RULE_CATALOG: Record<string, SecurityRuleExplanation> = {
  SECRET_AWS_ACCESS_KEY: {
    ruleId: "SECRET_AWS_ACCESS_KEY",
    purpose: {
      ja: "クラウドアクセスキーの誤混入を早期に検知します。",
      en: "Detects accidental inclusion of cloud access keys early.",
      "zh-Hans": "及早发现云访问密钥被误混入的情况。",
      "zh-Hant": "及早發現雲端存取金鑰被誤混入的情況。"
    },
    meaning: {
      ja: "設定ファイルやソースコード内にアクセスキー形式の文字列が見つかりました。",
      en: "An access-key-formatted string was found in configuration or source files.",
      "zh-Hans": "在配置文件或源代码中发现了访问密钥格式的字符串。",
      "zh-Hant": "在設定檔或原始碼中發現了存取金鑰格式的字串。"
    },
    howToCheck: {
      ja: "対象箇所がダミー値か実キーかを確認し、不要な場合は削除して環境変数等へ退避します。",
      en: "Verify whether the target is a placeholder or real credential, remove it if unused, and move it to environment configuration.",
      "zh-Hans": "确认目标是占位值还是真实凭据；若不需要则删除，并移至环境变量等配置中保存。",
      "zh-Hant": "確認目標是佔位值還是真實憑證；若不需要則刪除，並移至環境變數等設定中保存。"
    }
  },
  SECRET_GITHUB_TOKEN: {
    ruleId: "SECRET_GITHUB_TOKEN",
    purpose: {
      ja: "リポジトリ連携トークンの露出を防止します。",
      en: "Prevents exposure of repository integration tokens.",
      "zh-Hans": "防止仓库集成令牌泄露。",
      "zh-Hant": "防止儲存庫整合權杖外洩。"
    },
    meaning: {
      ja: "バージョン管理対象ファイルにトークン形式の文字列が含まれている可能性があります。",
      en: "A token-formatted string may be present in tracked files.",
      "zh-Hans": "受版本控制的文件中可能包含令牌格式的字符串。",
      "zh-Hant": "受版本控制的檔案中可能包含權杖格式的字串。"
    },
    howToCheck: {
      ja: "対象行を確認し、シークレット管理またはローカル設定ファイルへ移動してください。",
      en: "Inspect the flagged line and move any credential to a secret store or local-only configuration.",
      "zh-Hans": "检查被标记的行，并将凭据移至机密管理或仅限本地的配置文件中。",
      "zh-Hant": "檢查被標記的行，並將憑證移至機密管理或僅限本機的設定檔中。"
    }
  },
  SECRET_PRIVATE_KEY: {
    ruleId: "SECRET_PRIVATE_KEY",
    purpose: {
      ja: "秘密鍵ファイルの誤コミットを防止します。",
      en: "Prevents accidental commits of private key material.",
      "zh-Hans": "防止私钥文件被误提交。",
      "zh-Hant": "防止私密金鑰檔案被誤提交。"
    },
    meaning: {
      ja: "PEM 形式などの秘密鍵ヘッダが検出されました。",
      en: "A private key header such as PEM format was detected.",
      "zh-Hans": "检测到 PEM 等格式的私钥头部。",
      "zh-Hant": "偵測到 PEM 等格式的私密金鑰標頭。"
    },
    howToCheck: {
      ja: "テスト用ダミー鍵でない場合は Git 管理対象から除外し、安全な鍵保管場所へ移します。",
      en: "Unless it is a test fixture, exclude it from version control and store it in a secure key location.",
      "zh-Hans": "除非是测试用的假密钥，否则请将其排除在版本控制之外，并移至安全的密钥存放位置。",
      "zh-Hant": "除非是測試用的假金鑰，否則請將其排除在版本控制之外，並移至安全的金鑰存放位置。"
    }
  },
  ENV_FILE_EXPOSED: {
    ruleId: "ENV_FILE_EXPOSED",
    purpose: {
      ja: "環境変数ファイルの公開・誤配置を検知します。",
      en: "Detects exposed or misplaced environment variable files.",
      "zh-Hans": "检测环境变量文件的暴露或错误放置。",
      "zh-Hant": "偵測環境變數檔案的暴露或錯誤放置。"
    },
    meaning: {
      ja: "ローカル専用の環境設定ファイルが共有領域や公開パスに配置されています。",
      en: "A local-only environment file is placed in a shared or public path.",
      "zh-Hans": "仅限本地的环境配置文件被放置在共享或公开路径中。",
      "zh-Hant": "僅限本機的環境設定檔被放置在共用或公開路徑中。"
    },
    howToCheck: {
      ja: "アクセス権と .gitignore の設定を確認し、公開ディレクトリから移動してください。",
      en: "Check file permissions and .gitignore rules, and move the file out of public directories.",
      "zh-Hans": "请检查文件权限与 .gitignore 规则，并将文件移出公开目录。",
      "zh-Hant": "請檢查檔案權限與 .gitignore 規則，並將檔案移出公開目錄。"
    }
  },
  INSECURE_BINDING: {
    ruleId: "INSECURE_BINDING",
    purpose: {
      ja: "ローカルファースト原則に反するネットワーク公開設定を検知します。",
      en: "Detects network binding settings that violate the local-first principle.",
      "zh-Hans": "检测违反本地优先原则的网络绑定设置。",
      "zh-Hant": "偵測違反本機優先原則的網路繫結設定。"
    },
    meaning: {
      ja: "サービスがループバック以外のアドレスで待ち受ける設定になっています。",
      en: "A service is configured to listen on a non-loopback address.",
      "zh-Hans": "服务被配置为监听非环回地址。",
      "zh-Hant": "服務被設定為監聽非迴路位址。"
    },
    howToCheck: {
      ja: "待ち受けアドレスを 127.0.0.1 / localhost に限定できるか設定を確認してください。",
      en: "Verify whether the bind address can be restricted to 127.0.0.1 / localhost.",
      "zh-Hans": "请确认能否将监听地址限制为 127.0.0.1 / localhost。",
      "zh-Hant": "請確認能否將監聽位址限制為 127.0.0.1 / localhost。"
    }
  }
};

export function describeSecurityRule(
  ruleId: string,
  locale: RuleLocale,
  executionState: RuleExecutionState
) {
  const entry = SECURITY_RULE_CATALOG[ruleId];
  const statusLabel = STATUS_LABELS[executionState][locale];

  if (!entry) {
    return {
      ruleId,
      executionState,
      statusLabel,
      purpose: UNKNOWN_RULE_TEXT.purpose[locale],
      meaning: UNKNOWN_RULE_TEXT.meaning[locale],
      howToCheck: UNKNOWN_RULE_TEXT.howToCheck[locale]
    };
  }

  return {
    ruleId: entry.ruleId,
    executionState,
    statusLabel,
    purpose: entry.purpose[locale],
    meaning: entry.meaning[locale],
    howToCheck: entry.howToCheck[locale]
  };
}
