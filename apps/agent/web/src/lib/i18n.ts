import { createContext, useContext } from 'react';

export const LANGS = ['ja', 'en', 'zh-Hans', 'zh-Hant'] as const;
export type Lang = (typeof LANGS)[number];

/** Language names are written in each language, so they are never translated. */
export const LANG_NAMES: Record<Lang, string> = { ja: '日本語', en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文' };

const ja = {
  'app.title': 'DevMoter Agent', 'app.home': 'HOME に戻る', 'app.homeUnset': 'HOME の場所が未設定', 'app.mockEngine': 'デモエンジン（モデル未接続）',
  'nav.chat': 'チャット', 'nav.agents': 'エージェント', 'nav.tasks': 'タスク', 'nav.automations': '自動化', 'nav.memory': 'メモリ',
  'nav.skills': 'スキル', 'nav.tools': 'ツール', 'nav.mcp': 'MCP', 'nav.projects': 'プロジェクト', 'nav.models': 'モデル',
  'nav.activity': 'アクティビティ', 'nav.security': 'セキュリティ', 'nav.settings': '設定',
  'status.online': 'エンジン接続中', 'status.demo': 'デモエンジン（実エンジン未接続）', 'status.offline': 'エンジン未接続', 'status.degraded': 'エンジン認証エラー',
  'status.unknown': '状態未取得（サーバー応答なし）',
  'status.notConnected': '未接続', 'status.notConnectedBody': 'この画面はまだエンジンに接続されていません。今後のフェーズで実装予定です。',
  'status.readOnly': '読み取り専用', 'status.planned': '予定',
  'login.title': 'DevMoter Agent にサインイン', 'login.body': 'サーバーのデータフォルダにある access-token の値を入力してください。', 'login.token': 'アクセストークン', 'login.submit': 'サインイン', 'login.error': 'トークンが正しくありません',
  'chat.new': '新しいチャット', 'chat.search': 'セッションを検索', 'chat.empty': 'メッセージを送信して会話を始めましょう。', 'chat.noSessions': 'セッションはまだありません',
  'chat.placeholder': 'メッセージを入力（Enterで送信、Shift+Enterで改行）', 'chat.send': '送信', 'chat.stop': '停止', 'chat.steer': '指示を送る', 'chat.steerHelp': '実行中のエージェントに追加指示を送ります', 'chat.steerAccepted': '追加指示を受け付けました', 'chat.steerRejected': '追加指示は受け付けられませんでした', 'chat.fork': '分岐', 'chat.rename': '名前を変更', 'chat.delete': '削除', 'chat.deleteConfirm': 'このセッションを削除しますか？',
  'chat.regenerate': '再生成', 'chat.edit': '編集して再送信', 'chat.copy': 'コピー', 'chat.attach': 'ファイル添付（エンジン未対応）', 'chat.pause': '一時停止（エンジン未対応）',
  'chat.mode': 'モード', 'chat.model': 'モデル', 'chat.reasoning': '推論', 'chat.reasoningDefault': '既定', 'chat.reasoningUnsupported': 'このモデルは推論設定に未対応',
  'chat.tokens': 'トークン', 'chat.cost': '推定コスト', 'chat.costUnknown': '料金情報なし', 'chat.context': 'コンテキスト', 'chat.contextUnknown': '不明',
  'chat.external': '外部AI', 'chat.externalBlocked': '外部AIへの送信は設定でオフになっています',
  'chat.modelsError': 'モデル一覧を取得できません。', 'chat.modelUnavailable': '利用可能なモデルがありません。',
  'run.running': '実行中', 'run.waiting': '承認待ち', 'run.stopping': '停止中', 'run.completed': '完了', 'run.failed': '失敗', 'run.cancelled': '停止しました',
  'tool.running': '実行中', 'tool.ok': '完了', 'tool.failed': '失敗', 'subagent': 'サブエージェント', 'reasoning.summary': '推論の要約',
  'approval.title': '承認が必要です', 'approval.once': '今回だけ許可', 'approval.session': 'このセッションで許可', 'approval.always': '常に許可', 'approval.deny': '拒否', 'approval.byPolicy': 'ポリシーにより自動拒否',
  'clarify.title': '確認が必要です', 'clarify.placeholder': '回答を入力', 'clarify.submit': '回答する', 'clarify.answered': '回答済み',
  'policy.violation': 'ポリシー違反で停止',
  'mode.chat': 'Chat', 'mode.ask': 'Ask', 'mode.plan': 'Plan', 'mode.research': 'Research', 'mode.review': 'Review', 'mode.agent': 'Agent', 'mode.work': 'Work', 'mode.automation': 'Automation', 'mode.decide': 'Decide',
  'settings.theme': 'テーマ', 'settings.system': 'システム', 'settings.light': 'ライト', 'settings.dark': 'ダーク', 'settings.language': '言語',
  'settings.privacy': 'プライバシー', 'settings.externalAi': '外部AIプロバイダーへの送信を許可', 'settings.externalAiHelp': 'オフの間は、ローカル以外のモデルにプロンプトを送信しません。',
  'settings.telemetry': 'テレメトリ: 無効（送信しません）', 'settings.defaultMode': '既定のモード', 'settings.signOut': 'サインアウト', 'settings.shortcuts': 'キーボードショートカット',
  'models.current': '現在の既定', 'models.local': 'ローカル', 'models.external': '外部', 'models.reasoning': '推論対応', 'models.none': '利用可能なモデルがありません。Hermes でプロバイダーを設定してください。',
  'tools.risk': 'リスク', 'tools.privileged': 'Security Agent の認可が必要', 'tools.products': 'DevMoter 製品アダプター', 'tools.unknown': '未分類（既定で拒否）',
  'security.agent': 'Security Agent', 'security.unavailable': '未接続のため、特権操作はすべて拒否されます（フェイルクローズ）', 'security.available': '接続中', 'security.modes': 'モード別ポリシー', 'security.denials': '最近の拒否',
  'table.scrollHint': '表は必要に応じて左右にスクロールできます。',
  'activity.empty': 'まだアクティビティはありません',
  'tasks.empty': '実行中または最近のタスクはありません', 'tasks.run': '実行', 'tasks.mode': 'モード', 'tasks.status': '状態', 'tasks.started': '開始', 'tasks.tokens': 'トークン', 'tasks.pending': '保留',
  'common.loading': '読み込み中…', 'common.error': 'エラー', 'common.retry': '再試行', 'common.close': '閉じる', 'common.save': '保存', 'common.yes': 'はい', 'common.no': 'いいえ',
  'common.add': '追加', 'common.delete': '削除',
  'projects.name': 'プロジェクト名', 'projects.path': '作業領域の絶対パス', 'projects.empty': 'プロジェクトはまだありません。', 'projects.archived': 'アーカイブ済み',
  'memory.text': '記憶する内容（秘密情報は書かないでください）', 'memory.empty': '記憶はまだありません。',
  'memoryScope.none': 'なし', 'memoryScope.agent': 'エージェント', 'memoryScope.project': 'プロジェクト',
  'mcp.name': 'MCP サーバー名', 'mcp.url': 'サーバー URL', 'mcp.envKeys': '環境変数名（カンマ区切り・値は保存しない）', 'mcp.empty': 'MCP サーバーはまだありません。',
  'mcp.enabled': '有効', 'mcp.disabled': '無効', 'mcp.note': '保存するのは設定だけで、接続確認はまだ行いません。',
  'agents.name': 'エージェント名', 'agents.role': '役割', 'agents.project': 'プロジェクト', 'agents.memoryScope': 'メモリ範囲', 'agents.empty': 'エージェントはまだありません。',
  'role.assistant': 'アシスタント', 'role.coder': 'コーディング', 'role.reviewer': 'レビュー', 'role.researcher': '調査', 'role.planner': '計画',
  'shortcut.newChat': '新しいチャット', 'shortcut.search': 'セッション検索', 'shortcut.stop': '実行を停止', 'shortcut.send': '送信', 'shortcut.sidebar': 'サイドバー切替',
};

type Key = keyof typeof ja;

const en: Record<Key, string> = {
  'app.title': 'DevMoter Agent', 'app.home': 'Back to HOME', 'app.homeUnset': 'HOME location not configured', 'app.mockEngine': 'Demo engine (no model)',
  'nav.chat': 'Chat', 'nav.agents': 'Agents', 'nav.tasks': 'Tasks', 'nav.automations': 'Automations', 'nav.memory': 'Memory',
  'nav.skills': 'Skills', 'nav.tools': 'Tools', 'nav.mcp': 'MCP', 'nav.projects': 'Projects', 'nav.models': 'Models',
  'nav.activity': 'Activity', 'nav.security': 'Security', 'nav.settings': 'Settings',
  'status.online': 'Engine connected', 'status.demo': 'Demo engine (no real engine)', 'status.offline': 'Engine offline', 'status.degraded': 'Engine auth error',
  'status.unknown': 'Status unknown (no server response)',
  'status.notConnected': 'Not connected', 'status.notConnectedBody': 'This screen is not connected to the engine yet. It is planned for a later phase.',
  'status.readOnly': 'Read-only', 'status.planned': 'Planned',
  'login.title': 'Sign in to DevMoter Agent', 'login.body': 'Enter the access-token value from the server data folder.', 'login.token': 'Access token', 'login.submit': 'Sign in', 'login.error': 'Token is not valid',
  'chat.new': 'New chat', 'chat.search': 'Search sessions', 'chat.empty': 'Send a message to start.', 'chat.noSessions': 'No sessions yet',
  'chat.placeholder': 'Message (Enter to send, Shift+Enter for newline)', 'chat.send': 'Send', 'chat.stop': 'Stop', 'chat.steer': 'Steer', 'chat.steerHelp': 'Send guidance to the running agent', 'chat.steerAccepted': 'Steering input accepted', 'chat.steerRejected': 'Steering input was not accepted', 'chat.fork': 'Branch', 'chat.rename': 'Rename', 'chat.delete': 'Delete', 'chat.deleteConfirm': 'Delete this session?',
  'chat.regenerate': 'Regenerate', 'chat.edit': 'Edit and resend', 'chat.copy': 'Copy', 'chat.attach': 'Attach file (engine does not support it)', 'chat.pause': 'Pause (engine does not support it)',
  'chat.mode': 'Mode', 'chat.model': 'Model', 'chat.reasoning': 'Reasoning', 'chat.reasoningDefault': 'Default', 'chat.reasoningUnsupported': 'This model has no reasoning options',
  'chat.tokens': 'Tokens', 'chat.cost': 'Est. cost', 'chat.costUnknown': 'No pricing', 'chat.context': 'Context', 'chat.contextUnknown': 'unknown',
  'chat.external': 'External AI', 'chat.externalBlocked': 'Sending to external AI is turned off in Settings',
  'chat.modelsError': 'The model list could not be loaded.', 'chat.modelUnavailable': 'No models are available.',
  'run.running': 'Running', 'run.waiting': 'Waiting for approval', 'run.stopping': 'Stopping', 'run.completed': 'Done', 'run.failed': 'Failed', 'run.cancelled': 'Stopped',
  'tool.running': 'running', 'tool.ok': 'done', 'tool.failed': 'failed', 'subagent': 'Sub-agent', 'reasoning.summary': 'Reasoning summary',
  'approval.title': 'Approval needed', 'approval.once': 'Allow once', 'approval.session': 'Allow for session', 'approval.always': 'Always allow', 'approval.deny': 'Deny', 'approval.byPolicy': 'Denied by policy',
  'clarify.title': 'Clarification needed', 'clarify.placeholder': 'Type an answer', 'clarify.submit': 'Answer', 'clarify.answered': 'Answered',
  'policy.violation': 'Stopped by policy',
  'mode.chat': 'Chat', 'mode.ask': 'Ask', 'mode.plan': 'Plan', 'mode.research': 'Research', 'mode.review': 'Review', 'mode.agent': 'Agent', 'mode.work': 'Work', 'mode.automation': 'Automation', 'mode.decide': 'Decide',
  'settings.theme': 'Theme', 'settings.system': 'System', 'settings.light': 'Light', 'settings.dark': 'Dark', 'settings.language': 'Language',
  'settings.privacy': 'Privacy', 'settings.externalAi': 'Allow sending prompts to external AI providers', 'settings.externalAiHelp': 'While off, prompts are never sent to non-local models.',
  'settings.telemetry': 'Telemetry: off (nothing is sent)', 'settings.defaultMode': 'Default mode', 'settings.signOut': 'Sign out', 'settings.shortcuts': 'Keyboard shortcuts',
  'models.current': 'Current default', 'models.local': 'Local', 'models.external': 'External', 'models.reasoning': 'Reasoning', 'models.none': 'No models available. Configure a provider in Hermes.',
  'tools.risk': 'Risk', 'tools.privileged': 'Needs Security Agent authorization', 'tools.products': 'DevMoter product adapters', 'tools.unknown': 'Unclassified (denied by default)',
  'security.agent': 'Security Agent', 'security.unavailable': 'Not connected: every privileged action is denied (fail closed)', 'security.available': 'Connected', 'security.modes': 'Mode policies', 'security.denials': 'Recent denials',
  'table.scrollHint': 'Scroll the table horizontally when needed.',
  'activity.empty': 'No activity yet',
  'tasks.empty': 'No active or recent tasks', 'tasks.run': 'Run', 'tasks.mode': 'Mode', 'tasks.status': 'Status', 'tasks.started': 'Started', 'tasks.tokens': 'Tokens', 'tasks.pending': 'Pending',
  'common.loading': 'Loading…', 'common.error': 'Error', 'common.retry': 'Retry', 'common.close': 'Close', 'common.save': 'Save', 'common.yes': 'Yes', 'common.no': 'No',
  'common.add': 'Add', 'common.delete': 'Delete',
  'projects.name': 'Project name', 'projects.path': 'Absolute workspace path', 'projects.empty': 'No projects yet.', 'projects.archived': 'Archived',
  'memory.text': 'What to remember (do not include secrets)', 'memory.empty': 'No memories yet.',
  'memoryScope.none': 'None', 'memoryScope.agent': 'Agent', 'memoryScope.project': 'Project',
  'mcp.name': 'MCP server name', 'mcp.url': 'Server URL', 'mcp.envKeys': 'Environment variable names (comma-separated, no values)', 'mcp.empty': 'No MCP servers yet.',
  'mcp.enabled': 'Enabled', 'mcp.disabled': 'Disabled', 'mcp.note': 'Only the configuration is stored; connection checks are not performed yet.',
  'agents.name': 'Agent name', 'agents.role': 'Role', 'agents.project': 'Project', 'agents.memoryScope': 'Memory scope', 'agents.empty': 'No agents yet.',
  'role.assistant': 'Assistant', 'role.coder': 'Coding', 'role.reviewer': 'Reviewer', 'role.researcher': 'Research', 'role.planner': 'Planner',
  'shortcut.newChat': 'New chat', 'shortcut.search': 'Search sessions', 'shortcut.stop': 'Stop run', 'shortcut.send': 'Send', 'shortcut.sidebar': 'Toggle sidebar',
};

const zhHans: Record<Key, string> = {
  'app.title': 'DevMoter Agent', 'app.home': '返回 HOME', 'app.homeUnset': '未设置 HOME 位置', 'app.mockEngine': '演示引擎（未连接模型）',
  'nav.chat': '对话', 'nav.agents': '智能体', 'nav.tasks': '任务', 'nav.automations': '自动化', 'nav.memory': '记忆',
  'nav.skills': '技能', 'nav.tools': '工具', 'nav.mcp': 'MCP', 'nav.projects': '项目', 'nav.models': '模型',
  'nav.activity': '活动', 'nav.security': '安全', 'nav.settings': '设置',
  'status.online': '引擎已连接', 'status.demo': '演示引擎（未连接真实引擎）', 'status.offline': '引擎未连接', 'status.degraded': '引擎认证错误',
  'status.unknown': '状态未知（服务器无响应）',
  'status.notConnected': '未连接', 'status.notConnectedBody': '此页面尚未连接到引擎，计划在后续阶段实现。',
  'status.readOnly': '只读', 'status.planned': '计划中',
  'login.title': '登录 DevMoter Agent', 'login.body': '请输入服务器数据文件夹中 access-token 的值。', 'login.token': '访问令牌', 'login.submit': '登录', 'login.error': '令牌无效',
  'chat.new': '新建对话', 'chat.search': '搜索会话', 'chat.empty': '发送消息开始对话。', 'chat.noSessions': '暂无会话',
  'chat.placeholder': '输入消息（Enter 发送，Shift+Enter 换行）', 'chat.send': '发送', 'chat.stop': '停止', 'chat.steer': '发送指示', 'chat.steerHelp': '向正在运行的智能体发送补充指示', 'chat.steerAccepted': '已接受补充指示', 'chat.steerRejected': '补充指示未被接受', 'chat.fork': '分支', 'chat.rename': '重命名', 'chat.delete': '删除', 'chat.deleteConfirm': '确定删除此会话吗？',
  'chat.regenerate': '重新生成', 'chat.edit': '编辑后重新发送', 'chat.copy': '复制', 'chat.attach': '添加文件（引擎暂不支持）', 'chat.pause': '暂停（引擎暂不支持）',
  'chat.mode': '模式', 'chat.model': '模型', 'chat.reasoning': '推理', 'chat.reasoningDefault': '默认', 'chat.reasoningUnsupported': '此模型不支持推理设置',
  'chat.tokens': 'Token', 'chat.cost': '预估成本', 'chat.costUnknown': '无价格信息', 'chat.context': '上下文', 'chat.contextUnknown': '未知',
  'chat.external': '外部 AI', 'chat.externalBlocked': '设置中已关闭向外部 AI 发送内容',
  'chat.modelsError': '无法获取模型列表。', 'chat.modelUnavailable': '没有可用的模型。',
  'run.running': '运行中', 'run.waiting': '等待审批', 'run.stopping': '停止中', 'run.completed': '已完成', 'run.failed': '失败', 'run.cancelled': '已停止',
  'tool.running': '运行中', 'tool.ok': '已完成', 'tool.failed': '失败', 'subagent': '子智能体', 'reasoning.summary': '推理摘要',
  'approval.title': '需要审批', 'approval.once': '仅本次允许', 'approval.session': '本会话内允许', 'approval.always': '始终允许', 'approval.deny': '拒绝', 'approval.byPolicy': '策略自动拒绝',
  'clarify.title': '需要确认', 'clarify.placeholder': '输入回答', 'clarify.submit': '回答', 'clarify.answered': '已回答',
  'policy.violation': '因违反策略而停止',
  'mode.chat': '对话', 'mode.ask': '提问', 'mode.plan': '计划', 'mode.research': '调研', 'mode.review': '审查', 'mode.agent': '智能体', 'mode.work': '工作', 'mode.automation': '自动化', 'mode.decide': '决策',
  'settings.theme': '主题', 'settings.system': '跟随系统', 'settings.light': '浅色', 'settings.dark': '深色', 'settings.language': '语言',
  'settings.privacy': '隐私', 'settings.externalAi': '允许向外部 AI 服务商发送内容', 'settings.externalAiHelp': '关闭期间，内容不会发送到非本地模型。',
  'settings.telemetry': '遥测：已关闭（不发送任何内容）', 'settings.defaultMode': '默认模式', 'settings.signOut': '退出登录', 'settings.shortcuts': '键盘快捷键',
  'models.current': '当前默认', 'models.local': '本地', 'models.external': '外部', 'models.reasoning': '推理', 'models.none': '没有可用的模型。请在 Hermes 中配置服务商。',
  'tools.risk': '风险', 'tools.privileged': '需要 Security Agent 授权', 'tools.products': 'DevMoter 产品适配器', 'tools.unknown': '未分类（默认拒绝）',
  'security.agent': 'Security Agent', 'security.unavailable': '未连接：所有特权操作均被拒绝（失效关闭）', 'security.available': '已连接', 'security.modes': '按模式的策略', 'security.denials': '最近的拒绝记录',
  'table.scrollHint': '表格可根据需要左右滚动。',
  'activity.empty': '暂无活动',
  'tasks.empty': '没有进行中或最近的任务', 'tasks.run': '运行', 'tasks.mode': '模式', 'tasks.status': '状态', 'tasks.started': '开始时间', 'tasks.tokens': 'Token', 'tasks.pending': '待处理',
  'common.loading': '加载中…', 'common.error': '错误', 'common.retry': '重试', 'common.close': '关闭', 'common.save': '保存', 'common.yes': '是', 'common.no': '否',
  'common.add': '添加', 'common.delete': '删除',
  'projects.name': '项目名称', 'projects.path': '工作区绝对路径', 'projects.empty': '暂无项目。', 'projects.archived': '已归档',
  'memory.text': '需要记住的内容（请勿包含机密信息）', 'memory.empty': '暂无记忆。',
  'memoryScope.none': '无', 'memoryScope.agent': '智能体', 'memoryScope.project': '项目',
  'mcp.name': 'MCP 服务器名称', 'mcp.url': '服务器 URL', 'mcp.envKeys': '环境变量名（逗号分隔，不保存值）', 'mcp.empty': '暂无 MCP 服务器。',
  'mcp.enabled': '已启用', 'mcp.disabled': '已禁用', 'mcp.note': '仅保存配置；尚未进行连接检查。',
  'agents.name': '智能体名称', 'agents.role': '角色', 'agents.project': '项目', 'agents.memoryScope': '记忆范围', 'agents.empty': '暂无智能体。',
  'role.assistant': '助手', 'role.coder': '编程', 'role.reviewer': '审查', 'role.researcher': '调研', 'role.planner': '规划',
  'shortcut.newChat': '新建对话', 'shortcut.search': '搜索会话', 'shortcut.stop': '停止运行', 'shortcut.send': '发送', 'shortcut.sidebar': '切换侧边栏',
};

const zhHant: Record<Key, string> = {
  'app.title': 'DevMoter Agent', 'app.home': '返回 HOME', 'app.homeUnset': '未設定 HOME 位置', 'app.mockEngine': '演示引擎（未連線模型）',
  'nav.chat': '對話', 'nav.agents': '智慧體', 'nav.tasks': '任務', 'nav.automations': '自動化',
  'nav.memory': '記憶', 'nav.skills': '技能', 'nav.tools': '工具', 'nav.mcp': 'MCP',
  'nav.projects': '專案', 'nav.models': '模型', 'nav.activity': '活動', 'nav.security': '安全',
  'nav.settings': '設定', 'status.online': '引擎已連線', 'status.demo': '演示引擎（未連線真實引擎）', 'status.offline': '引擎未連線',
  'status.degraded': '引擎認證錯誤', 'status.unknown': '狀態未知（伺服器無響應）', 'status.notConnected': '未連線', 'status.notConnectedBody': '此頁面尚未連線到引擎，計劃在後續階段實現。',
  'status.readOnly': '只讀', 'status.planned': '計劃中', 'login.title': '登入 DevMoter Agent', 'login.body': '請輸入伺服器資料資料夾中 access-token 的值。',
  'login.token': '訪問令牌', 'login.submit': '登入', 'login.error': '令牌無效', 'chat.new': '新建對話',
  'chat.search': '搜尋會話', 'chat.empty': '傳送訊息開始對話。', 'chat.noSessions': '暫無會話', 'chat.placeholder': '輸入訊息（Enter 傳送，Shift+Enter 換行）',
  'chat.send': '傳送', 'chat.stop': '停止', 'chat.steer': '傳送指示', 'chat.steerHelp': '向正在執行的智慧體傳送補充指示',
  'chat.steerAccepted': '已接受補充指示', 'chat.steerRejected': '補充指示未被接受', 'chat.fork': '分支', 'chat.rename': '重新命名',
  'chat.delete': '刪除', 'chat.deleteConfirm': '確定刪除此會話嗎？', 'chat.regenerate': '重新生成', 'chat.edit': '編輯後重新發送',
  'chat.copy': '複製', 'chat.attach': '新增檔案（引擎暫不支援）', 'chat.pause': '暫停（引擎暫不支援）', 'chat.mode': '模式',
  'chat.model': '模型', 'chat.reasoning': '推理', 'chat.reasoningDefault': '預設', 'chat.reasoningUnsupported': '此模型不支援推理設定',
  'chat.tokens': 'Token', 'chat.cost': '預估成本', 'chat.costUnknown': '無價格資訊', 'chat.context': '上下文',
  'chat.contextUnknown': '未知', 'chat.external': '外部 AI', 'chat.externalBlocked': '設定中已關閉向外部 AI 傳送內容', 'chat.modelsError': '無法獲取模型列表。',
  'chat.modelUnavailable': '沒有可用的模型。', 'run.running': '執行中', 'run.waiting': '等待審批', 'run.stopping': '停止中',
  'run.completed': '已完成', 'run.failed': '失敗', 'run.cancelled': '已停止', 'tool.running': '執行中',
  'tool.ok': '已完成', 'tool.failed': '失敗', 'subagent': '子智慧體', 'reasoning.summary': '推理摘要',
  'approval.title': '需要審批', 'approval.once': '僅本次允許', 'approval.session': '本會話內允許', 'approval.always': '始終允許',
  'approval.deny': '拒絕', 'approval.byPolicy': '策略自動拒絕', 'clarify.title': '需要確認', 'clarify.placeholder': '輸入回答',
  'clarify.submit': '回答', 'clarify.answered': '已回答', 'policy.violation': '因違反策略而停止', 'mode.chat': '對話',
  'mode.ask': '提問', 'mode.plan': '計劃', 'mode.research': '調研', 'mode.review': '審查',
  'mode.agent': '智慧體', 'mode.work': '工作', 'mode.automation': '自動化', 'mode.decide': '決策',
  'settings.theme': '主題', 'settings.system': '跟隨系統', 'settings.light': '淺色', 'settings.dark': '深色',
  'settings.language': '語言', 'settings.privacy': '隱私', 'settings.externalAi': '允許向外部 AI 服務商傳送內容', 'settings.externalAiHelp': '關閉期間，內容不會發送到非本地模型。',
  'settings.telemetry': '遙測：已關閉（不傳送任何內容）', 'settings.defaultMode': '預設模式', 'settings.signOut': '退出登入', 'settings.shortcuts': '鍵盤快捷鍵',
  'models.current': '當前預設', 'models.local': '本地', 'models.external': '外部', 'models.reasoning': '推理',
  'models.none': '沒有可用的模型。請在 Hermes 中配置服務商。', 'tools.risk': '風險', 'tools.privileged': '需要 Security Agent 授權', 'tools.products': 'DevMoter 產品介面卡',
  'tools.unknown': '未分類（預設拒絕）', 'security.agent': 'Security Agent', 'security.unavailable': '未連線：所有特權操作均被拒絕（失效關閉）', 'security.available': '已連線',
  'security.modes': '按模式的策略', 'security.denials': '最近的拒絕記錄', 'table.scrollHint': '表格可根據需要左右滾動。', 'activity.empty': '暫無活動',
  'tasks.empty': '沒有進行中或最近的任務', 'tasks.run': '執行', 'tasks.mode': '模式', 'tasks.status': '狀態',
  'tasks.started': '開始時間', 'tasks.tokens': 'Token', 'tasks.pending': '待處理', 'common.loading': '載入中…',
  'common.error': '錯誤', 'common.retry': '重試', 'common.close': '關閉', 'common.save': '儲存',
  'common.yes': '是', 'common.no': '否', 'common.add': '新增', 'common.delete': '刪除',
  'projects.name': '專案名稱', 'projects.path': '工作區絕對路徑', 'projects.empty': '暫無專案。', 'projects.archived': '已歸檔',
  'memory.text': '需要記住的內容（請勿包含機密資訊）', 'memory.empty': '暫無記憶。', 'memoryScope.none': '無', 'memoryScope.agent': '智慧體',
  'memoryScope.project': '專案', 'mcp.name': 'MCP 伺服器名稱', 'mcp.url': '伺服器 URL', 'mcp.envKeys': '環境變數名（逗號分隔，不儲存值）',
  'mcp.empty': '暫無 MCP 伺服器。', 'mcp.enabled': '已啟用', 'mcp.disabled': '已停用', 'mcp.note': '僅儲存配置；尚未進行連線檢查。',
  'agents.name': '智慧體名稱', 'agents.role': '角色', 'agents.project': '專案', 'agents.memoryScope': '記憶範圍',
  'agents.empty': '暫無智慧體。', 'role.assistant': '助手', 'role.coder': '程式設計', 'role.reviewer': '審查',
  'role.researcher': '調研', 'role.planner': '規劃', 'shortcut.newChat': '新建對話', 'shortcut.search': '搜尋會話',
  'shortcut.stop': '停止執行', 'shortcut.send': '傳送', 'shortcut.sidebar': '切換側邊欄',
};

export const DICTS: Record<Lang, Record<Key, string>> = { ja, en, 'zh-Hans': zhHans, 'zh-Hant': zhHant };
export type TKey = Key;
export type T = (key: Key) => string;

const HOME_PREFERENCES_KEY = 'devmoter-home:preferences';

function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** Own choice first, then the language chosen in HOME (same origin), then Japanese. */
export function detectLang(): Lang {
  const saved = localStorage.getItem('devmoter.lang');
  if (isLang(saved)) return saved;
  try {
    const home = JSON.parse(localStorage.getItem(HOME_PREFERENCES_KEY) ?? 'null') as { locale?: unknown } | null;
    if (isLang(home?.locale)) return home.locale;
  } catch {
    // Unreadable HOME preferences are ignored.
  }
  return 'ja';
}

export const I18nContext = createContext<{ lang: Lang; t: T; setLang: (l: Lang) => void }>({
  lang: 'ja', t: (k) => ja[k], setLang: () => {},
});
export const useI18n = () => useContext(I18nContext);
