/**
 * 个股雷达 / Stock Radar — Client half.
 *
 * Registers a sidebar panel icon plus the matching main panel. All data comes
 * from the package's Host half over the loopback JSON API; nothing here talks
 * to a market data vendor directly.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-stock-watch',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'stock-watch'

    const ZH = {
      'nav.label': '个股雷达',
      'app.title': '个股雷达',
      'app.countSuffix': ' 只自选',
      'app.autoScan': '自动扫描',
      'app.every': '每',
      'app.scanPairs': '持有 {hold} 分 · 自选 {watch} 分',
      'app.manualOnly': '手动扫描',
      'app.lastScan': '上次扫描',
      'app.never': '尚未扫描',
      'app.scanning': '扫描中…',
      'app.loading': '加载中…',
      'quote.preopen': '未开盘',
      'quote.suspended': '停牌',
      'kind.astock': 'A股',
      'kind.etf': 'ETF',
      'kind.hk': '港股',
      'kind.us': '美股',
      'detail.hkNoConcept': '港股暂无概念板块数据，建议以技术面与恒生科技指数为准。',
      'detail.usNoConcept': '美股暂无概念板块数据，建议以技术面与纳斯达克指数为准。',
      'sources.title': '数据源',
      'sources.primary': '主源',
      'sources.setPrimary': '设为主源',
      'sources.test': '测试',
      'sources.testing': '测试中…',
      'sources.ok': '正常',
      'sources.fail': '失败',
      'sources.never': '未使用',
      'sources.needOne': '至少启用一个数据源',
      'import.title': '添加 / 导入',
      'import.tab.text': '文本',
      'import.tab.image': '图片',
      'import.tab.json': 'JSON',
      'import.textPlaceholder': '每行一个代码或名称，也支持逗号/空格分隔\n例如：600519, 588200, 09988, AAPL, NVDA',
      'import.imageHint': '拖入或选择截图（PNG/JPG/WebP），自动识别其中代码',
      'import.jsonHint': '选择 WorkBuddy 的「自选股列表.json」或本插件导出的 JSON',
      'import.parse': '解析',
      'import.parsing': '识别中…',
      'import.apply': '导入所选',
      'import.applying': '导入中…',
      'import.export': '导出 JSON',
      'import.status.new': '新增',
      'import.status.exists': '已存在',
      'import.status.duplicate': '重复',
      'import.status.invalid': '未匹配',
      'import.empty': '没有可导入的标的',
      'import.summary.new': '新增',
      'import.summary.exists': '已存在',
      'import.summary.duplicate': '重复',
      'import.summary.invalid': '未匹配',
      'import.chooseFile': '选择文件',
      'import.done': '已导入',
      'import.quickAdd': '快速添加单只',
      'import.visionOk': '视觉桥可用，将自动识别截图',
      'import.visionMissing': '未检测到视觉桥（modlens），图片识别不可用；可用文本/JSON 导入',
      'import.tab.em': '东财',
      'import.tab.trash': '回收站',
      'em.hint': '也可手动粘贴 Cookie（含 ut 与 ct）；Cookie 只保存在本机。',
      'em.browserLogin': '扫码 / 浏览器登录',
      'em.browserHint': '点击后打开本机浏览器中的东财自选页，用东财 App 扫码登录；登录完成后插件自动复用该浏览器的登录态读取自选与持仓，无需复制 Cookie。',
      'em.waiting': '等待扫码登录…',
      'em.browserReady': '已登录浏览器会话，已读取账号数据',
      'em.closeBrowser': '关闭浏览器',
      'em.orCookie': '或手动粘贴 Cookie',
      'em.cookiePlaceholder': '粘贴 Cookie，例如 ut=xxx; ct=yyy',
      'em.cookieHint': '自选可稳定读取；持仓取决于东财是否开放该接口。',
      'em.cookieRequired': '请先粘贴 Cookie',
      'em.link': '关联账号',
      'em.linked': '已关联',
      'em.linkedAt': '关联于 {time}',
      'em.reload': '刷新列表',
      'em.unlink': '解除关联',
      'em.self': '自选',
      'em.positions': '持仓',
      'em.selectAll': '全选',
      'em.unselectAll': '取消全选',
      'em.selected': '已选 {n}',
      'em.addSelected': '添加所选',
      'em.added': '已添加',
      'em.skipped': '跳过',
      'em.failed': '失败',
      'em.shares': '持仓 {n}',
      'em.cost': '成本 {p}',
      'em.emptySelf': '账号自选为空',
      'em.emptyPositions': '未读取到持仓：东财网页版未开放持仓接口时属正常，可改用文本粘贴导入',
      'em.noneSelected': '请先勾选要添加的股票',
      'trash.empty': '回收站是空的',
      'trash.restore': '恢复所选',
      'trash.restoring': '恢复中…',
      'trash.clear': '清空回收站',
      'trash.clearConfirm': '确认清空',
      'trash.cleared': '回收站已清空',
      'trash.deletedAt': '删除于',
      'notice.toTrash': '已移入回收站',
  'notice.removed': '已移除 {name}',
  'notice.undone': '已恢复到自选列表',
      'notice.restored': '已恢复',
      'push.title': '推送',
      'push.enabled': '启用推送',
      'push.channel.dingtalk': '钉钉',
      'push.channel.wecom': '企微',
      'push.channel.webhook': '自定义',
      'push.webhook': 'Webhook 地址',
      'push.secret': '加签密钥（可选）',
      'push.secretSet': '密钥已设置，留空不修改',
      'push.test': '发送测试',
      'push.testing': '发送中…',
      'push.ok': '推送成功',
      'push.fail': '推送失败',
      'push.log': '最近推送',
      'push.needEnable': '请先启用推送',
      'push.channel.feishu': '飞书',
      'push.channel.bark': 'Bark',
      'push.channel.serverchan': 'Server酱',
      'push.channel.pushplus': 'PushPlus',
      'push.channel.telegram': 'Telegram',
      'push.feishuSecret': '飞书签名密钥（可选）',
      'push.barkEndpoint': 'Bark 服务地址',
      'push.barkKey': 'Bark Key',
      'push.serverKey': 'Server酱 SendKey',
      'push.pushplusToken': 'PushPlus Token',
      'push.botToken': '机器人 Token',
      'push.chatId': 'Chat ID',
      'push.savedKeep': '已保存，留空不修改',
      'push.verified': '已验证',
      'push.notTested': '已保存，未测试',
      'push.notConfigured': '未配置',
      'push.statusTitle': '通道状态',
      'push.verifiedList': '已验证通道',
      'push.savedList': '已保存通道',
      'push.verifiedAt': '测试通过时间',
      'push.lastError': '最近一次测试失败',
      'push.needTest': '测试通过后，定时任务才能选择该通道。',
      'push.hint.dingtalk': '钉钉群机器人 Webhook；配置加签密钥后自动签名。',
      'push.hint.wecom': '企业微信群机器人 Webhook 地址。',
      'push.hint.feishu': '飞书自定义机器人 Webhook；开启签名校验时填写密钥。',
      'push.hint.bark': 'Bark App 的推送地址与 Key，例如 https://api.day.app/你的Key。',
      'push.hint.serverchan': 'Server酱的 SendKey。',
      'push.hint.pushplus': 'PushPlus 的 token，消息以 markdown 发送。',
      'push.hint.telegram': 'Telegram Bot Token 与接收消息的 Chat ID。',
      'push.hint.webhook': '任意 HTTP 接口，POST JSON {source,title,text,at}。',
      'task.base': '基本信息',
      'task.schedule': '触发时间',
      'task.scheduleMode': '设置方式',
      'task.mode.cron': 'cron 表达式',
      'task.mode.interval': '间隔执行',
      'task.mode.times': '每日时点',
      'task.dayScope': '执行日',
      'task.days.all': '自然日',
      'task.days.weekday': '仅工作日',
      'task.days.trading': '仅交易日',
      'task.dayScopeHint': '交易日按 A 股/港股休市日历判断，任一市场开市即执行。',
      'task.interval': '时间窗口',
      'task.every': '每',
      'task.minutes': '分钟',
      'task.intervalHint': '在窗口内按间隔触发，窗口外不执行。',
      'task.times': '执行时点',
      'task.timesHint': '用逗号分隔的 HH:MM，例如 09:40,10:30,13:10,14:30,15:40。',
      'task.timesRequired': '请至少填写一个合法的 HH:MM 时点',
      'task.everyRequired': '间隔分钟数需大于 0',
      'task.ruleTemplate': '规则模板',
      'task.ruleTemplatePick': '选择规则模板…',
      'task.ruleTemplateHint': '套用模板会覆盖阈值与时点参数。',
      'task.llm': '大模型',
      'task.provider': '模型服务商',
      'task.providerPick': '选择服务商…',
      'task.model': '模型',
      'task.modelPick': '选择模型…',
      'task.loading': '加载中…',
      'task.llmUnavailable': '当前环境未提供大模型服务',
      'task.promptTemplate': '提示词模板',
      'task.promptCustom': '自定义提示词',
      'task.custom': '自定义',
      'task.system': '系统提示词',
      'task.systemHint': '可留空，默认使用模板中的系统设定。',
      'task.prompt': '用户提示词',
      'task.promptHint': '支持 {{stocks}} {{indices}} {{breadth}} {{regime}} {{news}} {{memory}} 等占位符。',
      'task.promptVars': '占位符：{{date}} {{weekday}} {{time}} {{regime}} {{indices}} {{breadth}} {{stocks}} {{news}} {{fundflow}} {{chip}} {{signals}} {{memory}}',
      'task.tplSave': '另存为模板',
      'task.tplName': '模板名称',
      'task.tplNameRequired': '请填写模板名称',
      'task.promptRequired': '提示词不能为空',
      'task.tplSaved': '模板已保存',
      'task.tplDeleted': '模板已删除',
      'task.tplDelete': '删除模板',
      'task.savedFromTask': '从任务编辑器保存',
      'task.notifyChannel': '通知通道',
      'task.notifyFollow': '跟随全局推送设置',
      'task.notifyHint': '只列出测试通过的通道；选择「跟随全局」则使用设置里的全局通道。',
      'task.channelUnverified': '该通道未通过测试，请先在设置里测试通过',
      'task.pickVerified': '请选择已验证通道',
      'task.globalUnverified': '全局通道未验证',
      'task.fileHint': '文件输出会同时生成 markdown 与深色 HTML 报告。',
      'task.pipeline': '编排流水线',
      'task.pipelineHint': '按「获取数据 → 分析数据 → 汇总输出」固定三段执行，规则命中会覆盖动作。',
      'task.collect': '获取数据',
      'task.auto': '自动',
      'task.autoBlocks': '自动补全',
      'task.baseData': '基础数据',
      'task.depsHint': '会按所选规则与提示词自动勾选所需数据，避免缺数据导致判断偏差。',
      'task.analyze': '分析数据',
      'task.analyzeMode.rule': '仅规则',
      'task.analyzeMode.agent': '仅智能体',
      'task.analyzeMode.both': '规则 + 智能体',
  'task.analyzeMode.multi': '多角色',
  'task.multiRoles': '参与角色',
  'task.multiRolesHint': '各角色并行分析后由汇总模型给出结构化结论。',
          'task.multiPreset': '分析深度',
          'task.multiPresetHint': '深度档位越高，角色输出上限与超时越宽；也可在下方手改预算与超时。默认深度，准确优先。',
          'task.multiPreset.fast': '快速',
          'task.multiPreset.balanced': '均衡',
          'task.multiPreset.deep': '深度',
  'task.multiHint': '规则模式不调用模型；多角色模式每次运行调用 N+1 次模型（N 个角色 + 1 次汇总）。默认深度档：角色最多 3000 tokens、150 秒，输出被截断会自动放宽重试。',
  'task.tokens': 'tokens',
  'task.seconds': '秒',
      'task.analyzeHint': '智能体只对已采集的数据做推理，不自行取数。',
      'task.ruleSet': '规则集',
      'task.agent': '智能体',
      'task.outputTemplate': '输出模板',
      'task.htmlOutput': '同时生成 HTML 报告',
      'task.templateFollow': '跟随主模板',
      'task.outputTemplateHint': '可为每种输出方式单独指定模板，留空则跟随主模板。',
      'task.outputTemplatePick': '该输出的模板',
      'task.nameHint': '任务名称会出现在推送标题和报告文件名里。',
      'catalog.rules': '盯盘规则',
      'catalog.agents': '智能体',
      'catalog.outputs': '输出模板',
      'catalog.new': '新建',
      'catalog.empty': '还没有内容，点「新建」或「AI 生成」',
      'catalog.builtin': '内置',
      'catalog.custom': '副本',
      'catalog.aiGen': 'AI 生成',
      'catalog.aiHint': '描述你的需求，由大模型生成草稿；保存前可继续修改。',
      'catalog.aiPlaceholder': '例如：只盯港股，跌破 20 日均线或放量 2 倍才提醒，结论尽量简短',
      'catalog.generate': '生成草稿',
      'catalog.generating': '生成中…',
      'catalog.aiDone': '草稿已生成，检查后保存',
      'catalog.save': '保存',
      'catalog.saving': '保存中…',
      'catalog.cancel': '取消',
      'catalog.delete': '删除',
      'catalog.confirmDelete': '确认删除？',
      'catalog.confirm': '确认',
      'catalog.test': '测试',
      'catalog.preview': '预览',
      'catalog.testResult': '测试结果',
      'catalog.saved': '已保存',
      'catalog.deleted': '已删除',
      'catalog.name': '名称',
      'catalog.nameRequired': '请填写名称',
      'catalog.desc': '说明',
      'catalog.enabled': '启用',
      'catalog.ruleData': '需要数据',
      'catalog.ruleDataHint': '任务选用该规则集时会自动采集这里勾选的数据块。',
      'catalog.promptData': '该提示词需要的数据',
      'catalog.up': '上移',
      'catalog.down': '下移',
      'catalog.remove': '移除',
      'catalog.addRule': '添加规则',
      'catalog.provider': '服务商',
      'catalog.model': '模型',
      'catalog.temp': '温度',
      'catalog.maxTokens': '最大输出',
      'catalog.system': '系统提示词',
      'catalog.prompt': '用户提示词',
      'catalog.vars': '可用变量',
      'catalog.format': '格式',
      'catalog.taskTypes': '适用任务',
      'catalog.taskTypesHint': '不选表示通用；选了以后只有这些任务类型能选到该模板',
      'catalog.taskTypesAll': '全部任务',
      'catalog.text': '纯文本',
      'catalog.sections': '输出章节',
      'catalog.stocks': '标的数',
      'tab.watchlist': '自选',
      'tab.agents': '智能体',
      'tab.tasks': '任务',
      'tab.anomaly': '异动',
      'tab.picks': '选股',
      'tab.review': '复盘',
      'tab.settings': '设置',
      'tab.traders': '交易员',
      'trader.title': '虚拟交易员',
      'trader.new': '新建交易员',
      'trader.empty': '还没有交易员',
      'trader.emptyHint': '创建一位交易员，配置模型、市场与频率，盘中会自动运行',
      'trader.selectHint': '选择左侧交易员查看详情',
      'trader.edit': '编辑',
      'trader.run': '立即运行',
      'trader.running': '运行中…',
      'trader.runningBusy': '正在运行，模型思考可能需要数十秒…',
      'trader.enable': '启用',
      'trader.disable': '暂停',
      'trader.reset': '重置账户',
      'trader.delete': '删除',
      'trader.confirmDelete': '删除交易员「{name}」及其全部记录？',
      'trader.confirmReset': '重置将清空持仓、成交与运行历史，恢复初始资金？',
      'trader.confirm': '确认',
      'trader.cancel': '取消',
      'trader.saved': '已保存',
      'trader.deleted': '已删除',
      'trader.resetDone': '已重置',
      'trader.runDone': '本次运行完成',
      'trader.runFailed': '运行失败',
      'trader.noModel': '跟随全局默认',
      'trader.never': '尚未运行',
      'trader.autoEvery': '每 {n} 分钟',
      'trader.enabled': '运行中',
      'trader.paused': '已暂停',
      'trader.marketLabel': '市场范围',
      'trader.market.main': 'A 股主板',
      'trader.market.gem': '创业板',
      'trader.market.star': '科创板',
      'trader.positionsCount': '持仓 {n} 只',
      'trader.ordersCount': '条件单 {n} 条',
      'trader.returnLabel': '累计收益',
      'trader.lastRunLabel': '最近运行',
      'trader.noActive': '交易时段内自动运行',
      'trader.editorNew': '新建交易员',
      'trader.editorEdit': '编辑交易员',
      'trader.name': '名称',
      'trader.namePh': '例如：趋势猎手',
      'trader.nameRequired': '请填写交易员名称',
      'trader.model': '模型',
      'trader.provider': '服务商',
      'trader.modelDefault': '使用该服务商默认模型',
      'trader.modelUnavailable': '未检测到可用的大模型服务，仍可先保存配置',
      'trader.prompt': '附加指令（系统提示词）',
      'trader.promptPh': '可选：补充交易风格、偏好或约束',
      'trader.principles': '交易原则',
      'trader.principlesHint': '模型可在运行后总结经验并更新原则，每次修改都会保留历史',
      'trader.principlesDefaultPh': '留空使用默认交易原则',
      'trader.initialCapital': '初始资金（元）',
      'trader.intervalMin': '运行间隔（分钟）',
      'trader.intervalHint': '交易时段内每隔多少分钟自动运行一次',
      'trader.marketsHint': '仅在这些板块内自动选股，自选列表不参与',
      'trader.maxPositions': '最多持仓（只）',
      'trader.positionPct': '单票仓位上限（%）',
      'trader.pickLimit': '每轮候选数',
      'trader.enabledField': '启用自动运行',
      'trader.capitalLocked': '账户已有交易记录，如需修改初始资金请先重置账户',
      'trader.save': '保存',
      'trader.saving': '保存中…',
      'trader.stats.equity': '总资产',
      'trader.stats.return': '累计收益',
      'trader.stats.realized': '已实现盈亏',
      'trader.stats.unrealized': '浮动盈亏',
      'trader.stats.winRate': '胜率',
      'trader.stats.drawdown': '最大回撤',
      'trader.stats.trades': '成交笔数',
      'trader.stats.fees': '累计费用',
      'trader.stats.cash': '现金',
      'trader.stats.positions': '持仓',
      'trader.stats.orders': '待触发条件单',
      'trader.section.overview': '概览',
      'trader.section.positions': '持仓',
      'trader.section.orders': '条件单',
      'trader.section.trades': '成交记录',
      'trader.section.runs': '运行历史',
      'trader.section.principles': '交易原则',
      'trader.equityChart': '净值曲线',
      'trader.equityEmpty': '暂无净值数据',
      'trader.positionsEmpty': '当前空仓',
      'trader.pos.name': '名称',
      'trader.pos.code': '代码',
      'trader.pos.qty': '数量',
      'trader.pos.avgCost': '成本',
      'trader.pos.price': '现价',
      'trader.pos.value': '市值',
      'trader.pos.pnl': '盈亏',
      'trader.pos.today': '今日买入',
      'trader.ordersEmpty': '暂无条件单',
      'trader.ordersHint': '条件单在价格触发时自动成交，仍遵守 T+1、涨跌停与资金规则',
      'trader.order.code': '代码',
      'trader.order.side': '方向',
      'trader.order.trigger': '触发',
      'trader.order.price': '触发价',
      'trader.order.qty': '数量',
      'trader.order.reason': '备注',
      'trader.order.add': '添加条件单',
      'trader.order.cancel': '撤单',
      'trader.order.buy': '买入',
      'trader.order.sell': '卖出',
      'trader.order.lte': '价格 ≤',
      'trader.order.gte': '价格 ≥',
      'trader.order.codeInvalid': '请输入 6 位股票代码',
      'trader.order.priceInvalid': '触发价无效',
      'trader.order.qtyInvalid': '数量须为 100 股的整数倍',
      'trader.order.status.open': '待触发',
      'trader.order.status.filled': '已成交',
      'trader.order.status.cancelled': '已撤销',
      'trader.order.status.rejected': '已拒绝',
      'trader.order.status.label': '状态',
      'trader.tradesEmpty': '暂无成交',
      'trader.trades.time': '时间',
      'trader.trades.side': '方向',
      'trader.trades.price': '成交价',
      'trader.trades.reason': '理由',
      'trader.trades.source': '来源',
      'trader.trades.pnl': '实现盈亏',
      'trader.trades.source.llm': '模型',
      'trader.trades.source.conditional': '条件单',
      'trader.runsEmpty': '暂无运行记录',
      'trader.runs.trigger': '触发',
      'trader.runs.status': '状态',
      'trader.runs.ms': '耗时',
      'trader.runs.candidates': '候选',
      'trader.runs.trades': '成交',
      'trader.runs.rejected': '被拒委托',
      'trader.runs.orders': '新增条件单',
      'trader.runs.output': '模型输出',
      'trader.runs.prompt': '提示词',
      'trader.runs.analysis': '分析',
      'trader.runs.error': '错误',
      'trader.runs.warnings': '数据提示',
      'trader.runs.model': '模型',
      'trader.runs.equity': '总资产变化',
      'trader.runs.trigger.manual': '手动触发',
      'trader.runs.trigger.auto': '自动触发',
      'trader.status.ok': '成功',
      'trader.status.error': '失败',
      'trader.principlesCurrent': '当前原则',
      'trader.principlesHistory': '历史版本',
      'trader.principlesEmpty': '暂无历史版本',
      'trader.loading': '加载中…',
      'trader.failed': '操作失败',
    'tab.quality': '质量',
    'quality.tab.backtest': '回测',
    'quality.tab.prompt': '提示词版本',
    'quality.tab.ledger': '决策账本',
    'quality.tab.cost': '模型成本',
    'quality.backtest': '规则集回测',
    'quality.backtestHint': '用自选池历史日 K 回放规则集，信号次日开盘成交，双边成本 0.2%。',
    'quality.days': '近 {n} 个交易日',
    'quality.runBacktest': '运行回测',
    'quality.compare': '回测 vs 实盘',
    'quality.running': '计算中…',
    'quality.loading': '加载中…',
    'quality.reload': '刷新',
    'quality.backtestEmpty': '选择规则集和区间后运行回测。',
    'quality.meta': '{ruleSet} · 版本 {version} · {days} 个交易日 · {events} 次信号',
    'quality.totalReturn': '累计收益',
    'quality.maxDrawdown': '最大回撤',
    'quality.volatility': '年化波动',
    'quality.trades': '成交次数',
    'quality.byWindow': '按持有周期',
    'quality.window': '周期',
    'quality.judged': '判定',
    'quality.hitRate': '胜率',
    'quality.avgExcess': '平均超额',
    'quality.coverage': '以下规则需要实时数据，回测未计入：{list}',
    'quality.live': '实盘跟踪',
    'quality.liveMeta': '近 120 天 {runs} 次运行、{judged} 条判定、T+1 胜率 {rate}%',
    'quality.sampleMeta': '样本外（选股批次）：{batches} 个批次，T+5 胜率 {rate}%',
    'quality.prompt': '提示词版本效果',
    'quality.promptHint': '按提示词内容哈希聚合审计分与实盘命中率，可保留或回滚到任一版本。',
    'quality.promptEmpty': '加载中…',
    'quality.promptNoVersions': '还没有可比较的提示词版本，先在智能体里保存或让任务跑几次。',
    'quality.version': '版本',
    'quality.score': '审计分',
    'quality.runs': '运行',
    'quality.source': '来源',
    'quality.actions': '操作',
    'quality.keep': '保留',
    'quality.rollback': '回滚',
    'quality.kept': '已标记 {name} 的版本为保留：',
    'quality.rollbackConfirm': '把 {name} 回滚到 {version}？当前提示词会被覆盖，历史记录保留。',
    'quality.rolledBack': '已回滚到 {version}',
    'quality.ledger': '决策账本',
    'quality.ledgerHint': '把任务结论、选股批次与交易日志合成周/月汇总。',
    'quality.export': '导出 CSV',
    'quality.exported': '已导出 CSV',
    'quality.ledgerEmpty': '加载中…',
    'quality.byMonth': '按月',
    'quality.byWeek': '按周',
    'quality.bucket': '周期',
    'quality.decisions': '结论',
    'quality.turnover': '成交额',
    'quality.pickRate': '样本命中率',
    'quality.cost': '模型成本',
    'quality.costHint': '记录每次模型调用的 token、耗时与估算费用，超过月度预算时推送提醒。',
    'quality.costEmpty': '加载中…',
    'quality.monthCalls': '本月调用',
    'quality.monthTokens': '本月 token',
    'quality.monthCost': '估算费用',
    'quality.monthBudget': '月度预算',
    'quality.noBudget': '未设置',
    'quality.budgetLabel': '月度预算（元）',
    'quality.saveBudget': '保存预算',
    'quality.saving': '保存中…',
    'quality.budgetInvalid': '预算需要是不小于 0 的数字',
    'quality.budgetSaved': '预算已保存',
    'quality.overBudget': '已超预算',
    'quality.byModel': '按模型',
    'quality.model': '模型',
    'quality.calls': '调用',
    'quality.inputTokens': '输入 token',
    'quality.outputTokens': '输出 token',
    'quality.costNoCalls': '本月还没有模型调用。',
    'quality.recentCalls': '最近调用',
    'quality.callOk': '成功',
    'quality.callFailed': '失败',
      'pick.sub.screen': '手工筛选',
      'pick.sub.batches': '批次结果',
          'pick.sub.rules': '选股规则',
      'pick.sub.score': '成绩盘点',
      'pick.rulesHint': '只有启用的规则会出现在筛选页，自动批次也只跑启用的规则',
      'pick.newRule': '新建规则',
      'pick.ruleName': '规则名称',
      'pick.ruleDesc': '一句话说明',
      'pick.ruleDays': '持有天数',
      'pick.ruleWindow': '评分窗口',
      'pick.ruleGates': '硬性门槛',
      'pick.ruleWeights': '因子权重',
      'pick.ruleInvert': '反转因子',
      'pick.ruleAmount': '成交额下限',
      'pick.ruleAmplitude': '振幅',
      'pick.ruleSectorTop': '只看热门板块数',
      'pick.ruleSectorHeat': '板块热度下限',
      'pick.ruleResonance': '热门概念共振数',
      'pick.rulePb': 'PB 上限',
      'pick.ruleMa20': '需站上 MA20',
      'pick.ruleNet3': '近 3 日主力净流入',
      'pick.ruleProfit': '市盈率为正',
      'pick.ruleConcept': '必须属于热门概念',
      'pick.ruleSave': '保存为新版本',
      'pick.ruleSaved': '已保存',
      'pick.ruleSame': '内容没有变化，未产生新版本',
      'pick.ruleHistory': '历史版本',
      'pick.ruleRestore': '恢复',
      'pick.ruleRestored': '已回滚，生成',
      'pick.ruleEnabled': '已启用',
      'pick.ruleDisabled': '已停用',
      'pick.ruleMin': '下限',
      'pick.ruleMax': '上限',
      'pick.ruleEmpty': '还没有规则',
      'pick.ruleEmptyHint': '新建一条规则，或先去恢复已停用的规则',
      'pick.ruleVersion': '版本',
      'pick.trend': '趋势',
      'pick.volume': '量价',
      'pick.capital': '资金',
      'pick.ruleCurrent': '当前',
      'pick.ruleEnable': '启用',
      'pick.ruleDeleteHint': '停用后不再参与筛选，历史批次仍保留其版本号',
      'pick.ruleDelete': '删除规则',
      'pick.ruleDeleteConfirm': '确认删除',
      'pick.market': '市场范围',
      'pick.presets': '筛选规则',
      'pick.options': '选项',
      'pick.limit': '每批数量',
      'pick.conceptOnly': '只选热门概念内',
      'pick.excludeBearish': '弱势市场只留抗跌',
      'pick.auto': '交易日盘后自动选出批次',
      'pick.run': '开始筛选',
      'pick.running': '筛选中…',
      'pick.previewTitle': '筛选结果',
      'pick.previewHint': '勾选要跟踪的标的，确认后写入批次列表',
      'pick.reasonRule': '规则',
      'pick.reasonModel': '推荐',
      'pick.dropReason': '不推荐',
      'pick.dropUnsure': '模型未纳入推荐',
      'pick.confirmTrack': '确认跟踪',
      'pick.cancelPreview': '重新筛选',
      'pick.selected': '已选',
      'pick.noPitch': '暂无推荐话术',
      'pick.pitchRules': '规则生成',
      'pick.reviewPartial': '模型复核：保守',
      'pick.reviewLabel': '模型复核：',
      'pick.detail': '阈值',
      'pick.hideDetail': '收起',
      'pick.reportTitle': '选股报告',
      'pick.reportTemplate': '模板：',
      'pick.weights': '权重',
      'pick.empty': '还没有选股批次',
      'pick.emptyHint': '选好市场和规则后点「开始筛选」，或等盘后自动执行。',
      'pick.score': '评分',
      'pick.sortScore': '排序分',
      'pick.techFace': '技术面',
      'pick.techHint': '技术面为 ±100 的绝对形态分，只作参考，不参与排序与入选',
      'pick.historyScore': '历史分',
      'pick.manualScore': '手工分',
      'pick.historyHint': '筛选批次时的技术面评分（±100）',
      'pick.manualHint': '最近一次手工计算的分数（只在当前页面生效，不写回批次）',
      'pick.noManualScore': '尚未手工计算',
      'pick.techPct': '技术面 {pct}% 分位（本批越小越强）',
      'pick.grade': '评级',
      'pick.excess': '超额',
      'pick.members': '入选',
      'pick.newBadge': '新',
      'pick.delete': '删除',
      'pick.confirmDelete': '确认删除',
      'pick.recalc': '重算',
      'pick.refresh': '刷新',
      'pick.refreshHint': '补记缺失的收盘价并刷新评级与评分',
      'pick.refreshIdle': '收盘后自动更新；只有缺失历史跟踪时才需要手工补记',
      'pick.refreshing': '刷新中',
      'pick.refreshed': '已刷新',
      'pick.refreshAlready': '今天已经更新过，未重复记录',
      'pick.refreshNoBar': '当天收盘价还没发布，晚点再试；非交易日可忽略',
      'tips.button': '操作建议',
      'tips.title': '操作建议',
      'tips.now': '现在怎么样',
      'tips.do': '建议做什么',
      'tips.levels': '关键价位',
      'tips.order': '条件单',
      'tips.copy': '复制',
      'tips.copied': '已复制',
      'tips.invalidate': '什么时候失效',
      'tips.hint': '条件单暂为文本：复制后到「条件」页手建；自动绑定单只股票在下一版支持。',
      'tips.urgencyToday': '今天',
      'tips.urgencyWeek': '本周',
      'tips.urgencyWait': '等信号',
      'tips.loading': '正在计算…',
      'tips.noLevels': '暂无关键价位',
      'tips.copyOrder': '复制条件单',
      'tips.pitch': '推荐语',
      'tips.createCondition': '生成条件提醒',
      'tips.conditionCreated': '已创建条件提醒，可在「异动」页的条件规则查看',
      'tips.conditionFailed': '创建失败：',
      'tips.hitRate': '历史命中率',
      'tips.records': '条',
      'pick.refreshClosed': '该批次已结束跟踪',
      'pick.tracking': '跟踪中',
      'pick.closed': '已结束',
      'pick.deleted': '已删除',
      'pick.noMembers': '这一批没有成员',
      'pick.addToWatch': '加入自选',
      'pick.computeScore': '计算评分',
      'pick.computeScoreHint': '按当前行情重新计算 ±100 技术面评分（只在本页生效，不写回批次）',
      'pick.computing': '计算中…',
      'pick.addedWatch': '已在自选',
      'pick.bench': '基准',
      'pick.missingBench': '基准缺失 {count} 只，已从命中率分母中剔除',
      'pick.benchBoth': '基准 500 / 2000',
      'pick.afterGate': '门槛后',
      'pick.triggerAuto': '自动批次',
      'pick.triggerManual': '手工批次',
      'pick.colIndex': '#',
      'pick.colName': '标的',
      'pick.colReason': '理由',
      'pick.funnel': '漏斗',
      'pick.pool': '候选池',
      'pick.runSummary': '用时',
      'pick.entry': '入池价',
      'pick.presetCol': '规则',
      'pick.return': '收益',
      'pick.hit': '命中',
      'pick.advice': '建议',
      'pick.adviceExpand': '放宽条件',
      'pick.adviceTighten': '收紧条件',
      'pick.adviceKeep': '维持',
      'pick.insufficient': '样本不足',
      'pick.calibration': '评级校准',
      'pick.calibHint': '用历史批次检验「评级越高、超额越高」是否成立',
      'pick.gradeCol': '评级',
      'pick.batchesCol': '批次',
      'pick.ruleCol': '规则',
      'pick.samplesCol': '样本',
      'pick.calibExcess': '均值超额',
      'pick.calibThin': '样本不足，先观察',
      'pick.drift': '数据漂移',
      'pick.driftHint': '候选池分布与上一期的 PSI，超过 0.25 时本期分数不宜与过去直接比较',
      'pick.drift.stable': '稳定',
      'pick.drift.watch': '需留意',
      'pick.drift.alert': '显著漂移',
      'pick.drift.unknown': '无数据',
      'pick.ruleVersion': '规则版本',
      'pick.ruleVersionHint': '同一规则改过阈值后按版本分开统计，旧版本结果不与新版混算',
      'pick.versionCol': '版本',
      'pick.exitPolicy': '出场策略',
      'pick.exitPolicyHint': '同一批数据按四种出场规则重算，看止盈止损是否更优',
      'pick.exit.hold': '持到窗口末',
      'pick.exit.tp': '止盈 +12%',
      'pick.exit.sl': '止损 −8%',
      'pick.exit.both': '先触者',
      'pick.factorIc': '因子 IC',
      'pick.factorIcHint': '因子值与实现收益的秩相关，|t| ≥ 2 才算显著',
      'pick.tipStats': '建议命中率',
      'pick.tipStatsHint': '可执行建议的 T+1 方向判断，减仓反向计分，噪声带 ±0.3%',
      'pick.tipKind': '按类型',
      'pick.tipWeek': '按周（起始日）',
      'pick.tipTTrade': '做 T',
      'pick.tipTrim': '减仓',
      'pick.tipAdd': '加仓',
      'pick.tipAvg': '方向平均收益',
      'pick.tipEmpty': '还没有可统计的建议记录：只记录做 T / 加仓 / 减仓，T+1 之后才计入。',
      'pick.factor.trend': '趋势',
      'pick.factor.volume': '量价',
      'pick.factor.capital': '资金',
      'pick.factor.amp': '振幅',
      'pick.sensitivity': '敏感性',
      'pick.topN': '取前 N 只',
      'pick.significant': '显著',
      'pick.notSignificant': '不显著',
      'pick.trackNow': '更新跟踪',
      'pick.autoHint': '交易日 15:10 自动筛选，15:25 更新跟踪',
      'pick.taskPrefix': '由「任务」页的定时任务执行：',
      'pick.taskDisabled': '已停用',
      'pick.taskMissing': '尚未创建选股任务，请到「任务」页添加「盘后选股」类型',
      'pick.taskManual': '随时可在「任务」页点运行，或在上方手动筛选',
      'pick.noPreset': '至少选择一条规则',
      'pick.noMarket': '至少选择一个市场',
      'pick.windowDays': '跟踪天数',
      'pick.latest': '最新批次',
      'task.title': '定时任务',
          'task.editTitle': '编辑定时任务',
          'task.newTitle': '新建定时任务',
          'task.modalHint': '修改后点击保存生效，取消不写入',
      'task.new': '新建任务',
      'task.edit': '编辑',
      'task.delete': '删除',
      'task.confirmDelete': '确认删除',
      'task.run': '运行',
      'task.running': '运行中…',
      'task.enabled': '已启用',
      'task.disabled': '已停用',
      'task.next': '下次',
      'task.never': '未安排',
      'task.noTasks': '还没有任务，点「新建任务」创建',
      'task.name': '任务名称',
      'task.type': '任务类型',
      'task.cron': 'Cron 表达式',
      'task.cronHint': '五段格式，按本机时区执行',
      'task.params': '参数',
      'task.outputs': '输出',
      'task.output.panel': '面板',
      'task.output.push': '推送',
      'task.output.file': '文件',
      'task.output.webhook': 'Webhook',
      'task.webhookUrl': '任务 Webhook 地址',
      'task.result': '运行结果',
      'task.viewReport': '查看报告',
      'task.viewBatch': '查看批次',
      'task.noReport': '暂无报告',
      'task.runOk': '成功',
      'task.runFail': '失败',
      'task.history': '历史',
      'task.back': '返回',
      'task.allHistory': '全部历史',
      'report.open': '盯盘报告',
      'report.title': '盯盘报告',
      'report.subtitle': '左侧选一次运行，右侧看报告、复盘与统计',
      'report.close': '关闭',
      'report.empty': '还没有运行记录',
      'report.pick': '从左侧选择一次运行',
      'report.loading': '加载中…',
      'report.error': '该次运行暂无法复盘',
      'report.noDecisions': '这份报告没有可识别的个股动作',
      'report.noSuggestions': '暂没有可优化点',
      'audit.score': '审计分',
      'audit.grade': '评级',
      'audit.pending': '待判定',
      'audit.coverage': '已判定',
      'audit.graded': '已评分运行',
      'audit.optimize': '优化提示词',
      'audit.loading': '正在生成对比…',
      'audit.undo': '撤销这次修改',
      'audit.applied': '已应用，可撤销',
      'audit.undone': '已撤销上一次修改',
      'audit.proposal': '提示词对比',
      'audit.unsupported': '无法生成建议',
      'audit.confirm': '确认应用',
      'audit.cancel': '取消',
      'audit.appendOnly': '只追加审计约束，不删除原文；确认后立即生效。',
      'report.decisions': '个股判定',
      'report.price': '触发价',
      'report.action': '动作',
      'report.task': '任务',
      'report.judged': '已判定',
      'report.pending': '待判定',
      'report.avgExcess': '平均超额',
      'report.dimension.direction': '猜涨跌',
      'report.dimension.stock': '个股跑赢',
      'report.dimension.market': '大盘方向',
      'report.call.up': '看多',
      'report.call.down': '看空',
      'report.call.none': '未表态',
      'report.byAction': '分动作统计',
      'report.byTask': '分任务统计',
      'report.suggestions': '可优化点',
      'report.statsTitle': '历史统计',
      'report.refresh': '重新计算',
      'report.runs': '份报告',
      'report.daysUnit': '天',
      'report.allTasks': '全部任务',
      'report.tab.report': '报告',
      'report.tab.review': '复盘',
      'report.tab.stats': '统计',
      'task.historyTitle': '运行历史',
      'task.hint': '每个任务独立排程，可随时手动运行',
      'task.historyHint': '按任务类型筛选，点记录查看输出',
      'task.historyEmpty': '还没有运行记录',
      'task.filterType': '任务类型',
      'task.filterAll': '全部类型',
      'task.filterCount': '条',
      'task.filterTotal': '共',
      'task.filterEmpty': '该类型下没有运行记录',
      'task.runDetail': '运行详情',
      'task.output': '完整输出',
      'task.trigger': '触发',
      'task.duration': '耗时',
      'task.status.ok': '成功',
      'task.status.quiet': '无新进展',
      'task.status.error': '失败',
      'task.trigger.manual': '手动触发',
      'task.trigger.key': '关键时点',
      'task.trigger.jump': '异动触发',
      'task.trigger.quiet': '无新进展',
      'task.trigger.scheduled': '定时',
      'anomaly.title': '异动监控',
      'anomaly.enabled': '启用监控',
      'anomaly.jump': '涨跌骤变阈值（百分点）',
      'anomaly.volume': '量比阈值',
      'anomaly.cooldown': '冷却（分钟）',
      'anomaly.push': '异动时推送',
      'anomaly.market': '含大盘异动',
      'anomaly.check': '立即检查',
      'anomaly.checking': '检查中…',
      'anomaly.clear': '清空记录',
      'anomaly.confirmClear': '确认清空',
      'anomaly.empty': '暂无异动记录',
      'anomaly.found': '发现',
      'anomaly.none': '本轮无新异动',
      'anomaly.settings': '监控设置',
      'anomaly.countSuffix': '条',
      'anomaly.cleared': '记录已清空',
      'anomaly.rulesHint':
        '涨停/跌停按封板状态提示：持续封板只提示一次，开板与回封各提示一次；放量、20 日新高/新低每天各提示一次；急涨急跌与大盘异动按冷却时间提示。',
  'anomaly.condTitle': '条件告警',
  'anomaly.condNew': '新建条件',
  'anomaly.condEmpty': '还没有条件规则。条件规则可以组合多个指标（涨跌幅、量比、RSI、跳空、板块涨幅等），满足时按冷却与每日上限提醒。',
  'anomaly.condName': '名称',
  'anomaly.condScope': '监控范围',
  'anomaly.condScope.stock': '自选个股',
  'anomaly.condScope.market': '大盘',
      'anomaly.condCodes': '适用股票（留空=全部自选，逗号分隔）',
      'anomaly.condCodesPh': '如 600570,002460',
  'anomaly.condValid': '有效期',
  'anomaly.condFrom': '起',
  'anomaly.condTo': '止',
  'anomaly.condDaily': '每日上限',
  'anomaly.condCooldown': '冷却（分钟）',
  'anomaly.condChannel': '推送通道',
  'anomaly.condChannelFollow': '跟随全局',
  'anomaly.condTree': '条件树',
  'anomaly.condAdd': '加条件',
  'anomaly.condAddGroup': '加分组',
  'anomaly.condRemove': '移除',
  'anomaly.condTest': '试算',
  'anomaly.condTestResult': '命中',
  'anomaly.condTestEmpty': '当前快照下没有命中',
  'anomaly.condHint': '「且」要求全部满足，「或」满足一条即可；分组可嵌套两层。',
  'anomaly.condDeleteConfirm': '确定删除该条件规则？',
  'anomaly.condSaved': '条件规则已保存',
  'anomaly.condDeleted': '条件规则已删除',
  'app.edit': '编辑',
  'app.delete': '删除',
      'review.title': '复盘',
      'review.days': '回看',
      'review.judged': '样本',
      'review.rate': '命中率',
      'review.avgExcess': '平均超额',
      'review.actions': '分动作',
      'review.records': '明细',
      'review.empty': '暂无足够的历史记录',
      'review.loading': '计算中…',
      'review.refresh': '刷新',
      'review.pending': '待验证',
      'review.excess': '超额',
      'app.scanNow': '立即扫描',
      'app.refresh': '刷新',
      'app.add': '添加个股',
      'app.cancel': '取消',
      'app.settings': '扫描设置',
      'app.save': '保存',
      'app.saving': '保存中…',
      'app.remove': '移除',
  'app.undo': '撤销',
      'app.confirmRemove': '确认移除',
      'app.disclaimer': '数据来自东方财富公开行情，规则模型仅供研究参考，不构成投资建议。',
      'market.title': '大盘',
      'market.regime.strong': '强势',
      'market.regime.up': '偏强',
      'market.regime.flat': '震荡',
      'market.regime.down': '偏弱',
      'market.regime.weak': '弱势',
      'market.sentiment': '市场情绪',
      'market.leaders': '领涨概念',
  'market.leadersClosed': '收盘数据',
      'market.tipLead': '领涨个股',
      'market.tipEmpty': '暂无成分股数据',
      'market.above': '上证位于 20 日线上方',
      'market.below': '上证位于 20 日线下方',
      'market.hkLabel': '港股情绪',
      'market.hkAbove': '恒科位于 20 日线上方',
      'market.hkBelow': '恒科位于 20 日线下方',
      'market.usLabel': '美股情绪',
      'market.usAbove': '纳指位于 20 日线上方',
      'market.usBelow': '纳指位于 20 日线下方',
      'market.auto': '自动运行',
      'market.autoQuotes': '交易日每 10 分钟',
      'market.autoEvery': '交易日每 {min} 分钟',
      'market.autoOff': '已关闭自动刷新',
      'market.lastRefresh': '最新刷新',
      'market.refreshQuotes': '刷新股价',
      'market.refreshQuotesHint': '仅更新股价与涨跌幅',
      'market.refreshNews': '刷新资讯',
      'market.refreshNewsHint': '重新拉取自选股资讯',
      'news.updated': '更新于',
      'news.never': '未更新',
      'news.refresh': '刷新资讯',
      'empty.title': '还没有自选股',
      'empty.desc': '输入股票代码或名称，开始追踪行情、相关概念、同类股票与资讯。',
      'add.placeholder': '输入代码或名称，如 600519 / 贵州茅台',
      'add.submit': '添加',
      'add.adding': '添加中…',
      'add.notFound': '未找到匹配的 A 股',
      'list.title': '自选列表',
  'list.sort': '排序',
  'list.sort.default': '添加顺序',
  'list.sort.score': '评分',
  'list.sort.change': '涨跌幅',
  'list.sort.price': '股价',
  'hold.title': '持仓',
  'hold.watchSection': '自选',
  'hold.section': '持有',
  'hold.upgrade': '升级为持仓',
  'hold.upgradeHint': '录入数量与成本后进入持有列表',
  'hold.upgradeTitle': '升级为持仓',
  'hold.upgraded': '已升级为持仓',
  'hold.demote': '退回自选',
  'hold.demoteHint': '仅退出持有列表，自选保留',
  'hold.demoteConfirm': '退回自选？持仓会被清空，股票仍留在自选列表。',
  'hold.demoteShort': '确认退回',
  'app.invalid': '无效',
  'hold.demoted': '已退回自选',
  'hold.lockedHint': '持仓中的股票不能删除，请先退回自选',
  'hold.qty': '持仓数量',
  'hold.qtyShort': '持仓',
  'hold.cost': '成本价',
  'hold.value': '市值',
  'hold.pnl': '浮动盈亏',
  'hold.pnlShort': '浮盈',
  'hold.weight': '仓位占比',
  'hold.note': '备注',
  'hold.noteHint': '选填，例如：突破买入 / 补仓',
  'hold.edit': '编辑持仓',
  'hold.trade': '记录买卖',
  'hold.save': '保存',
  'hold.cancel': '取消',
  'hold.remove': '清空持仓',
  'hold.none': '还没有记录持仓，填写数量和成本后会显示浮盈与仓位建议。',
  'hold.planAdd': '建议加 {n} 股',
  'hold.planReduce': '建议减 {n} 股',
  'hold.planHold': '维持当前仓位',
  'hold.invalidation': '失效条件',
  'hold.sellable': '可卖 {n} 股（T+1）',
  'hold.buy': '买入',
  'hold.sell': '卖出',
  'hold.price': '成交价',
  'hold.amount': '数量',
  'hold.saveTrade': '记录成交',
  'hold.tradeHint': '记录会并入持仓成本，并按当时建议动作统计执行偏差。',
  'hold.risk': '组合风险',
  'hold.riskTitle': '组合风险',
  'hold.single': '单票集中度 HHI',
  'hold.industry': '行业集中度 HHI',
  'hold.correlation': '60 日相关性',
  'hold.maxCorr': '最高 {n}',
  'hold.effectiveN': '有效持仓 {n} 只',
  'hold.drawdown': '最大回撤',
  'hold.volatility': '年化波动',
  'hold.tradeStats': '成交笔数',
  'hold.avgDeviation': '平均偏差 {n}%',
  'hold.top': '前五大持仓',
  'hold.emptyRisk': '还没有持仓，补充持仓后才能计算组合风险。',
  'hold.loading': '正在计算…',
  'hold.trades': '最近成交',
  'hold.removeTrade': '删除成交',
  'hold.advice': '当时建议',
      'list.empty': '暂无自选股',
      'detail.none': '选择左侧个股查看操作建议',
      'forecast.title': '价格预测与关键点位',
      'forecast.chart': '日内 K 线',
      'forecast.chartHint': '红虚线压力、绿虚线支撑、灰线中枢；琥珀色虚线为鼠标所在分钟收盘价（未悬停时为现价），灰色横线为鼠标位置价格。',
      'forecast.chartLoading': '日内数据加载中…',
      'forecast.chartEmpty': '暂无日内数据',
      'forecast.chartFailed': '日内数据加载失败',
      'forecast.chartLegend': '压力 / 支撑 / 中枢',
      'forecast.bias.long': '偏多',
      'forecast.bias.short': '偏空',
      'forecast.bias.neutral': '中性',
      'forecast.atr': '日均波幅',
      'forecast.mustUp': '必涨 100',
      'forecast.mustDown': '必跌 -100',
      'forecast.neutralPoint': '中性 0',
      'forecast.plan': '当日计划',
      'forecast.longTrigger': '开多触发',
      'forecast.longTarget': '多头目标',
      'forecast.shortTarget': '空头目标',
      'forecast.stop': '止损位',
      'forecast.pivot': '日内中枢',
      'forecast.levels': '关键点位',
      'forecast.near': '当前',
      'forecast.resistance': '压力',
      'forecast.support': '支撑',
      'forecast.strong': '强',
      'forecast.medium': '中',
      'forecast.weak': '弱',
      'forecast.horizon': '价格预测',
      'forecast.days5': '5 个交易日',
      'forecast.days30': '30 个交易日',
      'forecast.range': '区间',
      'forecast.confidence.high': '信心高',
      'forecast.confidence.medium': '信心中',
      'forecast.confidence.low': '信心低',
      'forecast.reasons': '多空原因',
      'forecast.bull': '看多依据',
      'forecast.bear': '看空依据',
      'forecast.noReasons': '暂无足够的同向信号',
      'forecast.scoreNote': '评分为规则引擎综合分，正值为多、负值为空，仅作量化参考。',
      'detail.advice': '操作建议',
      'detail.reasons': '判断依据',
      'detail.risks': '风险提示',
      'detail.technical': '技术面',
      'detail.concepts': '相关概念',
      'detail.peers': '同类个股',
      'detail.news': '相关资讯',
      'detail.noNews': '暂无资讯',
      'detail.extras': '资金 · 筹码 · 信号',
      'extras.fundFlow': '资金流向',
      'extras.chip': '筹码分布',
      'extras.signals': '技术信号',
      'extras.noFundFlow': '暂无资金流数据',
      'extras.noChip': '暂无筹码数据（需 stock-sdk 连接器）',
      'extras.noSignals': '暂无技术信号（需 stock-sdk 连接器）',
      'extras.refresh': '刷新资金/筹码/信号',
      'extras.profitRatio': '获利盘',
      'extras.avgCost': '平均成本',
      'extras.costRange': '90% 成本区间',
      'extras.range70': '70% 成本区间',
      'extras.concentration': '集中度',
      'extras.mainNet': '主力净流入',
      'extras.loading': '加载中…',
      'detail.noPeers': '暂无同类数据',
      'detail.noBoards': '暂无概念数据',
      'detail.support': '20 日支撑',
      'detail.resistance': '20 日压力',
      'detail.ma5': 'MA5',
      'detail.ma10': 'MA10',
      'detail.ma20': 'MA20',
      'detail.ma60': 'MA60',
      'detail.rsi': 'RSI(14)',
      'detail.volRatio': '量比',
      'detail.fiveDay': '5 日涨跌',
      'detail.twentyDay': '20 日涨跌',
      'detail.position': '建议仓位',
      'detail.score': '综合评分',
      'detail.confidence': '信号强度',
      'detail.industry': '行业',
      'confidence.high': '强',
      'confidence.medium': '中',
      'confidence.low': '弱',
      'action.add': '加仓',
      'action.hold': '持有',
      'action.watch': '观望',
      'rating.bull': '偏多',
      'rating.flat': '平盘',
      'rating.bear': '偏空',
      'action.trim': '减仓',
      'action.flat': '平盘',
  'action.avoid': '回避',
      'news.pos': '偏多',
      'news.neg': '偏空',
      'news.neutral': '中性',
      'error.load': '数据加载失败',
      'error.retry': '重试',
      'settings.cron': 'cron 表达式',
      'settings.cronHint': '五段格式，按本机时区执行，例如 */10 9-15 * * 1-5',
      'settings.auto': '启用定时扫描',
      'settings.news': '扫描时抓取个股新闻',
      'settings.autoQuotes': '自动刷新股价',
      'settings.autoQuoteMin': '刷新间隔（分钟）',
      'settings.autoQuotesHint': '交易时段按设定间隔批量更新股价与涨跌幅，不重新计算建议',
      'settings.scanName': '定时全量扫描',
      'settings.scanDesc': '按设定频率刷新全部自选，重新计算建议、预测与板块数据；关闭后只能手动扫描。',
      'settings.model': '默认模型',
      'settings.modelHint': '任务里的智能体没单独指定模型时，用这里的默认模型；留空则跟随 DSH 当前默认。',
      'settings.modelProvider': '服务商',
      'settings.modelName': '模型',
      'settings.modelFollow': '跟随 DSH 默认',
      'settings.modelDefault': 'DSH 当前默认',
      'settings.modelDefaultNone': 'DSH 尚未选择默认模型',
      'settings.scanEvery': '扫描间隔',
      'settings.scanEveryHint': '交易时段（09:30–11:30、13:00–16:00）内按此间隔自动全量扫描；最小 5 分钟。',
      'settings.holdScan': '持有每',
      'settings.watchScan': '自选每',
      'settings.scanSplitHint': '持有个股与自选分别按各自间隔刷新；交易时段内生效，两者都到期时优先刷新持有。',
      'settings.preMarketAt': '刷新时间',
      'settings.quotesName': '自动刷新股价',
      'settings.quotesDesc': '交易时段按间隔批量更新价格与涨跌幅，不重新计算建议和预测。',
      'settings.quotesEvery': '刷新间隔',
      'settings.newsTitle': '资讯抓取',
      'settings.newsDesc': '拉取个股最近资讯，供详情页、资讯规则、AI 分析与报告使用。',
      'settings.newsOnSchedule': '定时刷新',
      'settings.newsScheduleHint': '与全量扫描同频',
      'settings.newsOnPreMarket': '盘前刷新',
      'settings.newsManualAlways': '手动扫描、刷新股价/资讯与详情页打开时始终抓取资讯。',
      'settings.newsScope.all': '全部标的',
      'settings.newsScope.hold': '仅持有',
      'settings.newsScope.watch': '仅自选',
      'settings.saved': '设置已保存',
      'settings.title': '设置',
      'settings.scoringOpen': '查看评分标准',
      'scoring.title': '评分标准',
      'scoring.lead': '当前版本实际生效的口径，数字随规则编辑实时变化',
      'scoring.step.gate': '硬门槛',
      'scoring.step.percentile': '分位化',
      'scoring.step.industry': '行业中性',
      'scoring.step.weight': '加权',
      'scoring.step.bonus': '题材加成',
      'scoring.step.rank': '排序',
      'scoring.step.enrich': '精筛',
      'scoring.step.review': '模型复核',
      'scoring.stockTitle': '个股评分（0~100）',
      'scoring.stockHint': '只在通过硬门槛的候选里排序，不做过滤',
      'scoring.trend': '趋势',
      'scoring.volume': '量价',
      'scoring.capital': '资金',
      'scoring.missing': '缺字段的因子按中性 0.5 计入并保留权重（保证跨票可比）；缺 2 个及以上不入选，候选不足时下游会回退保留。缺项记在 partial 里。',
      'scoring.twoScales': '注意两把尺子：这个 0~100 决定入选次序；技术面是另一套 ±100 分，只在批次表与详情展示，不参与排序，批次内另有分位可横向比较。',
      'scoring.bonusTitle': '题材加成',
      'scoring.bonusHint': '最多加满 8 分，用于同分区间微调',
      'scoring.cardTitle': '批次评分卡',
      'scoring.cardHint': '建仓后每交易日记一个点，主窗口默认 T+5',
      'scoring.excess': '超额收益',
      'scoring.hitRate': '命中率',
      'scoring.drawdown': '回撤',
      'scoring.consistency': '多窗口一致性',
      'scoring.cardMeta': '成本 {cost}% 双边 · 超额噪声带 {noise}pp · 跟踪 {track} 个交易日',
      'scoring.grades': '等级',
      'scoring.regimeTitle': '大盘评分',
      'scoring.regimeHint': '不参与个股排序，只影响弱势降级与冲突检测',
      'scoring.rulesTitle': '各规则权重',
      'scoring.rulesHint': '改规则即改这里，悬停可看门槛',
      'scoring.colName': '规则',
      'scoring.colWeight': '趋势 / 量价 / 资金 / 振幅',
      'scoring.colHold': '持有',
      'scoring.note': '分数只在同一批内可比：分位化按当批候选池算，行业不足 3 只时退回全池；数据源不同（东财 / 新浪兜底）会改变基数，跨批次比较需谨慎。',

      'scoring.tab.stock': '个股评分',
      'scoring.tab.batch': '批次评分卡',
      'scoring.tab.regime': '大盘评分',
      'scoring.tab.rules': '规则与阈值',
      'scoring.mode.pro': '专业口径',
      'scoring.mode.plain': '通俗解释',
      'scoring.modeHint': '同一件事的两种讲法，数字一致',
      'scoring.dataTitle': '阈值与数据',
      'scoring.dataHint': '取自当前设置，改设置即时生效',
      'scoring.data.quotes': '行情刷新',
      'scoring.data.anomaly': '异动监控',
      'scoring.data.news': '资讯刷新',
      'scoring.data.batch': '批次任务',
      'scoring.data.push': '推送',
      'scoring.data.every': '每',
      'scoring.data.minutes': '分钟',
      'scoring.data.items': '条',
      'scoring.data.off': '已关闭',
      'scoring.data.jump': '涨幅',
      'scoring.data.volumeRatio': '量比',
      'scoring.data.cooldown': '冷却',
      'scoring.data.dailyMax': '每日 ≤',
      'scoring.data.batchValue': '选股 15:10 / 16:00 / 17:30、跟踪 15:25 / 16:05 / 17:35 · 交易日 · 批次保留 30 个交易日、运行历史保留 200 条',
      'scoring.loading': '加载中…',
      'settings.subtitle': '通用 · 默认模型 · 消息通道 · 数据通道',
      'settings.general': '通用',
      'settings.detailLayout': '详情面板布局',
      'settings.detailLayoutHint': '点击「编辑布局」在弹窗里拖拽排序、隐藏或加回首页详情组件；布局会保存到插件状态，换端口也不丢。',
      'layout.advice': '评分与建议',
      'layout.forecast': '预测与关键点位',
      'layout.holding': '持仓与仓位建议',
      'layout.reasons': '决策理由',
      'layout.technical': '技术面',
      'layout.concepts': '相关概念',
      'layout.peers': '同类个股',
      'layout.news': '资讯',
      'layout.extras': '资金与信号',
      'layout.reset': '恢复默认',
      'layout.up': '上移',
      'layout.down': '下移',
      'layout.edit': '编辑布局',
      'layout.modalHint': '在上方预览里直接拖动卡片即可调整顺序；点 × 收进待选区，待选区里点 ＋ 加回。标「半宽」的模块两两并排显示。',
      'layout.preview': '布局预览',
      'layout.previewHint': '拖动卡片调整顺序',
      'layout.hidden': '待选区',
      'layout.half': '半宽',
      'layout.full': '整宽',
      'layout.remove': '移到待选区',
      'layout.add': '加回详情',
      'layout.hiddenEmpty': '暂无隐藏的模块',
      'layout.close': '完成',
      'settings.vision': '视觉识别',
      'settings.visionOk': '视觉桥可用',
      'settings.visionMissing': '视觉桥不可用（未配置 modlens 引擎）',
      'settings.visionHint': '图片导入依赖 modlens；在 DSH 插件设置里配置 Gemini 或 OpenAI 兼容视觉模型后可用。',
      'settings.mcp': 'MCP 数据源',
      'settings.mcpHint': '通过已启用的 stock-sdk MCP 连接器补充行业涨跌家数、北向资金、个股资金流、筹码、涨停池、龙虎榜与技术信号；未注册的工具会自动跳过并保留原兜底。',
      'settings.mcpRefresh': '刷新 MCP 状态',
      'settings.mcpUnavailable': 'Host 未提供 tools 服务，MCP 数据源不可用',
      'settings.mcpReady': '已注册',
      'settings.mcpMissing': '未注册',
      'settings.mcpCalls': '调用',
      'settings.mcpOk': '成功',
      'settings.mcpFailed': '失败',
      'settings.mcpLastError': '最近错误',
      'settings.mcpTool.get_industry_list': '行业板块',
      'settings.mcpTool.get_northbound_flow_summary': '北向资金',
      'settings.mcpTool.get_individual_fund_flow': '个股资金流',
      'settings.mcpTool.get_chip_distribution': '筹码分布',
      'settings.mcpTool.get_zt_pool': '涨停池',
      'settings.mcpTool.get_dragon_tiger_detail': '龙虎榜',
      'settings.mcpTool.get_kline_signals': '技术信号',
      'backup.title': '备份与恢复',
      'backup.hint': '状态文件每天自动备份一份，批量写入前再留一份，最多保留 14 份；恢复会覆盖当前自选、任务与设置。',
      'backup.create': '立即备份',
      'backup.refresh': '刷新',
      'backup.restore': '恢复',
      'backup.empty': '还没有备份。',
      'backup.created': '已创建备份',
      'backup.restored': '已恢复：{stocks} 只自选、{tasks} 个任务',
      'backup.restoreConfirm1': '确定要恢复到备份「{name}」吗？当前状态会先自动备份。',
      'backup.restoreConfirm2': '恢复会覆盖当前自选、任务与设置，确定继续？',
      'backup.reason.daily': '每日',
      'backup.reason.batch': '写入前',
      'backup.reason.manual': '手动',
      'backup.reason.before-restore': '恢复前',
      'backup.reason.auto': '自动',
      'sources.hint': '主源失败会自动切到备用源；连续失败会短暂熔断。',
      'settings.invalid': 'cron 表达式无效',
      'notice.added': '已添加，正在扫描…',
      'notice.removed': '已移除',
      'notice.scanDone': '扫描完成',
      'notice.deepScanDone': '全量刷新完成',
      'notice.quotesRefreshed': '股价已刷新',
      'notice.newsRefreshed': '资讯已刷新',
      'notice.newsRefreshedOne': '个股资讯已刷新',
      'app.deepScan': '全量刷新',
      'app.deepScanHint': '清空 K 线/概念/同类/新闻缓存后重新扫描',
      'app.latestRefresh': '最新刷新',
      'footer.updated': '更新于',
      'detail.lateQuote': '延时',
      'detail.fallbackSource': '主数据源不可用，当前为腾讯兜底行情',
      'footer.stocks': '股票',
      'nav.hint': '自选个股与操作建议',
      'tab.backtest': '回测',
      'bt.title': '组合回测',
      'bt.sub': '用本地日 K 库回放策略：收盘出信号、次日开盘成交，A 股/ETF 按 T+1 且一字涨跌停不成交。',
      'bt.sync': '同步日 K 库',
      'bt.syncing': '正在同步…',
      'bt.run': '运行回测',
      'bt.running': '正在回测…',
      'bt.strategy': '策略',
      'bt.days': '回看交易日',
      'bt.ruleSet': '规则集',
      'bt.cost': '资金与费用',
      'bt.initialCapital': '初始资金',
      'bt.maxPositions': '最大持仓数',
      'bt.commissionPct': '佣金 %',
      'bt.minCommission': '最低佣金（元）',
      'bt.stampDutyPct': '印花税 %（卖出）',
      'bt.slippagePct': '滑点 %',
      'bt.oosSplit': '样本内比例',
      'bt.empty': '选择策略与参数后运行回测。',
      'bt.history': '回测历史',
      'bt.historyEmpty': '还没有回测记录。',
      'bt.syncDone': '日 K 同步完成',
      'bt.barsStatus': '本地日 K 库',
      'bt.equity': '净值曲线',
      'bt.strategyLine': '策略',
      'bt.benchmarkLine': '基准',
      'bt.trades': '成交明细',
      'bt.tradesEmpty': '区间内没有成交。',
      'bt.warnings': '提示',
      'bt.oos': '样本内 / 样本外',
      'bt.oosIn': '样本内',
      'bt.oosOut': '样本外',
      'bt.splitAt': '切分日',
      'bt.model': '成交模型',
      'bt.totalReturn': '总收益',
      'bt.annualizedReturn': '年化',
      'bt.benchmarkReturn': '基准收益',
      'bt.excessReturn': '超额收益',
      'bt.maxDrawdown': '最大回撤',
      'bt.sharpe': '夏普',
      'bt.winRate': '胜率',
      'bt.profitLossRatio': '盈亏比',
      'bt.tradesCount': '成交笔数',
      'bt.avgPositions': '平均持仓',
      'bt.exposure': '仓位暴露',
      'bt.col.date': '日期',
      'bt.col.code': '代码',
      'bt.col.side': '方向',
      'bt.col.price': '价格',
      'bt.col.shares': '股数',
      'bt.col.amount': '金额',
      'bt.col.fee': '费用',
      'bt.col.pnl': '盈亏',
      'bt.side.buy': '买',
      'bt.side.sell': '卖',
      'bt.period': '区间',
    }

    const EN = {
      'nav.label': 'Stock Radar',
      'app.title': 'Stock Radar',
      'app.countSuffix': ' symbols',
      'app.autoScan': 'Auto scan',
      'app.every': 'every',
      'app.scanPairs': 'holdings {hold}m · watchlist {watch}m',
      'app.manualOnly': 'Manual scan',
      'app.lastScan': 'Last scan',
      'app.never': 'Not scanned yet',
      'app.scanning': 'Scanning…',
      'app.loading': 'Loading…',
      'quote.preopen': 'Pre-open',
      'quote.suspended': 'Suspended',
      'kind.astock': 'A-share',
      'kind.etf': 'ETF',
      'kind.hk': 'HK',
      'kind.us': 'US',
      'detail.hkNoConcept': 'Hong Kong boards are unavailable; technicals and HSTECH drive this view.',
      'detail.usNoConcept': 'US boards are unavailable; technicals and NASDAQ drive this view.',
      'sources.title': 'Data sources',
      'sources.primary': 'Primary',
      'sources.setPrimary': 'Make primary',
      'sources.test': 'Test',
      'sources.testing': 'Testing…',
      'sources.ok': 'OK',
      'sources.fail': 'Failed',
      'sources.never': 'Never used',
      'sources.needOne': 'Keep at least one source enabled',
      'import.title': 'Add / Import',
      'import.tab.text': 'Text',
      'import.tab.image': 'Image',
      'import.tab.json': 'JSON',
      'import.textPlaceholder': 'One code or name per line, or comma separated\ne.g. 600519, 588200, 09988, AAPL, NVDA',
      'import.imageHint': 'Drop or pick a screenshot (PNG/JPG/WebP); codes are extracted automatically',
      'import.jsonHint': 'Pick a WorkBuddy watchlist JSON or one exported by this plugin',
      'import.parse': 'Parse',
      'import.parsing': 'Reading…',
      'import.apply': 'Import selected',
      'import.applying': 'Importing…',
      'import.export': 'Export JSON',
      'import.status.new': 'New',
      'import.status.exists': 'Exists',
      'import.status.duplicate': 'Duplicate',
      'import.status.invalid': 'No match',
      'import.empty': 'Nothing to import',
      'import.summary.new': 'new',
      'import.summary.exists': 'existing',
      'import.summary.duplicate': 'duplicate',
      'import.summary.invalid': 'unmatched',
      'import.chooseFile': 'Choose file',
      'import.done': 'Imported',
      'import.quickAdd': 'Quick add one',
      'import.visionOk': 'Vision bridge available; screenshots are read automatically',
      'import.visionMissing': 'No vision bridge (modlens); image import is unavailable — use text or JSON',
      'import.tab.em': 'Eastmoney',
      'import.tab.trash': 'Trash',
      'em.hint': 'You can also paste the cookie manually (ut + ct); it stays on this machine.',
      'em.browserLogin': 'Scan to sign in',
      'em.browserHint': 'Opens Eastmoney in your local browser; scan the QR code with the Eastmoney app. Once signed in, the plugin reuses that window session to read the lists, so there is no cookie to copy.',
      'em.waiting': 'Waiting for sign-in…',
      'em.browserReady': 'Signed in via browser; account data loaded',
      'em.closeBrowser': 'Close browser',
      'em.orCookie': 'Or paste a cookie manually',
      'em.cookiePlaceholder': 'Paste Cookie, e.g. ut=xxx; ct=yyy',
      'em.cookieHint': 'The watchlist always works; holdings depend on whether Eastmoney exposes that endpoint.',
      'em.cookieRequired': 'Paste a cookie first',
      'em.link': 'Link account',
      'em.linked': 'Linked',
      'em.linkedAt': 'Linked at {time}',
      'em.reload': 'Reload lists',
      'em.unlink': 'Unlink',
      'em.self': 'Watchlist',
      'em.positions': 'Holdings',
      'em.selectAll': 'Select all',
      'em.unselectAll': 'Clear selection',
      'em.selected': 'Selected {n}',
      'em.addSelected': 'Add selected',
      'em.added': 'Added',
      'em.skipped': 'Skipped',
      'em.failed': 'Failed',
      'em.shares': 'Shares {n}',
      'em.cost': 'Cost {p}',
      'em.emptySelf': 'The account watchlist is empty',
      'em.emptyPositions': 'No holdings returned. Eastmoney may not expose this endpoint; use text import instead.',
      'em.noneSelected': 'Select at least one stock',
      'trash.empty': 'Trash is empty',
      'trash.restore': 'Restore selected',
      'trash.restoring': 'Restoring…',
      'trash.clear': 'Empty trash',
      'trash.clearConfirm': 'Confirm clear',
      'trash.cleared': 'Trash emptied',
      'trash.deletedAt': 'Deleted',
      'notice.toTrash': 'Moved to trash',
  'notice.removed': 'Removed {name}',
  'notice.undone': 'Restored to watchlist',
      'notice.restored': 'Restored',
      'push.title': 'Push',
      'push.enabled': 'Enable push',
      'push.channel.dingtalk': 'DingTalk',
      'push.channel.wecom': 'WeCom',
      'push.channel.webhook': 'Webhook',
      'push.webhook': 'Webhook URL',
      'push.secret': 'Signing secret (optional)',
      'push.secretSet': 'Secret saved; leave blank to keep',
      'push.test': 'Send test',
      'push.testing': 'Sending…',
      'push.ok': 'Push OK',
      'push.fail': 'Push failed',
      'push.log': 'Recent pushes',
      'push.needEnable': 'Enable push first',
      'push.channel.feishu': 'Feishu',
      'push.channel.bark': 'Bark',
      'push.channel.serverchan': 'ServerChan',
      'push.channel.pushplus': 'PushPlus',
      'push.channel.telegram': 'Telegram',
      'push.feishuSecret': 'Feishu signing secret (optional)',
      'push.barkEndpoint': 'Bark endpoint',
      'push.barkKey': 'Bark key',
      'push.serverKey': 'ServerChan SendKey',
      'push.pushplusToken': 'PushPlus token',
      'push.botToken': 'Bot token',
      'push.chatId': 'Chat ID',
      'push.savedKeep': 'Saved; leave blank to keep',
      'push.verified': 'Verified',
      'push.notTested': 'Saved, not tested',
      'push.notConfigured': 'Not configured',
      'push.statusTitle': 'Channel status',
      'push.verifiedList': 'Verified channels',
      'push.savedList': 'Saved channels',
      'push.verifiedAt': 'Verified at',
      'push.lastError': 'Last test failed',
      'push.needTest': 'A channel must pass a test before scheduled tasks can use it.',
      'push.hint.dingtalk': 'DingTalk group robot webhook; the signing secret is applied automatically.',
      'push.hint.wecom': 'WeCom group robot webhook URL.',
      'push.hint.feishu': 'Feishu custom bot webhook; fill the secret when signing is enabled.',
      'push.hint.bark': 'Bark endpoint and key, e.g. https://api.day.app/your-key.',
      'push.hint.serverchan': 'ServerChan SendKey.',
      'push.hint.pushplus': 'PushPlus token; messages are sent as markdown.',
      'push.hint.telegram': 'Telegram bot token and the chat id that receives messages.',
      'push.hint.webhook': 'Any HTTP endpoint; POSTs JSON {source,title,text,at}.',
      'task.base': 'Basics',
      'task.schedule': 'Trigger',
      'task.scheduleMode': 'Mode',
      'task.mode.cron': 'Cron expression',
      'task.mode.interval': 'Interval',
      'task.mode.times': 'Daily times',
      'task.dayScope': 'Days',
      'task.days.all': 'Every day',
      'task.days.weekday': 'Weekdays',
      'task.days.trading': 'Trading days',
      'task.dayScopeHint': 'Trading days follow the CN/HK holiday calendars; any open market runs the task.',
      'task.interval': 'Window',
      'task.every': 'every',
      'task.minutes': 'min',
      'task.intervalHint': 'Fires every N minutes inside the window.',
      'task.times': 'Times',
      'task.timesHint': 'Comma separated HH:MM, e.g. 09:40,10:30,13:10,14:30,15:40.',
      'task.timesRequired': 'Add at least one valid HH:MM time',
      'task.everyRequired': 'Interval minutes must be greater than 0',
      'task.ruleTemplate': 'Rule template',
      'task.ruleTemplatePick': 'Pick a rule template…',
      'task.ruleTemplateHint': 'Applying a template overwrites thresholds and key times.',
      'task.llm': 'Model',
      'task.provider': 'Provider',
      'task.providerPick': 'Pick a provider…',
      'task.model': 'Model',
      'task.modelPick': 'Pick a model…',
      'task.loading': 'Loading…',
      'task.llmUnavailable': 'No LLM service is available in this environment',
      'task.promptTemplate': 'Prompt template',
      'task.promptCustom': 'Custom prompt',
      'task.custom': 'custom',
      'task.system': 'System prompt',
      'task.systemHint': 'Leave blank to use the template system prompt.',
      'task.prompt': 'User prompt',
      'task.promptHint': 'Supports {{stocks}} {{indices}} {{breadth}} {{regime}} {{news}} {{memory}} and more.',
      'task.promptVars': 'Placeholders: {{date}} {{weekday}} {{time}} {{regime}} {{indices}} {{breadth}} {{stocks}} {{news}} {{fundflow}} {{chip}} {{signals}} {{memory}}',
      'task.tplSave': 'Save as template',
      'task.tplName': 'Template name',
      'task.tplNameRequired': 'Template name is required',
      'task.promptRequired': 'Prompt cannot be empty',
      'task.tplSaved': 'Template saved',
      'task.tplDeleted': 'Template deleted',
      'task.tplDelete': 'Delete template',
      'task.savedFromTask': 'Saved from the task editor',
      'task.notifyChannel': 'Notify channel',
      'task.notifyFollow': 'Follow the global push setting',
      'task.notifyHint': 'Only verified channels are listed; "Follow" uses the global channel.',
      'task.channelUnverified': 'This channel has not passed a test yet. Test it in Settings first.',
      'task.pickVerified': 'Pick a verified channel',
      'task.globalUnverified': 'Global channel is not verified',
      'task.fileHint': 'File output writes both a markdown and a dark HTML report.',
      'task.pipeline': 'Pipeline',
      'task.pipelineHint': 'Runs the fixed collect → analyze → render stages; rule hits override actions.',
      'task.collect': 'Collect',
      'task.auto': 'auto',
      'task.autoBlocks': 'Auto-added',
      'task.baseData': 'Base data',
      'task.depsHint': 'Blocks required by the selected rules and prompt are enabled automatically.',
      'task.analyze': 'Analyze',
      'task.analyzeMode.rule': 'Rules only',
      'task.analyzeMode.agent': 'Agent only',
      'task.analyzeMode.both': 'Rules + agent',
  'task.analyzeMode.multi': 'Multi-role',
  'task.multiRoles': 'Roles',
  'task.multiRolesHint': 'Roles run in parallel, then a synthesis model returns one structured decision.',
          'task.multiPreset': 'Depth',
          'task.multiPresetHint': 'Higher depth gives each role more output tokens and time; override budget and timeout below. Deep is the default (accuracy first).',
          'task.multiPreset.fast': 'Fast',
          'task.multiPreset.balanced': 'Balanced',
          'task.multiPreset.deep': 'Deep',
  'task.multiHint': 'Rule mode is free. Multi-role mode calls the model N+1 times per run (N roles + 1 synthesis). Default depth: 3000 tokens and 150s per role, with one automatic retry on truncation.',
  'task.tokens': 'tokens',
  'task.seconds': 's',
      'task.analyzeHint': 'The agent only reasons over collected data; it never fetches its own.',
      'task.ruleSet': 'Rule set',
      'task.agent': 'Agent',
      'task.outputTemplate': 'Output template',
      'task.htmlOutput': 'Also write an HTML report',
      'task.templateFollow': 'Follow main template',
      'task.outputTemplateHint': 'Optionally give each output its own template; empty follows the main template.',
      'task.outputTemplatePick': 'Template for this output',
      'task.nameHint': 'Used in push titles and report file names.',
      'catalog.rules': 'Watch rules',
      'catalog.agents': 'Agents',
      'catalog.outputs': 'Output templates',
      'catalog.new': 'New',
      'catalog.empty': 'Nothing yet — create one or use AI generate',
      'catalog.builtin': 'built-in',
      'catalog.custom': 'copy',
      'catalog.aiGen': 'AI generate',
      'catalog.aiHint': 'Describe what you need; the model drafts it and you can edit before saving.',
      'catalog.aiPlaceholder': 'e.g. Only Hong Kong names; alert when price breaks MA20 or volume doubles; keep it short',
      'catalog.generate': 'Generate draft',
      'catalog.generating': 'Generating…',
      'catalog.aiDone': 'Draft generated — review and save',
      'catalog.save': 'Save',
      'catalog.saving': 'Saving…',
      'catalog.cancel': 'Cancel',
      'catalog.delete': 'Delete',
      'catalog.confirmDelete': 'Delete this item?',
      'catalog.confirm': 'Confirm',
      'catalog.test': 'Test',
      'catalog.preview': 'Preview',
      'catalog.testResult': 'Test result',
      'catalog.saved': 'Saved',
      'catalog.deleted': 'Deleted',
      'catalog.name': 'Name',
      'catalog.nameRequired': 'Name is required',
      'catalog.desc': 'Description',
      'catalog.enabled': 'Enabled',
      'catalog.ruleData': 'Data',
      'catalog.ruleDataHint': 'Blocks ticked here are collected automatically when a task uses this rule set.',
      'catalog.promptData': 'Data implied by this prompt',
      'catalog.up': 'Move up',
      'catalog.down': 'Move down',
      'catalog.remove': 'Remove',
      'catalog.addRule': 'Add rule',
      'catalog.provider': 'Provider',
      'catalog.model': 'Model',
      'catalog.temp': 'Temperature',
      'catalog.maxTokens': 'Max tokens',
      'catalog.system': 'System prompt',
      'catalog.prompt': 'User prompt',
      'catalog.vars': 'Variables',
      'catalog.format': 'Format',
      'catalog.taskTypes': 'Applies to',
      'catalog.taskTypesHint': 'Leave empty for all task types; otherwise only these types can pick it',
      'catalog.taskTypesAll': 'All tasks',
      'catalog.text': 'Plain text',
      'catalog.sections': 'Sections',
      'catalog.stocks': 'Stocks',
      'tab.watchlist': 'Watchlist',
      'tab.agents': 'Agents',
      'tab.tasks': 'Tasks',
      'tab.anomaly': 'Alerts',
      'tab.picks': 'Picks',
      'tab.review': 'Review',
      'tab.settings': 'Settings',
      'tab.traders': 'Traders',
      'trader.title': 'Virtual traders',
      'trader.new': 'New trader',
      'trader.empty': 'No traders yet',
      'trader.emptyHint': 'Create a trader with a model, markets and cadence; it runs automatically during market hours',
      'trader.selectHint': 'Select a trader on the left',
      'trader.edit': 'Edit',
      'trader.run': 'Run now',
      'trader.running': 'Running…',
      'trader.runningBusy': 'Running — the model may take a while…',
      'trader.enable': 'Resume',
      'trader.disable': 'Pause',
      'trader.reset': 'Reset',
      'trader.delete': 'Delete',
      'trader.confirmDelete': 'Delete trader "{name}" and all its records?',
      'trader.confirmReset': 'Reset clears positions, trades and history, restoring initial capital?',
      'trader.confirm': 'Confirm',
      'trader.cancel': 'Cancel',
      'trader.saved': 'Saved',
      'trader.deleted': 'Deleted',
      'trader.resetDone': 'Reset done',
      'trader.runDone': 'Run completed',
      'trader.runFailed': 'Run failed',
      'trader.noModel': 'Follow global default',
      'trader.never': 'Never run',
      'trader.autoEvery': 'every {n} min',
      'trader.enabled': 'Active',
      'trader.paused': 'Paused',
      'trader.marketLabel': 'Markets',
      'trader.market.main': 'Main board',
      'trader.market.gem': 'ChiNext',
      'trader.market.star': 'STAR',
      'trader.positionsCount': '{n} positions',
      'trader.ordersCount': '{n} orders',
      'trader.returnLabel': 'Return',
      'trader.lastRunLabel': 'Last run',
      'trader.noActive': 'Runs automatically during market hours',
      'trader.editorNew': 'New trader',
      'trader.editorEdit': 'Edit trader',
      'trader.name': 'Name',
      'trader.namePh': 'e.g. Trend hunter',
      'trader.nameRequired': 'Trader name is required',
      'trader.model': 'Model',
      'trader.provider': 'Provider',
      'trader.modelDefault': 'Use provider default model',
      'trader.modelUnavailable': 'No LLM service detected; you can still save the config',
      'trader.prompt': 'Extra instructions (system prompt)',
      'trader.promptPh': 'Optional: style, preferences or constraints',
      'trader.principles': 'Trading principles',
      'trader.principlesHint': 'The model may refine principles after runs; every change is versioned',
      'trader.principlesDefaultPh': 'Leave blank for the default principles',
      'trader.initialCapital': 'Initial capital (CNY)',
      'trader.intervalMin': 'Interval (min)',
      'trader.intervalHint': 'How often to run automatically during market hours',
      'trader.marketsHint': 'Picks only from these boards; your watchlist is excluded',
      'trader.maxPositions': 'Max positions',
      'trader.positionPct': 'Max per position (%)',
      'trader.pickLimit': 'Candidates per run',
      'trader.enabledField': 'Auto-run',
      'trader.capitalLocked': 'Account has activity; reset to change initial capital',
      'trader.save': 'Save',
      'trader.saving': 'Saving…',
      'trader.stats.equity': 'Equity',
      'trader.stats.return': 'Return',
      'trader.stats.realized': 'Realized P&L',
      'trader.stats.unrealized': 'Unrealized P&L',
      'trader.stats.winRate': 'Win rate',
      'trader.stats.drawdown': 'Max drawdown',
      'trader.stats.trades': 'Trades',
      'trader.stats.fees': 'Fees',
      'trader.stats.cash': 'Cash',
      'trader.stats.positions': 'Positions',
      'trader.stats.orders': 'Open orders',
      'trader.section.overview': 'Overview',
      'trader.section.positions': 'Positions',
      'trader.section.orders': 'Orders',
      'trader.section.trades': 'Trades',
      'trader.section.runs': 'Runs',
      'trader.section.principles': 'Principles',
      'trader.equityChart': 'Equity curve',
      'trader.equityEmpty': 'No equity data',
      'trader.positionsEmpty': 'No positions',
      'trader.pos.name': 'Name',
      'trader.pos.code': 'Code',
      'trader.pos.qty': 'Qty',
      'trader.pos.avgCost': 'Avg cost',
      'trader.pos.price': 'Price',
      'trader.pos.value': 'Value',
      'trader.pos.pnl': 'P&L',
      'trader.pos.today': 'Bought today',
      'trader.ordersEmpty': 'No orders',
      'trader.ordersHint': 'Orders fill when the price triggers, still respecting T+1, price limits and cash',
      'trader.order.code': 'Code',
      'trader.order.side': 'Side',
      'trader.order.trigger': 'Trigger',
      'trader.order.price': 'Trigger price',
      'trader.order.qty': 'Qty',
      'trader.order.reason': 'Note',
      'trader.order.add': 'Add order',
      'trader.order.cancel': 'Cancel',
      'trader.order.buy': 'Buy',
      'trader.order.sell': 'Sell',
      'trader.order.lte': 'Price ≤',
      'trader.order.gte': 'Price ≥',
      'trader.order.codeInvalid': 'Enter a 6-digit stock code',
      'trader.order.priceInvalid': 'Invalid trigger price',
      'trader.order.qtyInvalid': 'Quantity must be a multiple of 100',
      'trader.order.status.open': 'Open',
      'trader.order.status.filled': 'Filled',
      'trader.order.status.cancelled': 'Cancelled',
      'trader.order.status.rejected': 'Rejected',
      'trader.order.status.label': 'Status',
      'trader.tradesEmpty': 'No trades',
      'trader.trades.time': 'Time',
      'trader.trades.side': 'Side',
      'trader.trades.price': 'Price',
      'trader.trades.reason': 'Reason',
      'trader.trades.source': 'Source',
      'trader.trades.pnl': 'Realized P&L',
      'trader.trades.source.llm': 'Model',
      'trader.trades.source.conditional': 'Conditional',
      'trader.runsEmpty': 'No runs',
      'trader.runs.trigger': 'Trigger',
      'trader.runs.status': 'Status',
      'trader.runs.ms': 'Duration',
      'trader.runs.candidates': 'Candidates',
      'trader.runs.trades': 'Trades',
      'trader.runs.rejected': 'Rejected',
      'trader.runs.orders': 'New orders',
      'trader.runs.output': 'Model output',
      'trader.runs.prompt': 'Prompt',
      'trader.runs.analysis': 'Analysis',
      'trader.runs.error': 'Error',
      'trader.runs.warnings': 'Warnings',
      'trader.runs.model': 'Model',
      'trader.runs.equity': 'Equity change',
      'trader.runs.trigger.manual': 'Manual',
      'trader.runs.trigger.auto': 'Scheduled',
      'trader.status.ok': 'OK',
      'trader.status.error': 'Error',
      'trader.principlesCurrent': 'Current principles',
      'trader.principlesHistory': 'History',
      'trader.principlesEmpty': 'No history',
      'trader.loading': 'Loading…',
      'trader.failed': 'Failed',
    'tab.quality': 'Quality',
    'quality.tab.backtest': 'Backtest',
    'quality.tab.prompt': 'Prompt versions',
    'quality.tab.ledger': 'Decision ledger',
    'quality.tab.cost': 'Model cost',
    'quality.backtest': 'Rule set backtest',
    'quality.backtestHint': 'Replays the rule set over the watchlist history; signals fill at the next open with 0.2% round-trip cost.',
    'quality.days': 'Last {n} sessions',
    'quality.runBacktest': 'Run backtest',
    'quality.compare': 'Backtest vs live',
    'quality.running': 'Running…',
    'quality.loading': 'Loading…',
    'quality.reload': 'Reload',
    'quality.backtestEmpty': 'Pick a rule set and window, then run the backtest.',
    'quality.meta': '{ruleSet} · version {version} · {days} sessions · {events} signals',
    'quality.totalReturn': 'Total return',
    'quality.maxDrawdown': 'Max drawdown',
    'quality.volatility': 'Volatility',
    'quality.trades': 'Trades',
    'quality.byWindow': 'By holding window',
    'quality.window': 'Window',
    'quality.judged': 'Judged',
    'quality.hitRate': 'Hit rate',
    'quality.avgExcess': 'Avg excess',
    'quality.coverage': 'Rules that need live data are excluded: {list}',
    'quality.live': 'Live tracking',
    'quality.liveMeta': 'Last 120 days: {runs} runs, {judged} judged, T+1 hit {rate}%',
    'quality.sampleMeta': 'Out of sample (pick batches): {batches} batches, T+5 hit {rate}%',
    'quality.prompt': 'Prompt version quality',
    'quality.promptHint': 'Groups audit scores and live hit rates by prompt hash; keep or roll back any version.',
    'quality.promptEmpty': 'Loading…',
    'quality.promptNoVersions': 'No comparable prompt versions yet.',
    'quality.version': 'Version',
    'quality.score': 'Audit score',
    'quality.runs': 'Runs',
    'quality.source': 'Source',
    'quality.actions': 'Actions',
    'quality.keep': 'Keep',
    'quality.rollback': 'Roll back',
    'quality.kept': 'Marked as preferred: ',
    'quality.rollbackConfirm': 'Roll {name} back to {version}? The current prompt is replaced; history is kept.',
    'quality.rolledBack': 'Rolled back to {version}',
    'quality.ledger': 'Decision ledger',
    'quality.ledgerHint': 'Combines task conclusions, pick batches and trade logs into weekly and monthly rollups.',
    'quality.export': 'Export CSV',
    'quality.exported': 'CSV exported',
    'quality.ledgerEmpty': 'Loading…',
    'quality.byMonth': 'Monthly',
    'quality.byWeek': 'Weekly',
    'quality.bucket': 'Bucket',
    'quality.decisions': 'Conclusions',
    'quality.turnover': 'Turnover',
    'quality.pickRate': 'Pick hit rate',
    'quality.cost': 'Model cost',
    'quality.costHint': 'Tracks tokens, latency and estimated cost per model call; alerts when the monthly budget is exceeded.',
    'quality.costEmpty': 'Loading…',
    'quality.monthCalls': 'Calls this month',
    'quality.monthTokens': 'Tokens this month',
    'quality.monthCost': 'Estimated cost',
    'quality.monthBudget': 'Monthly budget',
    'quality.noBudget': 'Not set',
    'quality.budgetLabel': 'Monthly budget (CNY)',
    'quality.saveBudget': 'Save budget',
    'quality.saving': 'Saving…',
    'quality.budgetInvalid': 'Budget must be a number >= 0',
    'quality.budgetSaved': 'Budget saved',
    'quality.overBudget': 'Over budget',
    'quality.byModel': 'By model',
    'quality.model': 'Model',
    'quality.calls': 'Calls',
    'quality.inputTokens': 'Input tokens',
    'quality.outputTokens': 'Output tokens',
    'quality.costNoCalls': 'No model calls this month yet.',
    'quality.recentCalls': 'Recent calls',
    'quality.callOk': 'OK',
    'quality.callFailed': 'Failed',
      'pick.sub.screen': 'Manual',
      'pick.sub.batches': 'Results',
          'pick.sub.rules': 'Rules',
      'pick.sub.score': 'Scorecard',
      'pick.rulesHint': 'Only enabled rules show up on the screen tab and in automatic batches',
      'pick.newRule': 'New rule',
      'pick.ruleName': 'Name',
      'pick.ruleDesc': 'One-line note',
      'pick.ruleDays': 'Hold days',
      'pick.ruleWindow': 'Score window',
      'pick.ruleGates': 'Hard gates',
      'pick.ruleWeights': 'Factor weights',
      'pick.ruleInvert': 'Inverted factors',
      'pick.ruleAmount': 'Min turnover',
      'pick.ruleAmplitude': 'Amplitude',
      'pick.ruleSectorTop': 'Top sectors',
      'pick.ruleSectorHeat': 'Sector heat',
      'pick.ruleResonance': 'Hot concepts',
      'pick.rulePb': 'Max PB',
      'pick.ruleMa20': 'Above MA20',
      'pick.ruleNet3': '3-day net inflow',
      'pick.ruleProfit': 'Positive PE',
      'pick.ruleConcept': 'Must be a hot concept',
      'pick.ruleSave': 'Save as new version',
      'pick.ruleSaved': 'Saved',
      'pick.ruleSame': 'No change, version kept',
      'pick.ruleHistory': 'History',
      'pick.ruleRestore': 'Restore',
      'pick.ruleRestored': 'Rolled back as',
      'pick.ruleEnabled': 'Enabled',
      'pick.ruleDisabled': 'Disabled',
      'pick.ruleMin': 'min',
      'pick.ruleMax': 'max',
      'pick.ruleEmpty': 'No rules yet',
      'pick.ruleEmptyHint': 'Create one, or re-enable a disabled rule',
      'pick.ruleVersion': 'Version',
      'pick.trend': 'Trend',
      'pick.volume': 'Volume',
      'pick.capital': 'Capital',
      'pick.ruleCurrent': 'Current',
      'pick.ruleEnable': 'Enable',
      'pick.ruleDeleteHint': 'Disabled rules stop screening; past batches keep their version',
      'pick.ruleDelete': 'Delete',
      'pick.ruleDeleteConfirm': 'Confirm delete',
      'pick.market': 'Markets',
      'pick.presets': 'Rules',
      'pick.options': 'Options',
      'pick.limit': 'Per batch',
      'pick.conceptOnly': 'Hot concepts only',
      'pick.excludeBearish': 'Defensive only in weak tape',
      'pick.auto': 'Auto-run after every close',
      'pick.run': 'Run screen',
      'pick.running': 'Screening…',
      'pick.previewTitle': 'Results',
      'pick.previewHint': 'Tick the names to track, then confirm',
      'pick.reasonRule': 'Rule',
      'pick.reasonModel': 'Pitch',
      'pick.dropReason': 'Drop',
      'pick.dropUnsure': 'Not picked by the model',
      'pick.confirmTrack': 'Track selected',
      'pick.cancelPreview': 'Screen again',
      'pick.selected': 'Selected',
      'pick.noPitch': 'No pitch returned',
      'pick.pitchRules': 'By rules',
      'pick.reviewPartial': 'Review: conservative',
      'pick.reviewLabel': 'Review: ',
      'pick.detail': 'Thresholds',
      'pick.hideDetail': 'Hide',
      'pick.reportTitle': 'Screen report',
      'pick.reportTemplate': 'Template: ',
      'pick.weights': 'Weights',
      'pick.empty': 'No batches yet',
      'pick.emptyHint': 'Pick markets and rules, then run a screen — or wait for the close.',
      'pick.score': 'Score',
      'pick.sortScore': 'Rank score',
      'pick.techFace': 'Tech',
      'pick.techHint': 'Tech score is an absolute ±100 pattern score for reference only; it does not affect ranking',
      'pick.historyScore': 'History',
      'pick.manualScore': 'Manual',
      'pick.historyHint': 'Technical score stored when the batch was screened (±100)',
      'pick.manualHint': 'Latest manual score (this page only, not saved to the batch)',
      'pick.noManualScore': 'Not computed',
      'pick.techPct': 'Tech score at {pct}th percentile (lower is stronger)',
      'pick.grade': 'Grade',
      'pick.excess': 'Excess',
      'pick.members': 'Picks',
      'pick.newBadge': 'new',
      'pick.delete': 'Delete',
      'pick.confirmDelete': 'Confirm',
      'pick.recalc': 'Recalculate',
      'pick.refresh': 'Refresh',
      'pick.refreshHint': 'Backfill the missing closes and recalculate the grade',
      'pick.refreshIdle': 'Updated automatically after the close; manual backfill only when tracking days are missing',
      'pick.refreshing': 'Refreshing',
      'pick.refreshed': 'Refreshed',
      'pick.refreshAlready': 'Already updated today',
      'pick.refreshNoBar': 'Close not published yet, retry later',
      'tips.button': 'Advice',
      'tips.title': 'Trade tips',
      'tips.now': 'Right now',
      'tips.do': 'What to do',
      'tips.levels': 'Key levels',
      'tips.order': 'Conditional order',
      'tips.copy': 'Copy',
      'tips.copied': 'Copied',
      'tips.invalidate': 'When to stop',
      'tips.hint': 'Conditional orders are text for now: copy it into the Conditions page. Binding an order to a single stock lands next version.',
      'tips.urgencyToday': 'Today',
      'tips.urgencyWeek': 'This week',
      'tips.urgencyWait': 'Wait for signal',
      'tips.loading': 'Calculating…',
      'tips.noLevels': 'No key levels yet',
      'tips.copyOrder': 'Copy order',
      'tips.pitch': 'Why now',
      'tips.createCondition': 'Create alert',
      'tips.conditionCreated': 'Alert created — view it under Conditions',
      'tips.conditionFailed': 'Create failed: ',
      'tips.hitRate': 'Hit rate',
      'tips.records': 'records',
      'pick.refreshClosed': 'This batch has finished tracking',
      'pick.tracking': 'Tracking',
      'pick.closed': 'Closed',
      'pick.deleted': 'Deleted',
      'pick.noMembers': 'No members in this batch',
      'pick.addToWatch': 'Add to watchlist',
      'pick.computeScore': 'Compute score',
      'pick.computeScoreHint': 'Recalculate the ±100 technical score with current data (this page only, not saved to the batch)',
      'pick.computing': 'Computing…',
      'pick.addedWatch': 'In watchlist',
      'pick.bench': 'Benchmark',
      'pick.missingBench': '{count} sample(s) skipped: benchmark data missing',
      'pick.benchBoth': 'Bench 500 / 2000',
      'pick.afterGate': 'After gates',
      'pick.triggerAuto': 'Auto batch',
      'pick.triggerManual': 'Manual batch',
      'pick.colIndex': '#',
      'pick.colName': 'Stock',
      'pick.colReason': 'Rationale',
      'pick.funnel': 'Funnel',
      'pick.pool': 'Universe',
      'pick.runSummary': 'Took',
      'pick.entry': 'Entry',
      'pick.presetCol': 'Rule',
      'pick.return': 'Return',
      'pick.hit': 'Hit rate',
      'pick.advice': 'Advice',
      'pick.adviceExpand': 'Loosen',
      'pick.adviceTighten': 'Tighten',
      'pick.adviceKeep': 'Keep',
      'pick.insufficient': 'Too few samples',
      'pick.calibration': 'Grade calibration',
      'pick.calibHint': 'Checks whether higher grades really earned higher excess',
      'pick.gradeCol': 'Grade',
      'pick.batchesCol': 'Batches',
      'pick.ruleCol': 'Rule',
      'pick.samplesCol': 'Samples',
      'pick.calibExcess': 'Avg excess',
      'pick.calibThin': 'Too few samples',
      'pick.drift': 'Data drift',
      'pick.driftHint': 'PSI of the candidate pool vs the previous batch; above 0.25 the scores are not comparable',
      'pick.drift.stable': 'stable',
      'pick.drift.watch': 'watch',
      'pick.drift.alert': 'drifted',
      'pick.drift.unknown': 'no data',
      'pick.ruleVersion': 'Rule version',
      'pick.ruleVersionHint': 'Versions are scored separately once thresholds change',
      'pick.versionCol': 'Ver',
      'pick.exitPolicy': 'Exit policy',
      'pick.exitPolicyHint': 'Re-runs the same batches under four exit rules',
      'pick.exit.hold': 'Hold to window',
      'pick.exit.tp': 'Take profit +12%',
      'pick.exit.sl': 'Stop loss -8%',
      'pick.exit.both': 'Either first',
      'pick.factorIc': 'Factor IC',
      'pick.factorIcHint': 'Rank correlation of factor vs realised return; |t| >= 2 is significant',
      'pick.tipStats': 'Advice hit rate',
      'pick.tipStatsHint': 'T+1 direction of actionable advice; trims scored inversely; noise band ±0.3%',
      'pick.tipKind': 'By type',
      'pick.tipWeek': 'By week (start)',
      'pick.tipTTrade': 'T-trade',
      'pick.tipTrim': 'Trim',
      'pick.tipAdd': 'Add',
      'pick.tipAvg': 'Avg directional return',
      'pick.tipEmpty': 'No advice records yet: only T-trade / trim / add are logged, and they count after T+1.',
      'pick.factor.trend': 'Trend',
      'pick.factor.volume': 'Volume',
      'pick.factor.capital': 'Capital',
      'pick.factor.amp': 'Amplitude',
      'pick.sensitivity': 'Sensitivity',
      'pick.topN': 'Top N',
      'pick.significant': 'significant',
      'pick.notSignificant': 'not significant',
      'pick.trackNow': 'Update tracking',
      'pick.autoHint': 'Auto: screen at 15:10, track at 15:25 on trading days',
      'pick.taskPrefix': 'Runs as scheduled tasks: ',
      'pick.taskDisabled': 'disabled',
      'pick.taskMissing': 'No screening task yet — add a "Pick after close" task on the Tasks tab',
      'pick.taskManual': 'You can also run it from the Tasks tab, or screen manually above',
      'pick.noPreset': 'Pick at least one rule',
      'pick.noMarket': 'Pick at least one market',
      'pick.windowDays': 'Track days',
      'pick.latest': 'Latest batch',
      'task.title': 'Scheduled tasks',
          'task.editTitle': 'Edit task',
          'task.newTitle': 'New task',
          'task.modalHint': 'Changes apply after saving; cancel discards them',
      'task.new': 'New task',
      'task.edit': 'Edit',
      'task.delete': 'Delete',
      'task.confirmDelete': 'Confirm',
      'task.run': 'Run',
      'task.running': 'Running…',
      'task.enabled': 'Enabled',
      'task.disabled': 'Disabled',
      'task.next': 'Next',
      'task.never': 'Not scheduled',
      'task.noTasks': 'No tasks yet — create one',
      'task.name': 'Name',
      'task.type': 'Type',
      'task.cron': 'Cron',
      'task.cronHint': 'Five fields, local time',
      'task.params': 'Parameters',
      'task.outputs': 'Outputs',
      'task.output.panel': 'Panel',
      'task.output.push': 'Push',
      'task.output.file': 'File',
      'task.output.webhook': 'Webhook',
      'task.webhookUrl': 'Task webhook URL',
      'task.result': 'Result',
      'task.viewReport': 'View report',
      'task.viewBatch': 'View batch',
      'task.noReport': 'No report yet',
      'task.runOk': 'OK',
      'task.runFail': 'Failed',
      'task.history': 'History',
      'task.back': 'Back',
      'task.allHistory': 'All history',
      'report.open': 'Watch report',
      'report.title': 'Watch report',
      'report.subtitle': 'Pick a run on the left; read, review and compare on the right',
      'report.close': 'Close',
      'report.empty': 'No runs yet',
      'report.pick': 'Pick a run on the left',
      'report.loading': 'Loading…',
      'report.error': 'This run cannot be reviewed yet',
      'report.noDecisions': 'No stock decisions found in this report',
      'report.noSuggestions': 'No optimisation hints yet',
      'audit.score': 'Audit score',
      'audit.grade': 'Grade',
      'audit.pending': 'Pending',
      'audit.coverage': 'Judged',
      'audit.graded': 'Scored runs',
      'audit.optimize': 'Optimise prompt',
      'audit.loading': 'Building diff…',
      'audit.undo': 'Undo this change',
      'audit.applied': 'Applied — undo available',
      'audit.undone': 'Last change undone',
      'audit.proposal': 'Prompt diff',
      'audit.unsupported': 'No suggestion available',
      'audit.confirm': 'Apply',
      'audit.cancel': 'Cancel',
      'audit.appendOnly': 'Appends audit rules only; nothing is removed. Applies immediately.',
      'report.decisions': 'Stock judgements',
      'report.price': 'Entry',
      'report.action': 'Action',
      'report.task': 'Task',
      'report.judged': 'Judged',
      'report.pending': 'Pending',
      'report.avgExcess': 'Avg excess',
      'report.dimension.direction': 'Direction',
      'report.dimension.stock': 'Beat benchmark',
      'report.dimension.market': 'Market call',
      'report.call.up': 'Bullish',
      'report.call.down': 'Bearish',
      'report.call.none': 'No call',
      'report.byAction': 'By action',
      'report.byTask': 'By task',
      'report.suggestions': 'Optimisation hints',
      'report.statsTitle': 'History stats',
      'report.refresh': 'Recompute',
      'report.runs': 'reports',
      'report.daysUnit': 'days',
      'report.allTasks': 'All tasks',
      'report.tab.report': 'Report',
      'report.tab.review': 'Review',
      'report.tab.stats': 'Stats',
      'task.historyTitle': 'Run history',
      'task.hint': 'Each task has its own schedule; run it any time',
      'task.historyHint': 'Filter by task type, click a run to see the output',
      'task.historyEmpty': 'No runs yet',
      'task.filterType': 'Task type',
      'task.filterAll': 'All types',
      'task.filterCount': 'runs',
      'task.filterTotal': 'total',
      'task.filterEmpty': 'No runs of this type',
      'task.runDetail': 'Run detail',
      'task.output': 'Full output',
      'task.trigger': 'Trigger',
      'task.duration': 'Duration',
      'task.status.ok': 'OK',
      'task.status.quiet': 'Quiet',
      'task.status.error': 'Failed',
      'task.trigger.manual': 'Manual',
      'task.trigger.key': 'Key slot',
      'task.trigger.jump': 'Threshold',
      'task.trigger.quiet': 'Quiet',
      'task.trigger.scheduled': 'Scheduled',
      'anomaly.title': 'Anomaly monitor',
      'anomaly.enabled': 'Enable monitor',
      'anomaly.jump': 'Jump threshold (pp)',
      'anomaly.volume': 'Volume ratio threshold',
      'anomaly.cooldown': 'Cooldown (min)',
      'anomaly.push': 'Push on anomaly',
      'anomaly.market': 'Include market moves',
      'anomaly.check': 'Check now',
      'anomaly.checking': 'Checking…',
      'anomaly.clear': 'Clear alerts',
      'anomaly.confirmClear': 'Confirm clear',
      'anomaly.empty': 'No alerts yet',
      'anomaly.found': 'Found',
      'anomaly.none': 'No new anomaly',
      'anomaly.settings': 'Settings',
      'anomaly.countSuffix': '',
      'anomaly.cleared': 'Alerts cleared',
      'anomaly.rulesHint':
        'Limit up/down alerts follow the seal state: one alert while it stays sealed, one when it opens and one more when it re-seals. Volume and 20-day high/low alert once per day. Jumps and market moves keep the cooldown.',
  'anomaly.condTitle': 'Conditional alerts',
  'anomaly.condNew': 'New rule',
  'anomaly.condEmpty': 'No conditional rules yet. Combine indicators (change %, volume ratio, RSI, gap, sector move...) and get alerts with cooldown and a daily cap.',
  'anomaly.condName': 'Name',
  'anomaly.condScope': 'Scope',
  'anomaly.condScope.stock': 'Watchlist',
  'anomaly.condScope.market': 'Index',
      'anomaly.condCodes': 'Stocks (empty = all watchlist, comma separated)',
      'anomaly.condCodesPh': 'e.g. 600570,002460',
  'anomaly.condValid': 'Valid window',
  'anomaly.condFrom': 'from',
  'anomaly.condTo': 'to',
  'anomaly.condDaily': 'Daily cap',
  'anomaly.condCooldown': 'Cooldown (min)',
  'anomaly.condChannel': 'Channel',
  'anomaly.condChannelFollow': 'Follow global',
  'anomaly.condTree': 'Condition tree',
  'anomaly.condAdd': 'Add condition',
  'anomaly.condAddGroup': 'Add group',
  'anomaly.condRemove': 'Remove',
  'anomaly.condTest': 'Test',
  'anomaly.condTestResult': 'Matched',
  'anomaly.condTestEmpty': 'Nothing matches the current snapshot',
  'anomaly.condHint': 'AND needs every item; OR needs one. Groups can nest two levels.',
  'anomaly.condDeleteConfirm': 'Delete this conditional rule?',
  'anomaly.condSaved': 'Conditional rule saved',
  'anomaly.condDeleted': 'Conditional rule deleted',
  'app.edit': 'Edit',
  'app.delete': 'Delete',
      'review.title': 'Review',
      'review.days': 'Lookback',
      'review.judged': 'Samples',
      'review.rate': 'Hit rate',
      'review.avgExcess': 'Avg excess',
      'review.actions': 'By action',
      'review.records': 'Records',
      'review.empty': 'Not enough history yet',
      'review.loading': 'Calculating…',
      'review.refresh': 'Refresh',
      'review.pending': 'Pending',
      'review.excess': 'Excess',
      'app.scanNow': 'Scan now',
      'app.refresh': 'Refresh',
      'app.add': 'Add symbol',
      'app.cancel': 'Cancel',
      'app.settings': 'Scan settings',
      'app.save': 'Save',
      'app.saving': 'Saving…',
      'app.remove': 'Remove',
  'app.undo': 'Undo',
      'app.confirmRemove': 'Confirm',
      'app.disclaimer': 'Quotes come from public Eastmoney endpoints. Rule-based hints are for research only, not investment advice.',
      'market.title': 'Market',
      'market.regime.strong': 'Strong',
      'market.regime.up': 'Firm',
      'market.regime.flat': 'Range',
      'market.regime.down': 'Soft',
      'market.regime.weak': 'Weak',
      'market.sentiment': 'Sentiment',
      'market.leaders': 'Leading concepts',
  'market.leadersClosed': 'Last close',
      'market.tipLead': 'Top movers',
      'market.tipEmpty': 'No constituents',
      'market.above': 'SSE above MA20',
      'market.below': 'SSE below MA20',
      'market.hkLabel': 'HK sentiment',
      'market.hkAbove': 'HSTECH above MA20',
      'market.hkBelow': 'HSTECH below MA20',
      'market.usLabel': 'US sentiment',
      'market.usAbove': 'IXIC above MA20',
      'market.usBelow': 'IXIC below MA20',
      'market.auto': 'Auto',
      'market.autoQuotes': 'Prices every 10 min on trading days',
      'market.autoEvery': 'Prices every {min} min on trading days',
      'market.autoOff': 'Auto refresh off',
      'market.lastRefresh': 'Last refresh',
      'market.refreshQuotes': 'Refresh prices',
      'market.refreshQuotesHint': 'Updates price and change only',
      'market.refreshNews': 'Refresh news',
      'market.refreshNewsHint': 'Refetch watchlist news',
      'news.updated': 'Updated',
      'news.never': 'Not yet',
      'news.refresh': 'Refresh news',
      'empty.title': 'No symbols yet',
      'empty.desc': 'Enter a ticker or name to track quotes, related concepts, peers and news.',
      'add.placeholder': 'Ticker or name, e.g. 600519 / Kweichow Moutai',
      'add.submit': 'Add',
      'add.adding': 'Adding…',
      'add.notFound': 'No matching A-share found',
      'list.title': 'Watchlist',
  'list.sort': 'Sort',
  'list.sort.default': 'Added',
  'list.sort.score': 'Score',
  'list.sort.change': 'Change',
  'list.sort.price': 'Price',
  'hold.title': 'Holding',
  'hold.watchSection': 'Watchlist',
  'hold.section': 'Positions',
  'hold.upgrade': 'Move to holdings',
  'hold.upgradeHint': 'Enter quantity and cost to move it into the holdings list',
  'hold.upgradeTitle': 'Move to holdings',
  'hold.upgraded': 'Moved to holdings',
  'hold.demote': 'Back to watchlist',
  'hold.demoteHint': 'Leaves the holdings list, stays in the watchlist',
  'hold.demoteConfirm': 'Move back to the watchlist? The position will be cleared, the stock stays watched.',
  'hold.demoteShort': 'Confirm',
  'app.invalid': 'Invalid',
  'hold.demoted': 'Moved back to watchlist',
  'hold.lockedHint': 'A held stock cannot be removed; move it back to the watchlist first',
  'hold.qty': 'Quantity',
  'hold.qtyShort': 'Qty',
  'hold.cost': 'Cost',
  'hold.value': 'Value',
  'hold.pnl': 'P/L',
  'hold.pnlShort': 'P/L',
  'hold.weight': 'Weight',
  'hold.note': 'Note',
  'hold.noteHint': 'Optional, e.g. breakout buy',
  'hold.edit': 'Edit holding',
  'hold.trade': 'Record trade',
  'hold.save': 'Save',
  'hold.cancel': 'Cancel',
  'hold.remove': 'Clear holding',
  'hold.none': 'No holding yet. Enter quantity and cost to see P/L and position advice.',
  'hold.planAdd': 'Add {n} shares',
  'hold.planReduce': 'Cut {n} shares',
  'hold.planHold': 'Keep current size',
  'hold.invalidation': 'Invalidation',
  'hold.sellable': '{n} sellable (T+1)',
  'hold.buy': 'Buy',
  'hold.sell': 'Sell',
  'hold.price': 'Price',
  'hold.amount': 'Quantity',
  'hold.saveTrade': 'Save trade',
  'hold.tradeHint': 'Trades fold into the average cost and are scored against the live advice.',
  'hold.risk': 'Risk',
  'hold.riskTitle': 'Portfolio risk',
  'hold.single': 'Single-name HHI',
  'hold.industry': 'Industry HHI',
  'hold.correlation': '60d correlation',
  'hold.maxCorr': 'max {n}',
  'hold.effectiveN': '{n} effective names',
  'hold.drawdown': 'Max drawdown',
  'hold.volatility': 'Volatility (ann.)',
  'hold.tradeStats': 'Trades',
  'hold.avgDeviation': 'avg deviation {n}%',
  'hold.top': 'Top holdings',
  'hold.emptyRisk': 'No holdings yet — record a position to compute portfolio risk.',
  'hold.loading': 'Calculating…',
  'hold.trades': 'Recent trades',
  'hold.removeTrade': 'Delete trade',
  'hold.advice': 'Advice then',
      'list.empty': 'Watchlist is empty',
      'detail.none': 'Select a symbol to see the suggestion',
      'forecast.title': 'Forecast & key levels',
      'forecast.chart': 'Intraday candles',
      'forecast.chartHint': 'Red dashed = resistance, green dashed = support, grey = pivot; amber dashed = close of the hovered bar (latest price when idle), grey horizontal = cursor price.',
      'forecast.chartLoading': 'Loading intraday bars…',
      'forecast.chartEmpty': 'No intraday data',
      'forecast.chartFailed': 'Failed to load intraday bars',
      'forecast.chartLegend': 'resistance / support / pivot',
      'forecast.bias.long': 'Bullish',
      'forecast.bias.short': 'Bearish',
      'forecast.bias.neutral': 'Neutral',
      'forecast.atr': 'ATR',
      'forecast.mustUp': 'Up 100',
      'forecast.mustDown': 'Down -100',
      'forecast.neutralPoint': 'Neutral 0',
      'forecast.plan': 'Intraday plan',
      'forecast.longTrigger': 'Long trigger',
      'forecast.longTarget': 'Long target',
      'forecast.shortTarget': 'Short target',
      'forecast.stop': 'Stop',
      'forecast.pivot': 'Pivot',
      'forecast.levels': 'Key levels',
      'forecast.near': 'Now',
      'forecast.resistance': 'Resistance',
      'forecast.support': 'Support',
      'forecast.strong': 'Strong',
      'forecast.medium': 'Medium',
      'forecast.weak': 'Weak',
      'forecast.horizon': 'Price forecast',
      'forecast.days5': '5 sessions',
      'forecast.days30': '30 sessions',
      'forecast.range': 'Range',
      'forecast.confidence.high': 'High confidence',
      'forecast.confidence.medium': 'Medium confidence',
      'forecast.confidence.low': 'Low confidence',
      'forecast.reasons': 'Reasons',
      'forecast.bull': 'Bullish',
      'forecast.bear': 'Bearish',
      'forecast.noReasons': 'No strong signal yet',
      'forecast.scoreNote': 'Composite rule score: positive = bullish, negative = bearish. Quantitative reference only.',
      'detail.advice': 'Suggestion',
      'detail.reasons': 'Why',
      'detail.risks': 'Risks',
      'detail.technical': 'Technicals',
      'detail.concepts': 'Related concepts',
      'detail.peers': 'Peers',
      'detail.news': 'News',
      'detail.noNews': 'No news',
      'detail.extras': 'Funds · Chips · Signals',
      'extras.fundFlow': 'Fund flow',
      'extras.chip': 'Chip distribution',
      'extras.signals': 'Technical signals',
      'extras.noFundFlow': 'No fund-flow data',
      'extras.noChip': 'No chip data (requires stock-sdk connector)',
      'extras.noSignals': 'No signals (requires stock-sdk connector)',
      'extras.refresh': 'Refresh funds/chips/signals',
      'extras.profitRatio': 'Profitable holders',
      'extras.avgCost': 'Avg cost',
      'extras.costRange': '90% cost range',
      'extras.range70': '70% cost range',
      'extras.concentration': 'Concentration',
      'extras.mainNet': 'Main net inflow',
      'extras.loading': 'Loading…',
      'detail.noPeers': 'No peer data',
      'detail.noBoards': 'No concept data',
      'detail.support': '20d support',
      'detail.resistance': '20d resistance',
      'detail.ma5': 'MA5',
      'detail.ma10': 'MA10',
      'detail.ma20': 'MA20',
      'detail.ma60': 'MA60',
      'detail.rsi': 'RSI(14)',
      'detail.volRatio': 'Volume ratio',
      'detail.fiveDay': '5d change',
      'detail.twentyDay': '20d change',
      'detail.position': 'Position',
      'detail.score': 'Score',
      'detail.confidence': 'Confidence',
      'detail.industry': 'Industry',
      'confidence.high': 'High',
      'confidence.medium': 'Medium',
      'confidence.low': 'Low',
      'action.add': 'Add',
      'action.hold': 'Hold',
      'action.watch': 'Wait',
      'rating.bull': 'Bullish',
      'rating.flat': 'Flat',
      'rating.bear': 'Bearish',
      'action.trim': 'Trim',
      'action.flat': 'Flat',
  'action.avoid': 'Avoid',
      'news.pos': 'Positive',
      'news.neg': 'Negative',
      'news.neutral': 'Neutral',
      'error.load': 'Failed to load data',
      'error.retry': 'Retry',
      'settings.cron': 'Cron expression',
      'settings.cronHint': 'Five fields, local time, e.g. */10 9-15 * * 1-5',
      'settings.auto': 'Enable scheduled scan',
      'settings.news': 'Fetch stock news while scanning',
      'settings.autoQuotes': 'Auto refresh prices',
      'settings.autoQuoteMin': 'Refresh interval (minutes)',
      'settings.autoQuotesHint': 'Batch-updates prices during trading hours; does not recompute advice',
      'settings.scanName': 'Scheduled full scan',
      'settings.scanDesc': 'Refreshes every watchlist item on schedule and recomputes advice, forecast and boards; disable to scan manually.',
      'settings.model': 'Default model',
      'settings.modelHint': 'Used by task agents that do not pin a model. Leave empty to follow the DSH default.',
      'settings.modelProvider': 'Provider',
      'settings.modelName': 'Model',
      'settings.modelFollow': 'Follow DSH default',
      'settings.modelDefault': 'DSH default',
      'settings.modelDefaultNone': 'No DSH default model selected',
      'settings.scanEvery': 'Scan interval',
      'settings.scanEveryHint': 'Full scan repeats at this interval during trading hours (09:30–11:30, 13:00–16:00); minimum 5 minutes.',
      'settings.holdScan': 'Holdings every',
      'settings.watchScan': 'Watchlist every',
      'settings.scanSplitHint': 'Holdings and watchlist refresh on their own intervals inside trading hours; holdings win when both are due.',
      'settings.newsTitle': 'News fetching',
      'settings.newsDesc': 'Fetches recent news per stock for the detail page, news rules, AI analysis and reports.',
      'settings.newsOnSchedule': 'Scheduled refresh',
      'settings.newsScheduleHint': 'same cadence as full scans',
      'settings.newsOnPreMarket': 'Pre-market refresh',
      'settings.newsManualAlways': 'Manual scans, price/news refresh and opening a stock always fetch news.',
      'settings.newsScope.all': 'All stocks',
      'settings.newsScope.hold': 'Holdings only',
      'settings.newsScope.watch': 'Watchlist only',
      'settings.preMarketAt': 'Refresh time',
      'settings.quotesName': 'Auto refresh prices',
      'settings.quotesDesc': 'Updates price and change on an interval during trading hours without recomputing advice or forecast.',
      'settings.quotesEvery': 'Interval',
      'settings.saved': 'Settings saved',
      'settings.title': 'Settings',
      'settings.scoringOpen': 'Scoring rules',
      'scoring.title': 'Scoring rules',
      'scoring.lead': 'The rules currently in force; numbers track your rule edits',
      'scoring.step.gate': 'Hard gates',
      'scoring.step.percentile': 'Percentile',
      'scoring.step.industry': 'Industry neutral',
      'scoring.step.weight': 'Weighted',
      'scoring.step.bonus': 'Theme bonus',
      'scoring.step.rank': 'Rank',
      'scoring.step.enrich': 'Shortlist',
      'scoring.step.review': 'LLM review',
      'scoring.stockTitle': 'Stock score (0-100)',
      'scoring.stockHint': 'Ranks candidates that already passed the gates; never filters',
      'scoring.trend': 'Trend',
      'scoring.volume': 'Volume',
      'scoring.capital': 'Capital',
      'scoring.missing': 'A missing factor enters at a neutral 0.5 and keeps its weight so scores stay comparable; two or more missing drops the stock, with a downstream fallback when candidates are scarce. Gaps are listed in partial.',
      'scoring.twoScales': 'Two rulers: this 0-100 decides the ranking; the technical score is a separate +/-100 scale shown in the batch table and detail only, never used for ranking.',
      'scoring.bonusTitle': 'Theme bonus',
      'scoring.bonusHint': 'Up to 8 points, only to break ties',
      'scoring.cardTitle': 'Batch scorecard',
      'scoring.cardHint': 'One point per trading day; primary window defaults to T+5',
      'scoring.excess': 'Excess return',
      'scoring.hitRate': 'Hit rate',
      'scoring.drawdown': 'Drawdown',
      'scoring.consistency': 'Window consistency',
      'scoring.cardMeta': 'round-trip cost {cost}% · noise band {noise}pp · tracked {track} trading days',
      'scoring.grades': 'Grades',
      'scoring.regimeTitle': 'Market score',
      'scoring.regimeHint': 'Does not rank stocks; drives the weak-market downgrade and conflict checks',
      'scoring.rulesTitle': 'Weights per rule',
      'scoring.rulesHint': 'Editing a rule changes this table; hover for its gates',
      'scoring.colName': 'Rule',
      'scoring.colWeight': 'Trend / Volume / Capital / Amp',
      'scoring.colHold': 'Hold',
      'scoring.note': 'Scores are only comparable inside one batch: percentiles are computed on that batch pool, falling back to the whole pool when an industry has fewer than 3 names; a different data source (eastmoney vs sina fallback) shifts the base, so cross-batch comparison is approximate.',
      'scoring.tab.stock': 'Stock score',
      'scoring.tab.batch': 'Batch scorecard',
      'scoring.tab.regime': 'Market score',
      'scoring.tab.rules': 'Rules & gates',
      'scoring.mode.pro': 'Technical',
      'scoring.mode.plain': 'Plain',
      'scoring.modeHint': 'Same facts, two ways to say them',
      'scoring.dataTitle': 'Gates & data',
      'scoring.dataHint': 'Read from current settings; changes apply immediately',
      'scoring.data.quotes': 'Quote refresh',
      'scoring.data.anomaly': 'Anomaly watch',
      'scoring.data.news': 'News refresh',
      'scoring.data.batch': 'Batch tasks',
      'scoring.data.push': 'Push',
      'scoring.data.every': 'every',
      'scoring.data.minutes': 'min',
      'scoring.data.items': 'items',
      'scoring.data.off': 'off',
      'scoring.data.jump': 'change',
      'scoring.data.volumeRatio': 'vol ratio',
      'scoring.data.cooldown': 'cooldown',
      'scoring.data.dailyMax': 'daily ≤',
      'scoring.data.batchValue': 'screen 15:10 / 16:00 / 17:30, track 15:25 / 16:05 / 17:35 on trading days · batches kept 30 days, runs kept 200',
      'scoring.loading': 'Loading…',
      'settings.subtitle': 'General · Model · Push channels · Data sources',
      'settings.general': 'General',
      'settings.detailLayout': 'Detail panel layout',
      'settings.detailLayoutHint': 'Open "Edit layout" to drag, hide or restore detail blocks; the layout is stored in plugin state and survives port changes.',
      'layout.advice': 'Rating & advice',
      'layout.forecast': 'Forecast & levels',
      'layout.holding': 'Holding & sizing',
      'layout.reasons': 'Rationale',
      'layout.technical': 'Technicals',
      'layout.concepts': 'Concepts',
      'layout.peers': 'Peers',
      'layout.news': 'News',
      'layout.extras': 'Funds & signals',
      'layout.reset': 'Reset',
      'layout.up': 'Move up',
      'layout.down': 'Move down',
      'layout.edit': 'Edit layout',
      'layout.modalHint': 'Drag the cards in the preview above to reorder; click × to send a block to the unused tray, click ＋ to bring it back. Blocks marked "half" sit two per row.',
      'layout.preview': 'Layout preview',
      'layout.previewHint': 'Drag a card to reorder',
      'layout.hidden': 'Unused',
      'layout.half': 'Half',
      'layout.full': 'Full',
      'layout.remove': 'Move to unused',
      'layout.add': 'Add to detail',
      'layout.hiddenEmpty': 'No hidden blocks',
      'layout.close': 'Done',
      'settings.vision': 'Vision',
      'settings.visionOk': 'Vision bridge available',
      'settings.visionMissing': 'Vision bridge unavailable (modlens engine not configured)',
      'settings.visionHint': 'Image import needs modlens; configure a Gemini or OpenAI-compatible vision model in the DSH plugin settings.',
      'settings.mcp': 'MCP data sources',
      'settings.mcpHint': 'Enabled stock-sdk MCP connectors add industry breadth, northbound flows, per-stock fund flow, chip distribution, limit-up pool, dragon-tiger list and technical signals; unregistered tools are skipped and the built-in fallback stays in place.',
      'settings.mcpRefresh': 'Refresh MCP status',
      'settings.mcpUnavailable': 'Host tools service unavailable — MCP data sources cannot be used',
      'settings.mcpReady': 'Registered',
      'settings.mcpMissing': 'Missing',
      'settings.mcpCalls': 'Calls',
      'settings.mcpOk': 'OK',
      'settings.mcpFailed': 'Failed',
      'settings.mcpLastError': 'Last error',
      'settings.mcpTool.get_industry_list': 'Industry boards',
      'settings.mcpTool.get_northbound_flow_summary': 'Northbound flows',
      'settings.mcpTool.get_individual_fund_flow': 'Stock fund flow',
      'settings.mcpTool.get_chip_distribution': 'Chip distribution',
      'settings.mcpTool.get_zt_pool': 'Limit-up pool',
      'settings.mcpTool.get_dragon_tiger_detail': 'Dragon-tiger list',
      'settings.mcpTool.get_kline_signals': 'Technical signals',
      'backup.title': 'Backup & restore',
      'backup.hint': 'One snapshot per day plus one before each batch write, keeping the newest 14. Restoring overwrites the current watchlist, tasks and settings.',
      'backup.create': 'Back up now',
      'backup.refresh': 'Refresh',
      'backup.restore': 'Restore',
      'backup.empty': 'No backups yet.',
      'backup.created': 'Backup created',
      'backup.restored': 'Restored: {stocks} stocks, {tasks} tasks',
      'backup.restoreConfirm1': 'Restore the snapshot “{name}”? The current state is backed up first.',
      'backup.restoreConfirm2': 'This overwrites the current watchlist, tasks and settings. Continue?',
      'backup.reason.daily': 'Daily',
      'backup.reason.batch': 'Before write',
      'backup.reason.manual': 'Manual',
      'backup.reason.before-restore': 'Before restore',
      'backup.reason.auto': 'Auto',
      'sources.hint': 'The fallback takes over when the primary fails; repeated failures trigger a short circuit breaker.',
      'settings.invalid': 'Invalid cron expression',
      'notice.added': 'Added, scanning…',
      'notice.removed': 'Removed',
      'notice.scanDone': 'Scan finished',
      'notice.deepScanDone': 'Full refresh finished',
      'notice.quotesRefreshed': 'Prices refreshed',
      'notice.newsRefreshed': 'News refreshed',
      'notice.newsRefreshedOne': 'Stock news refreshed',
      'app.deepScan': 'Full refresh',
      'app.deepScanHint': 'Clear K-line, board, peer and news caches, then scan again',
      'app.latestRefresh': 'Refreshed',
      'footer.updated': 'Updated',
      'detail.lateQuote': 'Delayed',
      'detail.fallbackSource': 'Primary feed unavailable — currently showing Tencent fallback quotes',
      'footer.stocks': 'quotes',
      'nav.hint': 'Watchlist and suggestions',
      'tab.backtest': 'Backtest',
      'bt.title': 'Portfolio backtest',
      'bt.sub': 'Replays strategies on the local daily bar store: signals at close, fills at next open, A-share/ETF T+1, one-price limit days skipped.',
      'bt.sync': 'Sync bar store',
      'bt.syncing': 'Syncing…',
      'bt.run': 'Run backtest',
      'bt.running': 'Running…',
      'bt.strategy': 'Strategy',
      'bt.days': 'Trading days',
      'bt.ruleSet': 'Rule set',
      'bt.cost': 'Capital and fees',
      'bt.initialCapital': 'Initial capital',
      'bt.maxPositions': 'Max positions',
      'bt.commissionPct': 'Commission %',
      'bt.minCommission': 'Min commission',
      'bt.stampDutyPct': 'Stamp duty % (sell)',
      'bt.slippagePct': 'Slippage %',
      'bt.oosSplit': 'In-sample ratio',
      'bt.empty': 'Pick a strategy and parameters, then run the backtest.',
      'bt.history': 'Backtest history',
      'bt.historyEmpty': 'No backtest runs yet.',
      'bt.syncDone': 'Bar sync finished',
      'bt.barsStatus': 'Local bars',
      'bt.equity': 'Equity curve',
      'bt.strategyLine': 'Strategy',
      'bt.benchmarkLine': 'Benchmark',
      'bt.trades': 'Trades',
      'bt.tradesEmpty': 'No trades in this range.',
      'bt.warnings': 'Notes',
      'bt.oos': 'In-sample / out-of-sample',
      'bt.oosIn': 'In-sample',
      'bt.oosOut': 'Out-of-sample',
      'bt.splitAt': 'Split date',
      'bt.model': 'Execution model',
      'bt.totalReturn': 'Total return',
      'bt.annualizedReturn': 'Annualized',
      'bt.benchmarkReturn': 'Benchmark return',
      'bt.excessReturn': 'Excess return',
      'bt.maxDrawdown': 'Max drawdown',
      'bt.sharpe': 'Sharpe',
      'bt.winRate': 'Win rate',
      'bt.profitLossRatio': 'Profit/loss ratio',
      'bt.tradesCount': 'Trades',
      'bt.avgPositions': 'Avg positions',
      'bt.exposure': 'Exposure',
      'bt.col.date': 'Date',
      'bt.col.code': 'Code',
      'bt.col.side': 'Side',
      'bt.col.price': 'Price',
      'bt.col.shares': 'Shares',
      'bt.col.amount': 'Amount',
      'bt.col.fee': 'Fee',
      'bt.col.pnl': 'P&L',
      'bt.side.buy': 'Buy',
      'bt.side.sell': 'Sell',
      'bt.period': 'Range',
    }

    const CSS = `
.sw-root{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;--sw-up:color-mix(in srgb,var(--dsw-alias-state-error-primary) 86%,#000);--sw-down:color-mix(in srgb,var(--dsw-alias-state-success-primary) 64%,#000);--sw-warn:var(--dsw-alias-state-warn-primary);--sw-quiet:var(--dsw-alias-state-idle-primary)}
body[data-ds-dark-theme] .sw-root{--sw-up:color-mix(in srgb,var(--dsw-alias-state-error-primary) 92%,#fff);--sw-down:var(--dsw-alias-state-success-primary)}
.sw-root *{box-sizing:border-box}
.sw-head{display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap;background:var(--dsw-alias-bg-base)}
.sw-mark{display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-brand-primary);flex:none}
.sw-titles{display:flex;flex-direction:column;min-width:0}
.sw-title{font-size:15px;font-weight:600;letter-spacing:.01em}
.sw-sub{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-head-actions{margin-left:auto;display:flex;align-items:center;gap:8px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.sw-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;cursor:pointer;transition:background .15s,border-color .15s,opacity .15s;white-space:nowrap}
.sw-btn:hover{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l2)}
.sw-btn:disabled{opacity:.55;cursor:default}
.sw-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
.sw-btn-primary:hover{background:var(--dsw-alias-button-primary-hover);border-color:transparent}
.sw-btn-ghost{background:transparent;border-color:transparent}
.sw-btn-ghost:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l1)}
.sw-btn-ghost:disabled{opacity:.45;color:var(--dsw-alias-label-tertiary)}
.sw-btn-sm{height:26px;padding:0 9px;font-size:12px;border-radius:8px}
.sw-icon-btn{width:30px;padding:0;flex:none}
.sw-market{display:flex;flex-wrap:wrap;align-items:stretch;gap:0;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);flex:none}
.sw-market-block{position:relative;flex:none;min-width:0}
.sw-leaders{display:flex;align-items:center;gap:10px;padding:7px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);min-width:0}
.sw-leaders-label{flex:none;font-size:10px;letter-spacing:.06em;color:var(--dsw-alias-label-tertiary);text-transform:uppercase}
.sw-leaders-stale{flex:none;font-size:10px;color:var(--dsw-alias-label-tertiary);border:1px solid var(--dsw-alias-border-l1);border-radius:4px;padding:0 4px;line-height:14px}
.sw-leaders-items{flex:1;min-width:0;display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(to right,#000 94%,transparent);mask-image:linear-gradient(to right,#000 94%,transparent)}
.sw-leaders-items::-webkit-scrollbar{display:none}
.sw-leader-chip{flex:none;display:inline-flex;align-items:baseline;gap:5px;padding:3px 8px;border-radius:999px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);font-size:11.5px;line-height:1.4;white-space:nowrap}
.sw-leader-name{color:var(--dsw-alias-label-secondary)}
.sw-leader-pct{font-weight:600;font-variant-numeric:tabular-nums}
.sw-leader-tip{position:absolute;z-index:30;width:236px;padding:8px 10px 9px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);box-shadow:0 14px 34px rgba(0,0,0,.28);display:flex;flex-direction:column;gap:6px}
.sw-leader-tip-head{display:flex;align-items:baseline;gap:6px}
.sw-leader-tip-name{font-size:12px;font-weight:650;color:var(--dsw-alias-label-primary)}
.sw-leader-tip-hint{font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-leader-tip-list{display:flex;flex-direction:column;gap:4px}
.sw-leader-tip-row{display:flex;align-items:baseline;gap:8px;font-size:11.5px}
.sw-leader-tip-code{flex:1;min-width:0;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-leader-tip-pct{flex:none;font-weight:600;font-variant-numeric:tabular-nums}
.sw-leader-tip-empty{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-mkt{display:flex;flex-direction:column;gap:1px;padding:9px 18px;border-right:1px solid var(--dsw-alias-border-l1);min-width:132px;flex:1 1 0}
.sw-mkt:last-child{border-right:none}
.sw-mkt-label{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-mkt-value{display:flex;align-items:baseline;gap:6px;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.sw-mkt-note{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-toast-undo{display:flex;align-items:center;gap:12px;pointer-events:auto;padding-right:8px}
.sw-toast-text{overflow:hidden;text-overflow:ellipsis}
.sw-toast-action{height:22px;padding:0 10px;border-radius:999px;border:1px solid var(--dsw-alias-brand-primary);background:transparent;color:var(--dsw-alias-brand-primary);font-size:11px}
.sw-toast-action:hover{background:var(--dsw-alias-brand-primary);color:#fff}
.sw-toast{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:60;max-width:80%;padding:7px 14px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);box-shadow:0 10px 30px rgba(0,0,0,.25);font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.sw-body{display:grid;grid-template-columns:312px minmax(0,1fr);flex:1;min-height:0;overflow:hidden}
.sw-col{display:flex;flex-direction:column;min-height:0;overflow:hidden}
.sw-col-screen{overflow:visible;flex:none}
.sw-col-left{border-right:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.sw-col-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin}
.sw-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px 6px}
.sw-list-title-wrap{display:flex;align-items:center;gap:8px;min-width:0}
.sw-sort{height:22px;padding:0 4px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);font-size:11px;cursor:pointer}
.sw-sort:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.sw-list-actions{display:flex;align-items:center;gap:6px;flex:none}
.sw-list-actions .sw-icon-btn{width:28px;height:28px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);padding:0}
.sw-list-actions .sw-icon-btn:hover{background:transparent;color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.sw-list-actions .sw-icon-btn:disabled{opacity:.45;color:var(--dsw-alias-label-secondary)}
.sw-list-title{font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-list-head{flex-wrap:wrap;row-gap:6px}
.sw-list-actions{margin-left:auto}
.sw-addbox{padding:0 12px 10px;position:relative}
.sw-field{display:flex;gap:6px}
.sw-input{flex:1;min-width:0;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;outline:none;transition:border-color .15s}
.sw-input:focus{border-color:var(--dsw-alias-brand-primary)}
.sw-input::placeholder{color:var(--dsw-alias-label-secondary)}
.sw-suggest{position:absolute;left:12px;right:12px;top:38px;z-index:40;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;overflow:hidden}
.sw-suggest-item{display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:pointer;font-size:13px}
.sw-suggest-item:hover,.sw-suggest-item[data-active='true']{background:var(--dsw-alias-bg-layer-2)}
.sw-suggest-code{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;margin-left:auto}
.sw-suggest-empty{padding:10px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-row{display:flex;flex-direction:column;align-items:stretch;gap:3px;padding:8px 36px 8px 16px;cursor:pointer;border-left:2px solid transparent;position:relative}
.sw-row:hover{background:var(--dsw-alias-bg-layer-1)}
.sw-row[data-active='true']{background:var(--dsw-alias-bg-layer-2);border-left-color:var(--dsw-alias-brand-primary)}
.sw-row-top{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
.sw-row-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.sw-row-name{flex:0 1 auto;max-width:calc(100% - 96px);min-width:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-row-code{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;letter-spacing:.02em}
.sw-row-code-line{display:flex;align-items:center;gap:6px;min-width:0}
.sw-row-num-inline{display:flex;align-items:baseline;gap:6px;font-variant-numeric:tabular-nums;flex:none;margin-left:auto}
.sw-row-bottom{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0}
.sw-row-advice{display:flex;align-items:center;gap:6px;min-width:0;justify-content:flex-end}
.sw-row-advice .sw-pill{cursor:default}
/* 评级：统一中性底 + 左侧色点，颜色只做方向提示，不跟行情涨跌色抢 */
.sw-rating{display:inline-flex;align-items:center;gap:5px;height:16px;padding:0 8px 0 6px;border-radius:5px;font-size:10px;font-weight:600;line-height:1;letter-spacing:.02em;white-space:nowrap;cursor:default;color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-label-primary) 7%,transparent)}
.sw-rating::before{content:'';flex:none;width:6px;height:6px;border-radius:50%;background:var(--rating-dot);box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent)}
.sw-rating[data-band='strong-bull']{--rating-dot:#C62828}
.sw-rating[data-band='bull']{--rating-dot:#EF5350}
.sw-rating[data-band='lean-bull']{--rating-dot:#FF8A80}
.sw-rating[data-band='flat']{--rating-dot:#9E9E9E}
.sw-rating[data-band='lean-bear']{--rating-dot:#A5D6A7}
.sw-rating[data-band='bear']{--rating-dot:#4CAF50}
.sw-rating[data-band='strong-bear']{--rating-dot:#1B5E20}
.sw-row-advice-text{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:190px}
.sw-row-price{font-size:13px;font-weight:600}
.sw-row-pct{font-size:11px}
.sw-row-remove{position:absolute;right:6px;top:50%;transform:translateY(-50%);opacity:0;transition:opacity .15s}
.sw-row{padding-right:16px}
.sw-row-hover{display:flex;align-items:center;gap:8px;flex:none;opacity:0;pointer-events:none;transition:opacity .1s}
.sw-row[data-active='true']:hover .sw-row-hover{opacity:1;pointer-events:auto;transition-delay:.5s}
.sw-row:focus-visible .sw-row-hover{opacity:1;pointer-events:auto;transition-delay:0s}
.sw-row-hover .sw-row-icon{width:24px;height:24px;padding:0;font-size:12px;line-height:1;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary)}
.sw-row-hover .sw-row-icon:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.sw-row-hover .sw-row-icon.sw-row-icon-danger{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);opacity:.75}
.sw-row-hover .sw-row-icon.sw-row-icon-danger:hover{opacity:1;border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);background:transparent}
.sw-section-pnl-wrap{display:flex;align-items:center;gap:8px;margin-left:auto}
.sw-section-pnl-wrap .sw-section-risk{margin-left:0}
.sw-row:hover .sw-row-remove{opacity:1}
.sw-pill{display:inline-flex;align-items:center;justify-content:center;padding:0 7px;height:18px;border-radius:6px;font-size:11px;font-weight:600;white-space:nowrap;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.sw-pill-up{color:var(--sw-up);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-pill-down{color:var(--sw-down);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-pill-warn{color:var(--sw-warn);background:color-mix(in srgb,var(--sw-warn) 16%,transparent)}
.sw-pill-quiet{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.sw-up{color:var(--sw-up)}
.sw-down{color:var(--sw-down)}
.sw-flat{color:var(--dsw-alias-label-secondary)}
.sw-empty{padding:28px 18px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px;display:flex;flex-direction:column;gap:6px;align-items:center}
.sw-settings-row{display:flex;flex-direction:column;gap:4px}
.sw-setting{display:flex;flex-direction:column;gap:6px;padding:10px 0;border-top:1px dashed var(--dsw-alias-border-l1)}
.sw-setting:first-of-type{border-top:0;padding-top:2px}
.sw-setting-head{display:flex;align-items:flex-start;gap:12px}
.sw-setting-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sw-setting-name{display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap;font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-primary)}
.sw-setting-field{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-setting-field .sw-input{flex:1;min-width:0}
.sw-setting-field .sw-input-sm{flex:none;width:88px;min-width:0}
.sw-setting-field input[type='time'].sw-input-sm{width:118px}
.sw-setting-field .sw-select.sw-input-sm{width:auto;min-width:104px}
.sw-setting-check{display:inline-flex;align-items:center;gap:6px;font-weight:400;cursor:pointer}
.sw-setting-check input{accent-color:var(--dsw-alias-brand-primary)}
.sw-setting-key{flex:none;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.sw-switch{position:relative;display:inline-flex;width:34px;height:20px;flex:none;cursor:pointer;margin-top:1px}
.sw-switch input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}
.sw-switch-track{position:relative;width:34px;height:20px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);transition:background .15s,border-color .15s}
.sw-switch-dot{position:absolute;left:3px;top:3px;width:12px;height:12px;border-radius:6px;background:var(--dsw-alias-label-secondary);transition:transform .15s,background .15s}
.sw-switch input:checked~.sw-switch-track{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.sw-switch input:checked~.sw-switch-track .sw-switch-dot{transform:translateX(14px);background:#fff}
.sw-backup-list{display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:220px;overflow:auto}
.sw-backup-row{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--dsw-alias-label-secondary);padding:4px 0;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.sw-backup-row:last-child{border-bottom:none}
.sw-backup-at{flex:1;min-width:0}
.sw-backup-reason{flex:0 0 auto;font-size:11px;padding:1px 6px;border-radius:5px;border:1px solid var(--dsw-alias-border-l1)}
.sw-backup-size{flex:0 0 auto;font-variant-numeric:tabular-nums}
.sw-fallback-note{color:var(--dsw-alias-state-warn-primary)}
.sw-late-badge{display:inline-flex;align-items:center;padding:0 4px;margin-left:4px;border-radius:4px;font-size:10px;line-height:15px;color:var(--dsw-alias-state-warn-primary);border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent);background:transparent;vertical-align:middle}
.sw-settings-label{font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-secondary)}
.sw-check{display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;user-select:none}
.sw-check input{accent-color:var(--dsw-alias-brand-primary);width:14px;height:14px;cursor:pointer}
.sw-source-row{display:flex;align-items:center;gap:8px;font-size:12px}
.sw-source-row .sw-check{flex:1;min-width:0}
.sw-source-row .sw-hint{flex:none;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-card-mcp .sw-card-title{display:flex;align-items:center;gap:6px}
.sw-mcp-refresh{margin-left:auto;width:26px;height:26px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);padding:0;cursor:pointer;font-size:12px}
.sw-mcp-refresh:hover{color:var(--dsw-alias-label-primary)}
.sw-mcp-refresh:disabled{opacity:.5;cursor:default}
.sw-mcp-list{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.sw-mcp-row{display:flex;align-items:center;gap:8px;font-size:12px;padding:3px 0;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.sw-mcp-row:last-child{border-bottom:none}
.sw-mcp-name{flex:1;min-width:0;color:var(--dsw-alias-label-primary)}
.sw-mcp-state{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-mcp-row[data-ok='true'] .sw-mcp-state{color:var(--dsw-alias-state-success-primary)}
.sw-mcp-row[data-ok='false'] .sw-mcp-state{color:var(--dsw-alias-state-warn-primary)}
.sw-mcp-foot{margin-top:8px;font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.5;word-break:break-word}
.sw-health{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:210px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-health-dot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px color-mix(in srgb, currentColor 18%, transparent)}
.sw-health-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-health[data-tone='ok']{color:var(--dsw-alias-state-success-primary)}
.sw-health[data-tone='warn']{color:var(--dsw-alias-state-warn-primary)}
.sw-health[data-tone='fail']{color:var(--dsw-alias-state-error-primary)}
.sw-health[data-tone='idle']{color:var(--dsw-alias-label-tertiary)}
.sw-health-rate{flex:none;font-variant-numeric:tabular-nums;font-size:11px;line-height:16px;padding:0 6px;border-radius:999px;background:color-mix(in srgb, currentColor 14%, transparent);color:var(--dsw-alias-label-secondary)}
.sw-health-rate[data-tone='ok']{color:var(--dsw-alias-state-success-primary)}
.sw-health-rate[data-tone='warn']{color:var(--dsw-alias-state-warn-primary)}
.sw-health-rate[data-tone='fail']{color:var(--dsw-alias-state-error-primary)}
.sw-divider{height:1px;background:var(--dsw-alias-border-l1);margin:2px 0}
.sw-import{display:flex;flex-direction:column;gap:12px;padding:14px 16px 20px;flex:1;min-height:0;overflow-y:auto}
.sw-tab-body .sw-import,.sw-tab-body>.sw-task-body,.sw-tab-body>.sw-pick,.sw-tab-body>.sw-catalog{padding:0}
.sw-task-body{display:flex;flex-direction:column;gap:12px;min-height:0}
.sw-report-slot{display:flex;flex-direction:column;flex:1;min-height:0}
.sw-import-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sw-import-head .sw-tab-head{flex:none;font-size:14px;font-weight:650;line-height:1.3;white-space:nowrap}
.sw-tabs{display:flex;gap:3px;background:var(--dsw-alias-bg-layer-2);padding:3px;border-radius:10px}
.sw-tab{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:4px 11px;border-radius:8px;cursor:pointer}
.sw-tab[data-active='true']{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600}
.sw-tabbar{display:flex;gap:2px;padding:0 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;overflow-x:auto;background:var(--dsw-alias-bg-base)}
.sw-tabbtn{display:flex;align-items:center;gap:6px;border:none;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;padding:9px 12px 7px;margin-bottom:-1px;cursor:pointer;white-space:nowrap}
.sw-tabbtn:hover{color:var(--dsw-alias-label-primary)}
.sw-tabbtn[data-active='true']{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary);font-weight:600}
.sw-tab-badge{min-width:16px;height:16px;border-radius:8px;background:var(--sw-up);color:#fff;font-size:10px;line-height:16px;text-align:center;padding:0 4px;font-variant-numeric:tabular-nums}
.sw-tab-body{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;padding:14px 16px 20px}
.sw-toolbar{display:flex;align-items:center;gap:10px;padding:8px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap;background:var(--dsw-alias-bg-base)}
.sw-toolbar-status{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.sw-toolbar-actions{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.sw-textarea{width:100%;min-height:150px;resize:vertical;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}
.sw-textarea:focus{border-color:var(--dsw-alias-brand-primary)}

.sw-em{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}
.sw-em-link{display:flex;flex-direction:column;gap:8px}
.sw-em-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.sw-em-divider{font-size:12px;opacity:.6;margin-top:6px;border-top:1px dashed var(--dsw-alias-border-l1);padding-top:10px}
.sw-em-cookie{min-height:76px;font-family:var(--dsw-alias-font-mono,ui-monospace,monospace);font-size:11px}
.sw-em-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-em-badge{font-size:11px;padding:2px 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 18%,transparent);color:var(--dsw-alias-state-success-primary,#22c55e)}
.sw-em-body{display:flex;flex-direction:column;gap:8px;flex:1;min-height:0}
.sw-em-list{flex:1;min-height:120px;max-height:340px;overflow-y:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:4px}
.sw-em-row{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:6px;cursor:pointer}
.sw-em-row:hover{background:var(--dsw-alias-bg-layer-2)}
.sw-em-name{font-weight:500}
.sw-em-code{font-family:var(--dsw-alias-font-mono,ui-monospace,monospace);font-size:11px;opacity:.65}
.sw-em-meta{font-size:11px;opacity:.7;margin-left:auto}
.sw-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:150px;border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer;text-align:center;padding:16px}
.sw-drop[data-active='true']{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
.sw-preview{display:flex;flex-direction:column;gap:6px}
.sw-preview-row{display:flex;align-items:center;gap:10px;padding:7px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-size:12px}
.sw-preview-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-preview-code{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.sw-import-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
.sw-import-title{font-size:15px;font-weight:600;line-height:1.3;white-space:nowrap}
.sw-import-tools{margin-left:auto;display:flex;align-items:center;gap:8px}
.sw-import-stack{display:flex;flex-direction:column;gap:8px;min-height:0}
.sw-import-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.sw-import-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;font-size:12px;cursor:pointer;min-width:0}
.sw-import-row+.sw-import-row{border-top:1px solid var(--dsw-alias-border-l1)}
.sw-import-row:hover{background:var(--dsw-alias-bg-layer-2)}
.sw-import-row .sw-preview-name{flex:1;min-width:0}
.sw-import-row .sw-preview-code{flex:none}
.sw-import-row .sw-pill{flex:none}
.sw-import-time{flex-basis:100%;margin-left:26px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-note{font-size:11px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.sw-note[data-tone='error']{color:var(--dsw-alias-state-error-primary)}
.sw-note[data-tone='warn']{color:var(--dsw-alias-state-warn-primary)}
.sw-task{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;flex-wrap:wrap}
.sw-task-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.sw-task-name{font-size:13px;font-weight:600}
.sw-run-link{appearance:none;border:0;padding:0;margin:0;background:transparent;font-family:inherit;text-align:left;color:inherit;cursor:pointer}
.sw-run-link:hover{color:var(--dsw-alias-brand-primary);text-decoration:underline;text-underline-offset:2px}
.sw-task-actions{display:flex;gap:6px;flex-wrap:wrap}
.sw-run-card{display:flex;flex-direction:column;gap:6px}
.sw-run-row{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);cursor:pointer;font:inherit;color:inherit}
.sw-run-row:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-interactive-bg-hover)}
.sw-run-status{flex:none;font-size:11px;line-height:18px;padding:0 8px;border-radius:10px;font-weight:600;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.sw-run-status[data-status='ok']{background:var(--dsw-alias-state-success-tertiary);color:var(--dsw-alias-state-success-primary)}
.sw-run-status[data-status='quiet']{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary)}
.sw-run-status[data-status='error']{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary)}
.sw-run-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sw-run-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sw-run-sub{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-run-pre{margin:0;padding:10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:1.65;white-space:pre-wrap;word-break:break-word;max-height:420px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}

.sw-sections{display:flex;flex-direction:column}
.sw-section-head{display:flex;align-items:center;gap:6px;padding:7px 14px 5px;cursor:pointer;user-select:none;color:var(--dsw-alias-label-secondary);font-size:11px;letter-spacing:.04em;text-transform:uppercase;position:sticky;top:0;background:var(--dsw-alias-bg-layer-1);z-index:2}
.sw-section-head:hover{color:var(--dsw-alias-label-primary)}
.sw-section-caret{transition:transform .15s ease;font-size:9px}
.sw-section-caret[data-open='true']{transform:rotate(90deg)}
.sw-section-title{font-weight:600}
.sw-section-count{opacity:.65}
.sw-section-pnl{margin-left:auto;font-weight:600;text-transform:none;letter-spacing:0}
.sw-section-hold{margin-top:4px;border-top:1px solid var(--dsw-alias-border-l1)}
.sw-section-risk{margin-left:auto;height:22px;padding:0 8px;font-size:11px;text-transform:none;letter-spacing:0}
.sw-section-pnl + .sw-section-risk{margin-left:8px}
.sw-row-pnl{margin-left:auto;font-weight:600}
.sw-hold-card{margin:0}
.sw-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.sw-card-head h3{margin:0;font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary)}
.sw-hold-actions{display:flex;gap:6px}
.sw-hold-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;padding:10px 14px 4px}
.sw-hold-cell{display:flex;flex-direction:column;gap:2px}
.sw-hold-cell span{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-hold-cell strong{font-size:14px}
.sw-hold-empty{padding:12px 14px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-hold-head{display:flex;align-items:center;gap:8px}
.sw-hold-plan{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 14px 12px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-plan-pill{padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;border:1px solid transparent}
.sw-pill-up{color:var(--sw-up);border-color:var(--sw-up)}
.sw-pill-down{color:var(--sw-down);border-color:var(--sw-down)}
.sw-pill-quiet{color:var(--dsw-alias-label-secondary);border-color:var(--dsw-alias-border-l1)}
.sw-hold-invalidation{opacity:.85}
.sw-tips-head{display:flex;align-items:center;gap:8px}
.sw-tips-title{font-size:14px;font-weight:650}
.sw-tips-title[data-tone='up']{color:var(--sw-up)}
.sw-tips-title[data-tone='down']{color:var(--sw-down)}
.sw-tips-urgency{font-size:10px;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-tips-sec{display:flex;flex-direction:column;gap:6px}
.sw-tips-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-tips-chips{display:flex;flex-wrap:wrap;gap:6px}
.sw-tips-levels{display:flex;flex-direction:column;gap:4px}
.sw-tips-level{display:grid;grid-template-columns:76px minmax(0,1fr);gap:8px;align-items:baseline}
.sw-tips-price{font-variant-numeric:tabular-nums;font-weight:600}
.sw-tips-level-why{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-tips-order{display:flex;flex-direction:column;gap:6px}
.sw-tips-order pre{margin:0;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,transparent);font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word}
.sw-tips-inval{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-tips-pitch{display:flex;flex-direction:column;gap:4px}
.sw-tips-pitch-text{font-size:12px;line-height:1.65;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent);color:var(--dsw-alias-label-primary)}
.sw-tips-stats{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-modal{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:oklch(0% 0 0 / .45);padding:20px}
.sw-modal-card{width:min(520px,100%);max-height:82vh;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;box-shadow:0 18px 48px oklch(0% 0 0 / .35)}
.sw-modal-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.sw-modal-title{font-size:13px;font-weight:650}
.sw-modal-titles{display:flex;flex-direction:column;gap:2px;min-width:0}
.sw-modal-sub{font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-modal-body{display:flex;flex-direction:column;gap:10px;padding:14px;overflow-y:auto}
.sw-task-modal{width:min(760px,96vw);max-height:88vh}
.sw-task-modal .sw-modal-body{flex:1;min-height:0;gap:12px;padding:14px 16px}
.sw-task-modal .sw-import-foot{border-top:1px solid var(--dsw-alias-border-l1);padding:12px 16px;margin:0}
.sw-task-overlay{background:oklch(0% 0 0 / .18)}
.sw-modal-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:12px 14px;border-top:1px solid var(--dsw-alias-border-l1)}
.sw-modal-summary{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.sw-modal-summary-price{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}
.sw-modal-summary-pct{font-size:12px}
.sw-modal-summary-hint{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-modal-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sw-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-field .sw-input{width:100%}
.sw-risk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.sw-risk-card{display:flex;flex-direction:column;gap:3px;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px}
.sw-risk-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-risk-card strong{font-size:16px}
.sw-risk-detail{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-risk-weight{margin-left:auto;font-weight:600}
.sw-trade-row{display:flex;align-items:center;gap:8px;padding:5px 2px;border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px}
.sw-trade-row:last-child{border-bottom:0}
.sw-trade-row > span:nth-child(2){flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-trade-dev{font-variant-numeric:tabular-nums}
.sw-trade-del{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:11px;padding:2px 4px;border-radius:4px}
.sw-trade-del:hover{color:var(--sw-up)}
.sw-run-detail{display:flex;flex-direction:column;gap:6px}
.sw-sheet{position:absolute;inset:0;z-index:40;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:12px;box-shadow:0 24px 70px rgba(0,0,0,.35);overflow:hidden}
.sw-sheet-inline{position:static;inset:auto;z-index:auto;flex:1;min-height:0;background:transparent;border:0;border-radius:0;box-shadow:none;overflow:visible}
.sw-sheet-inline .sw-sheet-head{padding:0 0 8px;border-bottom:0;background:transparent}
.sw-sheet-inline .sw-sheet-body{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden;min-height:380px}
.sw-task-body .sw-sheet-head{padding:0;border-bottom:0;background:transparent}
.sw-sheet-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-sheet-title{display:flex;flex-direction:column;gap:2px;min-width:0}
.sw-sheet-title b{font-size:14px;font-weight:650;color:var(--dsw-alias-label-primary)}
.sw-sheet-title span{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-sheet-tools{display:flex;align-items:center;gap:8px;margin-left:auto}
.sw-sheet-body{flex:1;min-height:0;display:flex}
.sw-sheet-list{width:290px;flex:none;border-right:1px solid var(--dsw-alias-border-l1);overflow-y:auto;padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--dsw-alias-bg-layer-1)}
.sw-sheet-row{appearance:none;border:1px solid transparent;background:transparent;color:inherit;text-align:left;font:inherit;display:flex;flex-direction:column;gap:3px;padding:8px 9px;border-radius:8px;cursor:pointer}
.sw-sheet-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.sw-sheet-row[data-active='true']{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-brand-primary)}
.sw-sheet-row-time{font-size:11px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.sw-sheet-row-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-sheet-row-sub{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px}
.sw-sheet-row-sum{font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-dot[data-status='quiet']{background:var(--sw-warn)}
.sw-dot[data-status='error']{background:var(--dsw-alias-state-error-primary)}
.sw-dot[data-status='ok']{background:var(--dsw-alias-state-success-primary)}
.sw-sheet-main{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden}
.sw-sheet-tabs{display:flex;gap:2px;padding:0 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-sheet-tab{padding:9px 12px;border-radius:0;margin-bottom:-1px}
.sw-report{flex:1;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:12px}
.sw-report-meta{display:flex;flex-direction:column;gap:3px}
.sw-report-meta b{font-size:14px;color:var(--dsw-alias-label-primary)}
.sw-report-meta span{font-size:12px;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-stat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.sw-stat-card{display:flex;flex-direction:column;gap:2px;padding:10px 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-stat-label{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-stat-value{font-size:19px;font-weight:650;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.sw-stat-detail{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-sub-title{margin:2px 0 0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sw-dec-head{display:grid;grid-template-columns:minmax(0,1.4fr) 64px 80px repeat(3,minmax(0,1fr));gap:6px;padding:0 8px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-dec-row{display:grid;grid-template-columns:minmax(0,1.4fr) 64px 80px repeat(3,minmax(0,1fr));gap:6px;align-items:center;padding:7px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-dec-name{display:flex;flex-direction:column;min-width:0}
.sw-dec-name b{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-dec-name span{font-size:11px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.sw-dec-action{font-size:12px;font-weight:600;text-align:center;padding:2px 4px;border-radius:6px;background:var(--dsw-alias-bg-layer-2)}
.sw-dec-action[data-action='add'],.sw-dec-action[data-action='hold']{color:var(--sw-up)}
.sw-dec-action[data-action='trim'],.sw-dec-action[data-action='avoid']{color:var(--sw-down)}
.sw-dec-price{display:flex;flex-direction:column;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-dec-price b{font-size:12px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.sw-dec-wins{display:contents}
.sw-win{display:flex;flex-direction:column;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary);padding:3px 5px;border-radius:6px;background:var(--dsw-alias-bg-layer-2)}
.sw-win em{font-style:normal;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-win-hit{color:var(--sw-up);background:color-mix(in srgb,var(--sw-up) 10%,transparent)}
.sw-win-miss{color:var(--sw-down);background:color-mix(in srgb,var(--sw-down) 10%,transparent)}
.sw-win-none{color:var(--dsw-alias-label-tertiary)}
.sw-table{display:flex;flex-direction:column;gap:2px;font-size:12px}
.sw-table-row{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(4,minmax(0,1fr));gap:6px;padding:6px 8px;border-radius:6px;font-variant-numeric:tabular-nums}
.sw-table-row:nth-child(even){background:var(--dsw-alias-bg-layer-2)}
.sw-table-head{color:var(--dsw-alias-label-secondary);font-size:11px;background:transparent!important}
.sw-sugg{padding:9px 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);border-left:3px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:3px}
.sw-sugg[data-level='prompt']{border-left-color:var(--sw-warn)}
.sw-sugg[data-level='data']{border-left-color:var(--dsw-alias-label-tertiary)}
.sw-sugg b{font-size:13px;color:var(--dsw-alias-label-primary)}
.sw-sugg p{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.sw-audit{display:flex;gap:12px;align-items:stretch;padding:10px 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-audit-score{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:64px;padding:4px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.sw-audit-score b{font-size:24px;line-height:1.1;font-weight:700;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.sw-audit-score span{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-audit[data-grade='A'] .sw-audit-score b{color:var(--dsw-alias-state-success-primary)}
.sw-audit[data-grade='D'] .sw-audit-score b{color:var(--dsw-alias-state-error-primary)}
.sw-audit-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.sw-audit-title{display:flex;flex-direction:column;gap:2px}
.sw-audit-title b{font-size:13px;color:var(--dsw-alias-label-primary)}
.sw-audit-title span{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-audit-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-audit-ok{font-size:12px;color:var(--dsw-alias-state-success-primary)}
.sw-proposal{position:absolute;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--dsw-alias-bg-mask-1)}
.sw-proposal-card{width:min(720px,100%);max-height:100%;min-height:0;display:flex;flex-direction:column;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);box-shadow:0 24px 70px rgba(0,0,0,.35);overflow:hidden}
.sw-proposal-head{flex:none;display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-proposal-head>div{display:flex;flex-direction:column;gap:2px;min-width:0}
.sw-proposal-head b{font-size:14px;font-weight:650;color:var(--dsw-alias-label-primary)}
.sw-proposal-head span{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-proposal-head>button{margin-left:auto;flex:none}
.sw-diff{flex:1;min-height:0;overflow:auto;padding:10px 0;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px;line-height:1.7;background:var(--dsw-alias-bg-base)}
.sw-diff-row{display:grid;grid-template-columns:16px minmax(0,1fr);gap:6px;padding:0 12px;white-space:pre-wrap;word-break:break-word}
.sw-diff-mark{color:var(--dsw-alias-label-tertiary);user-select:none;text-align:center}
.sw-diff-add{background:var(--dsw-alias-code-diff-added);color:var(--dsw-alias-label-primary)}
.sw-diff-del{background:var(--dsw-alias-code-diff-deleted);color:var(--dsw-alias-label-secondary)}
.sw-diff-add>.sw-diff-mark{color:var(--dsw-alias-file-diff-added-marker)}
.sw-diff-del>.sw-diff-mark{color:var(--dsw-alias-file-diff-deleted-marker)}
.sw-diff-same{color:var(--dsw-alias-label-secondary)}
.sw-proposal-foot{flex:none;display:flex;align-items:center;gap:8px;padding:12px 14px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-proposal-foot>span{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.sw-proposal-hint{flex:1;min-height:0;overflow:auto;padding:18px 14px;font-size:13px;line-height:1.7;color:var(--dsw-alias-label-secondary)}
.sw-scoring-card{width:min(760px,100%)}
.sw-scoring-body{flex:1;min-height:0;overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.sw-scoring-flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.sw-scoring-step{padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.sw-scoring-arrow{color:var(--dsw-alias-label-tertiary);font-size:11px}
.sw-scoring-tabs{display:flex;gap:2px;flex:none;align-items:flex-end;border-bottom:1px solid var(--dsw-alias-border-l1);margin:0 0 12px}
.sw-scoring-tab{appearance:none;border:0;border-bottom:2px solid transparent;background:transparent;padding:8px 12px;margin-bottom:-1px;font:inherit;font-size:12.5px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}
.sw-scoring-tab:hover{color:var(--dsw-alias-label-primary)}
.sw-scoring-tab[data-active='true']{color:var(--dsw-alias-label-primary);font-weight:600;border-bottom-color:var(--dsw-alias-brand-primary)}
.sw-scoring-grid{display:grid;grid-template-columns:minmax(0,236px) minmax(0,1fr);gap:16px;align-items:start}
.sw-scoring-text{min-width:0;display:flex;flex-direction:column;gap:10px}
.sw-scoring-textbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.sw-scoring-text p{margin:0;font-size:12.5px;line-height:1.8;color:var(--dsw-alias-label-secondary)}
.sw-scoring-stack{display:flex;flex-direction:column;gap:12px}
.sw-mode{display:inline-flex;padding:2px;border-radius:7px;background:var(--dsw-alias-bg-layer-2);flex:none}
.sw-mode button{appearance:none;border:0;background:transparent;padding:4px 10px;border-radius:5px;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.sw-mode button[data-active='true']{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.sw-flow{display:flex;flex-direction:column;gap:2px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.sw-flow-step{display:flex;align-items:flex-start;gap:8px;padding:7px 8px;border-radius:6px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);font-size:12px;line-height:1.5;color:var(--dsw-alias-label-primary)}
.sw-flow-idx{flex:none;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-size:10px;line-height:16px;text-align:center;font-weight:600}
.sw-flow-arrow{text-align:center;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.2}
@media (max-width:720px){.sw-scoring-grid{grid-template-columns:1fr}}
.sw-scoring-sec{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.sw-scoring-sec>header{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.sw-scoring-sec h4{margin:0;font-size:12.5px;font-weight:650;color:var(--dsw-alias-label-primary)}
.sw-formula{margin:0;padding:8px 10px;border-radius:8px;border:1px dashed var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);font:11.5px/1.7 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap}
.sw-scoring-legend{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-stack{display:flex;height:10px;border-radius:999px;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.sw-stack>span{display:block;height:100%}
.sw-stack-legend{display:flex;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-grade{display:flex;gap:6px;flex-wrap:wrap}
.sw-grade>span{padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.sw-scoring-table{width:100%;border-collapse:collapse;font-size:11.5px}
.sw-scoring-table th,.sw-scoring-table td{padding:4px 6px;text-align:left;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-weight:400}
.sw-scoring-table th{color:var(--dsw-alias-label-tertiary);font-weight:500}
.sw-scoring-table tr:last-child td{border-bottom:0}
.sw-scoring-table td:first-child{color:var(--dsw-alias-label-primary)}

/* Pick module -------------------------------------------------------- */
.sw-pick{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin}
.sw-pick-tabs{display:flex;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.sw-pick-tab{padding:8px 12px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:600;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
.sw-pick-tab:hover{color:var(--dsw-alias-label-primary)}
.sw-pick-tab[data-active='true']{color:var(--dsw-alias-label-primary);border-bottom-color:var(--dsw-alias-brand-primary)}
.sw-pick-row{display:flex;gap:12px;align-items:flex-start}
.sw-pick-label{flex:none;width:58px;padding-top:5px;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.sw-pick-chips{display:flex;flex-wrap:wrap;gap:6px}
.sw-chip{appearance:none;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:5px 11px;border-radius:999px;cursor:pointer}
.sw-chip:hover{border-color:var(--dsw-alias-border-l2)}
.sw-chip[data-active='true']{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);color:var(--dsw-alias-label-primary);font-weight:600}
.sw-pick-grid{flex:1;min-width:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(198px,1fr));gap:8px;align-items:start}
.sw-preset{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:9px 10px;display:flex;flex-direction:column;gap:6px;cursor:pointer;transition:border-color .15s ease,background .15s ease}
.sw-preset:hover{border-color:var(--dsw-alias-border-l2)}
.sw-preset:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.sw-preset[data-active='true']{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent)}
.sw-preset-head{display:flex;align-items:center;gap:8px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;padding:0}
.sw-preset-tick{flex:none;width:14px;height:14px;border-radius:4px;border:1px solid var(--dsw-alias-border-l2);display:flex;align-items:center;justify-content:center;font-size:10px;line-height:1;color:var(--dsw-alias-bg-base)}
.sw-preset[data-active='true'] .sw-preset-tick{background:var(--dsw-alias-brand-primary);border-color:transparent}
.sw-preset-head:hover b{color:var(--dsw-alias-brand-primary)}
.sw-preset-head b{font-size:13px;color:var(--dsw-alias-label-primary)}
.sw-preset-days{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.sw-preset-sum{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.sw-preset-foot{display:flex;align-items:center;gap:6px}
.sw-preset-foot span{flex:1;min-width:0;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-preset-cond{margin:0;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);display:flex;flex-direction:column;gap:3px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-pick-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sw-pick-actions .sw-hint{flex:1;min-width:0}
.sw-pick-conflict{display:flex;flex-direction:column;gap:4px;margin:2px 0 0}
.sw-pick-conflict-row{display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border-radius:6px;font-size:12px;line-height:1.6;border:1px solid transparent}
.sw-pick-conflict-row[data-level='error']{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);color:var(--dsw-alias-label-primary)}
.sw-pick-conflict-row[data-level='warn']{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);color:var(--dsw-alias-label-secondary)}
.sw-pick-conflict-tag{flex:none;font-weight:600;white-space:nowrap}
.sw-pick-conflict-row[data-level='error'] .sw-pick-conflict-tag{color:var(--dsw-alias-state-error-primary)}
.sw-pick-conflict-row[data-level='warn'] .sw-pick-conflict-tag{color:var(--dsw-alias-state-warn-primary)}
.sw-preview-warn{flex:none;min-width:0;max-width:56ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-cand-pitch-tag{flex:none;margin-right:6px;padding:0 5px;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent);color:var(--dsw-alias-label-tertiary);font-size:11px}
.sw-preview{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.sw-preview-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}
.sw-preview-head b{font-size:13px;font-weight:600}
.sw-cand-list{display:flex;flex-direction:column;gap:6px;max-height:460px;overflow:auto}
.sw-cand{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);cursor:pointer;transition:border-color .12s,background .12s}
.sw-cand:hover{border-color:var(--dsw-alias-border-l2)}
.sw-cand[data-on='true']{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.sw-cand[data-keep='false']{opacity:.62}
.sw-cand-head{display:flex;align-items:center;gap:8px;font-size:13px}
.sw-cand-tick{flex:none;width:14px;height:14px;border:1px solid var(--dsw-alias-border-l2);border-radius:4px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary-foreground);font-size:10px;line-height:12px;text-align:center}
.sw-cand[data-on='true'] .sw-cand-tick{background:var(--dsw-alias-brand-primary);border-color:transparent}
.sw-cand-name{font-weight:600}
.sw-cand-code{color:var(--dsw-alias-label-tertiary);font-size:12px;font-variant-numeric:tabular-nums}
.sw-cand-meta{color:var(--dsw-alias-label-tertiary);font-size:12px}
.sw-cand-tag{padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap}
.sw-cand-score{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.sw-cand-tech{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;padding:1px 5px;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.sw-pick-score-cell{display:flex;flex-direction:column;gap:1px;line-height:1.25;font-variant-numeric:tabular-nums}
.sw-pick-score-main{font-size:12px;color:var(--dsw-alias-label-primary)}
.sw-pick-score-sub{font-size:10px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.sw-pick-th2{display:flex;flex-direction:column;gap:1px;line-height:1.2}
.sw-pick-th2 em{font-style:normal;font-size:10px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.sw-cand-row{display:flex;gap:8px;font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary)}
.sw-cand-label{flex:none;min-width:34px;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}
.sw-cand-reasons{flex:1;min-width:0}
.sw-cand-pitch{flex:1;min-width:0;color:var(--dsw-alias-label-primary)}
.sw-preview-bar{display:flex;align-items:center;gap:8px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1)}
.sw-preview-bar>span{margin-right:auto}
.sw-pick-split{display:flex;gap:10px;flex:1;min-height:0}
.sw-pick-list{width:236px;flex:none;display:flex;flex-direction:column;gap:6px;overflow-y:auto;padding-right:2px}
.sw-batch{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:8px 9px;display:flex;flex-direction:column;gap:3px;text-align:left;font:inherit;color:inherit;cursor:pointer}
.sw-batch:hover{border-color:var(--dsw-alias-border-l2)}
.sw-batch[data-active='true']{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent)}
.sw-batch-top{display:flex;align-items:center;gap:6px}
.sw-batch-del{flex:none;margin-left:auto;min-width:18px;height:18px;padding:0 4px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11px;line-height:1;cursor:pointer;opacity:.4;transition:opacity .12s ease,color .12s ease}
.sw-batch:hover .sw-batch-del,.sw-batch-del[data-confirm='true']{opacity:1}
.sw-batch-del:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-state-error-primary)}
.sw-batch-del[data-confirm='true']{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.sw-batch-date{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.sw-batch-sub{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sw-miss{color:var(--dsw-alias-state-warn-primary);border:1px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 45%,transparent);border-radius:4px;padding:0 4px;font-size:10px;line-height:14px}
.sw-badge{font-size:10px;padding:1px 6px;border-radius:999px;border:1px solid transparent;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);align-self:flex-start}
.sw-badge[data-tone='up']{color:var(--sw-up);border-color:color-mix(in srgb,var(--sw-up) 32%,transparent);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-badge[data-tone='down']{color:var(--sw-down);border-color:color-mix(in srgb,var(--sw-down) 32%,transparent);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-badge[data-tone='good']{color:var(--sw-down);border-color:color-mix(in srgb,var(--sw-down) 32%,transparent);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-badge[data-tone='bad']{color:var(--sw-up);border-color:color-mix(in srgb,var(--sw-up) 32%,transparent);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-rule-ver{flex:none;font-style:normal;font-size:10px;line-height:14px;padding:0 4px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary)}
.sw-rule-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--dsw-alias-label-tertiary);padding:0 2px 2px}
.sw-rule-list-head .sw-btn{flex:none}
.sw-rule-item{display:flex;flex-direction:column;gap:4px;width:100%;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);text-align:left;cursor:pointer;font:inherit;color:inherit}
.sw-rule-item:hover{border-color:var(--dsw-alias-border-l2)}
.sw-rule-item[data-on='true']{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-base)}
.sw-rule-item[data-off='true']{opacity:.6}
.sw-rule-head{display:flex;align-items:center;gap:6px;min-width:0}
.sw-rule-head b{font-size:13px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-rule-toggle{margin-left:auto;display:inline-flex;align-items:center;cursor:pointer}
.sw-rule-toggle input{cursor:pointer}
.sw-rule-sum{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sw-rule-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(228px,1fr));gap:7px 14px}
.sw-rule-field{display:flex;align-items:center;gap:6px;font-size:12px;min-width:0}
.sw-rule-key{flex:none;min-width:72px;color:var(--dsw-alias-label-tertiary);font-size:12px}
.sw-rule-field input,.sw-rule-range input{flex:1;min-width:0;height:24px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}
.sw-rule-field input:focus,.sw-rule-range input:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}
.sw-rule-range{display:flex;align-items:center;gap:4px;flex:1;min-width:0}
.sw-rule-range input{width:56px;flex:none}
.sw-rule-tilde,.sw-rule-unit{flex:none;color:var(--dsw-alias-label-tertiary);font-size:11px}
.sw-rule-section{font-size:11px;color:var(--dsw-alias-label-tertiary);border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px;margin-top:2px}
.sw-rule-grid-tight input{flex:none;width:64px}
.sw-rule-checks{display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;font-size:12px}
.sw-rule-check-item{display:flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.sw-rule-check-item input{cursor:pointer}
.sw-rule-hist{display:flex;flex-direction:column;gap:4px}
.sw-rule-hist-row{display:flex;align-items:center;gap:8px;font-size:12px;padding:4px 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2)}
.sw-rule-hist-when{flex:none;color:var(--dsw-alias-label-tertiary)}
.sw-rule-hist-note{flex:1;min-width:0;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-rule-restore{flex:none;padding:0 6px;height:20px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer}
.sw-rule-restore:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.sw-pick-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto}
.sw-pick-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.sw-pick-card-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-pick-card-head b{font-size:13px;color:var(--dsw-alias-label-primary)}
.sw-pick-card-head .sw-hint{margin-left:auto}
.sw-pick-card-head .sw-refresh-note{margin-left:0;max-width:46ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .sw-report-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .sw-report-head b{font-size:13px;color:var(--dsw-alias-label-primary)}
      .sw-report-head .sw-hint{flex:1;min-width:0}
      .sw-report-head .sw-btn{flex:none;margin-left:auto}
.sw-metric-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(102px,1fr));gap:8px}
.sw-report-pre{margin:0;padding:9px 11px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font:11.5px/1.75 ui-monospace,"Cascadia Mono",Consolas,monospace;white-space:pre-wrap;word-break:break-word;max-height:340px;overflow:auto}
.sw-metric{display:flex;flex-direction:column;gap:2px;padding:7px 9px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.sw-metric em{font-style:normal;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-metric b{font-size:14px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}
.sw-pick-table{display:flex;flex-direction:column;gap:2px;font-size:12px}
.sw-pick-trow{display:grid;grid-template-columns:16px minmax(0,0.95fr) 66px minmax(0,1.45fr) 40px 50px 50px 52px 100px 24px;gap:6px;align-items:center;padding:6px 8px;font-size:12px;border-radius:6px;font-variant-numeric:tabular-nums}
.sw-pick-score-btn{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;padding:2px 4px;font:inherit;font-size:10.5px;line-height:1.4;cursor:pointer;white-space:nowrap}
.sw-pick-score-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.sw-pick-score-btn:disabled{opacity:.5;cursor:default}
.sw-pick-myscore{display:flex;flex-direction:column;align-items:center;gap:1px;font-size:12px;font-weight:600;text-align:center;font-variant-numeric:tabular-nums;line-height:1.2}
.sw-pick-myscore em{font-style:normal;font-size:9.5px;font-weight:400;color:var(--dsw-alias-label-tertiary)}
.sw-pick-add{appearance:none;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:6px;width:24px;height:24px;padding:0;font:inherit;font-size:13px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:border-color .12s ease,color .12s ease}
.sw-pick-add:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.sw-pick-add:disabled{opacity:.45;cursor:default}
.sw-pick-trow:nth-child(even){background:var(--dsw-alias-bg-layer-2)}
.sw-pick-thead{color:var(--dsw-alias-label-secondary);font-size:11px;background:transparent!important}
.sw-pick-name{display:flex;flex-direction:column;min-width:0}
.sw-pick-name b{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-pick-name span{font-size:10px;color:var(--dsw-alias-label-tertiary);font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.sw-pick-reason{font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-pick-rule{display:flex;align-items:center;gap:3px;min-width:0;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-pick-rule-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-tip{position:relative;display:inline-flex;align-items:center;justify-self:start}
.sw-tip-body{display:none;position:absolute;right:0;top:calc(100% + 8px);z-index:40;width:214px;padding:8px 9px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);box-shadow:0 14px 34px rgba(0,0,0,.22);pointer-events:none;text-align:left}
.sw-tip:hover .sw-tip-body{display:block}
.sw-tip[data-up='true'] .sw-tip-body{top:auto;bottom:calc(100% + 8px)}
.sw-tip-head{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-tip-foot{font-size:10px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-tip-body svg{display:block;margin:5px 0 2px}

.sw-catalog{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;overflow-y:auto}
.sw-catalog-head{display:flex;align-items:center;gap:8px}
.sw-catalog-title{font-size:15px;font-weight:600;margin-right:auto}
.sw-catalog-body{display:flex;gap:12px;flex:1;min-height:0}
.sw-catalog-list{width:250px;flex:none;display:flex;flex-direction:column;gap:6px;overflow-y:auto;max-height:62vh}
.sw-catalog-item{display:flex;flex-direction:column;gap:2px;text-align:left;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:transparent;cursor:pointer;color:var(--dsw-alias-label-primary)}
.sw-catalog-item[data-active='true']{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1)}
.sw-catalog-name{font-size:13px;font-weight:600}
.sw-catalog-sub{font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-catalog-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto;max-height:62vh}
.sw-catalog-editor{display:flex;flex-direction:column;gap:10px}
.sw-rule-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.sw-rule-order{font-size:11px;color:var(--dsw-alias-label-tertiary);width:14px}
.sw-rule-kind{max-width:150px}
.sw-rule-field{display:flex;align-items:center;gap:4px;min-width:0}
.sw-rule-field-label{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-rule-value{width:78px}
.sw-rule-desc{flex-basis:100%;padding-left:20px;font-size:11px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.sw-rule-data{flex-basis:100%;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-left:20px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-check-sm{font-size:11px;gap:4px}
.sw-check-sm input{width:12px;height:12px}
.sw-var-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.sw-var{font-size:11px;padding:3px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}

.sw-checks{display:flex;flex-wrap:wrap;gap:10px}
.sw-note{font-size:12px;color:var(--dsw-alias-state-success-primary)}
.sw-forecast .sw-fc-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-fc-bias{font-size:11px;padding:1px 6px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2)}
.sw-fc-bias[data-bias='long']{color:var(--sw-up);border-color:color-mix(in srgb,var(--sw-up) 45%,transparent)}
.sw-fc-bias[data-bias='short']{color:var(--sw-down);border-color:color-mix(in srgb,var(--sw-down) 45%,transparent)}
.sw-fc-atr{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-gauge{flex:1;min-width:0}
.sw-gauge-track{position:relative;height:10px;border-radius:6px;background:linear-gradient(90deg,var(--sw-down) 0%,color-mix(in srgb,var(--sw-down) 22%,transparent) 48%,color-mix(in srgb,var(--sw-up) 22%,transparent) 52%,var(--sw-up) 100%)}
.sw-gauge-mid{position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:var(--dsw-alias-label-primary);opacity:.5}
.sw-gauge-fill{position:absolute;top:0;bottom:0;background:var(--sw-up);border-radius:6px;transition:width .3s ease}
.sw-gauge-fill[data-side='down']{right:50%;background:var(--sw-down)}
.sw-gauge-fill[data-side='up']{left:50%}
.sw-gauge-scale{display:flex;justify-content:space-between;font-size:10px;color:var(--dsw-alias-label-tertiary);margin-top:3px}
.sw-gauge-value{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums;min-width:52px;text-align:right}
.sw-gauge-value[data-side='up']{color:var(--sw-up)}
.sw-gauge-value[data-side='down']{color:var(--sw-down)}
.sw-fc-summary{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.6}
.sw-fc-block{margin-top:12px}
.sw-fc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:6px}
.sw-fc-cell{display:flex;flex-direction:column;gap:2px;padding:6px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.sw-fc-cell-label{font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-fc-cell b{font-size:13px;font-variant-numeric:tabular-nums}
.sw-fc-note{margin-top:6px;font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:1.5}
.sw-fc-level{display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px dashed var(--dsw-alias-border-l1);font-size:11px}
.sw-fc-level:last-child{border-bottom:none}
.sw-fc-level.is-nearest{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 20%,var(--dsw-alias-bg-layer-1,#12161f));border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 62%,transparent);border-radius:8px;box-shadow:inset 3px 0 0 var(--dsw-alias-brand-primary,#4c8dff),0 4px 14px rgba(0,0,0,.35);padding:6px 8px 6px 9px;margin:0 -8px}
.sw-fc-level.is-nearest b{color:var(--dsw-alias-brand-primary,#4c8dff);font-size:13px;font-weight:700}
.sw-fc-near{display:inline-flex;align-items:center;justify-content:center;height:16px;padding:0 6px;border-radius:8px;background:var(--dsw-alias-brand-primary,#4c8dff);color:#fff;font-size:10px;font-weight:600;letter-spacing:.02em;flex:none}
.sw-fc-level b{min-width:62px}
.sw-fc-tag{font-size:10px;padding:0 5px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary)}
.sw-fc-tag[data-kind='resistance']{color:var(--sw-up)}
.sw-fc-tag[data-kind='support']{color:var(--sw-down)}
.sw-fc-dist{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary);min-width:48px}
.sw-fc-action{color:var(--dsw-alias-label-secondary);line-height:1.4}
.sw-fc-horizons{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.sw-fc-horizon{padding:8px;border-radius:6px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1)}
.sw-fc-horizon-head{display:flex;justify-content:space-between;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-fc-horizon-target b{font-size:18px;font-variant-numeric:tabular-nums}
.sw-fc-horizon-range{font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-fc-horizon-foot{font-size:10px;color:var(--dsw-alias-label-secondary);margin-top:2px}
.sw-fc-method{font-size:10px;color:var(--dsw-alias-label-tertiary);line-height:1.4;margin-top:4px}
.sw-fc-reasons{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.sw-fc-reason-head{font-size:11px;font-weight:600;margin-bottom:4px}
.sw-fc-reason{display:flex;flex-direction:column;gap:1px;padding:4px 0;font-size:11px;line-height:1.5}
.sw-fc-reason b{font-weight:600}
.sw-fc-reason span{color:var(--dsw-alias-label-secondary)}
.sw-fc-empty{font-size:11px;color:var(--dsw-alias-label-tertiary);padding:4px 0}
.sw-fc-score-note{margin-top:10px;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-band{font-size:11px;color:var(--dsw-alias-label-secondary);letter-spacing:.02em}
.sw-score-row{display:flex;align-items:flex-end;justify-content:flex-end;gap:14px}
.sw-position{display:flex;flex-direction:column;align-items:flex-end;gap:2px;padding-bottom:8px}
.sw-position-label{font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-position-value{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}
.sw-levels-list .sw-fc-level{flex-wrap:wrap;gap:4px 6px;align-items:baseline}
.sw-levels-list .sw-fc-action{flex-basis:100%;font-size:11px}
@media (max-width:1080px){.sw-levels-row{flex-direction:column}.sw-levels-list{width:100%;max-height:none}}
.sw-levels-row{display:flex;gap:14px;align-items:flex-start}
.sw-levels-chart{flex:1;min-width:0}
.sw-levels-list{width:320px;flex:none;display:flex;flex-direction:column;gap:6px;max-height:300px;overflow:auto}
.sw-chart-svg{cursor:crosshair}
.sw-chart-cross line{stroke:var(--dsw-alias-label-tertiary);stroke-width:1;stroke-dasharray:3 3;pointer-events:none}
.sw-chart-price-text{font-size:10px;fill:var(--sw-warn,#f0b429);font-variant-numeric:tabular-nums;pointer-events:none}
.sw-chart-pill{fill:var(--dsw-alias-bg-layer-2,#1f2430);stroke:var(--dsw-alias-border-l1,#3b404d);stroke-width:1}
.sw-chart-pill-text{font-size:10px;fill:var(--dsw-alias-label-primary,#f2f4f8);font-variant-numeric:tabular-nums;pointer-events:none}
.sw-chart-hover-info{font-size:10px;fill:var(--dsw-alias-label-secondary,#c2c7d2);font-variant-numeric:tabular-nums;pointer-events:none}
.sw-ring{display:flex;flex-direction:column;align-items:center;gap:2px}
.sw-ring-svg{width:76px;height:76px}
.sw-ring-track{fill:none;stroke:var(--dsw-alias-border-l2);stroke-width:7}
.sw-ring-fill{fill:none;stroke-width:7;stroke-linecap:round;transition:stroke-dasharray .4s ease}
.sw-ring-value{font-size:17px;font-weight:600;font-variant-numeric:tabular-nums}
.sw-ring-label{font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-chart{margin-top:6px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 4px 2px;background:var(--dsw-alias-bg-layer-1)}
.sw-chart-svg{display:block;width:100%;height:auto}
.sw-chart-axis{font-size:10px;fill:var(--dsw-alias-label-tertiary)}
.sw-chart-tag{font-size:10px;font-variant-numeric:tabular-nums}
.sw-chart-tag-quiet{fill:var(--dsw-alias-label-tertiary)}
.sw-chart-foot{display:flex;justify-content:space-between;gap:8px;font-size:10px;color:var(--dsw-alias-label-tertiary);padding:0 4px 4px}
.sw-chart-src{color:var(--sw-warn)}
.sw-chart-empty{padding:18px 0;text-align:center;font-size:11px;color:var(--dsw-alias-label-tertiary)}
@media (max-width:820px){.sw-sheet-list{width:220px}.sw-stat-grid{grid-template-columns:1fr}.sw-dec-head,.sw-dec-row{grid-template-columns:minmax(0,1.2fr) 56px repeat(3,minmax(0,1fr))}}
.sw-seg{display:inline-flex;gap:4px;padding:3px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}
.sw-seg-btn{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;padding:4px 10px;border-radius:6px;cursor:pointer}
.sw-seg-btn[data-active='true']{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.sw-seg-sm{gap:2px;padding:2px;border-radius:7px}
.sw-seg-sm .sw-seg-btn{font-size:11px;padding:3px 9px;border-radius:5px;white-space:nowrap}
.sw-scope-seg{margin-left:6px}
.sw-scope-seg[data-disabled='true']{opacity:.5}
.sw-scope-seg .sw-seg-btn:disabled{cursor:not-allowed}
.sw-sched-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sw-input-sm{width:auto;min-width:78px;flex:none}
.sw-multi-depth-control{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.sw-multi-budget{display:flex;align-items:center;gap:6px}
.sw-multi-budget .sw-input-sm{min-width:88px}
.sw-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12px}
.sw-ta{width:100%;min-height:64px;resize:vertical;line-height:1.6;font-family:inherit}
.sw-tabs-wrap{flex-wrap:wrap}
.sw-dot{display:inline-block;width:6px;height:6px;border-radius:4px;background:var(--dsw-alias-state-success-primary);margin-left:6px;vertical-align:middle}
.sw-select{appearance:none;-webkit-appearance:none;height:30px;min-width:0;padding:0 26px 0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background-color:var(--dsw-alias-bg-layer-1);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238a8f98' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 9px center;background-size:10px 6px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:28px;outline:none;cursor:pointer;transition:border-color .15s}
.sw-select:focus{border-color:var(--dsw-alias-brand-primary)}
.sw-select:disabled{opacity:.6;cursor:not-allowed}
.sw-select option{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.sw-settings-flow{display:flex;align-items:flex-start;gap:14px}
.sw-settings-col{display:flex;flex-direction:column;gap:14px;flex:1 1 0;min-width:0}
.sw-settings-flow .sw-card{margin:0}
@media (max-width:900px){.sw-settings-flow{flex-direction:column}}
.sw-bell{position:relative;display:inline-flex;align-items:center;justify-content:center}
.sw-bell .sw-badge{position:absolute;top:-5px;right:-7px;min-width:14px;height:14px;border-radius:8px;background:var(--sw-up);color:#fff;font-size:10px;line-height:14px;text-align:center;padding:0 3px;font-variant-numeric:tabular-nums}
.sw-alert{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:8px 10px;font-size:12px;margin-bottom:6px}
.sw-alert-time{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.sw-alert-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.sw-review-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.sw-stat{display:flex;flex-direction:column;gap:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:10px 12px}
.sw-stat-label{font-size:11px;color:var(--dsw-alias-label-secondary);letter-spacing:.04em}
.sw-stat-value{font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}

.sw-quality{display:flex;flex-direction:column;gap:10px}
.sw-quality-card{display:flex;flex-direction:column;gap:12px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.sw-quality-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.sw-quality-title{font-size:14px;font-weight:650;color:var(--dsw-alias-label-primary)}
.sw-quality-sub{font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary);margin-top:3px}
.sw-quality-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-quality-body{display:flex;flex-direction:column;gap:10px}
.sw-quality-meta{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-quality-live{border-top:1px dashed var(--dsw-alias-border-l1);padding-top:10px}
.sw-quality-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.sw-quality .sw-table-row{display:grid;grid-template-columns:1fr .7fr .7fr .8fr .8fr;gap:8px}
.sw-quality .sw-table-row.sw-table-head{font-size:10px}
.sw-quality .sw-table-row.sw-table-head:has(span:nth-child(7)){grid-template-columns:1.1fr .6fr .7fr .8fr .6fr 1.2fr .9fr}
.sw-stat-value[data-tone='up']{color:var(--sw-up)}
.sw-stat-value[data-tone='down']{color:var(--sw-down)}
.sw-stat-value[data-tone='flat']{color:var(--dsw-alias-label-primary)}
.sw-badge[data-tone='down']{color:var(--sw-down);border-color:var(--sw-down)}
@media (max-width:820px){.sw-quality .sw-table-row{grid-template-columns:1fr 1fr}}
.sw-review-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-bottom:1px dashed var(--dsw-alias-border-l1);font-size:12px}
.sw-review-row:last-child{border-bottom:none}
.sw-review-name{min-width:120px;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-review-ex{font-variant-numeric:tabular-nums;white-space:nowrap;margin-left:6px}
.sw-mkt-updated{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}
.sw-quick{display:flex;flex-direction:column;gap:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px 12px;background:var(--dsw-alias-bg-layer-1)}
.sw-quick .sw-addbox{padding:0}
.sw-quick .sw-suggest{left:0;right:0}
.sw-hint{font-size:11px;color:var(--dsw-alias-label-secondary);line-height:1.45}
.sw-label-q{margin-left:3px;font-size:10px;color:var(--dsw-alias-label-secondary);opacity:.65}
.sw-title-info{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;border-radius:50%;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);font-size:10px;line-height:1;cursor:help;opacity:.75}
.sw-title-info:hover,.sw-title-info:focus-visible{opacity:1;color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1);outline:none}
.sw-auto-tag{margin-left:4px;padding:0 4px;border-radius:4px;font-size:10px;line-height:14px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent)}
.sw-deps-hint{margin:-4px 0 2px}
.sw-settings-label[title]{cursor:help}
.sw-output-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:4px 0}
.sw-output-line .sw-check{min-width:96px}
.sw-status-card{display:flex;flex-direction:column;gap:5px;margin:6px 0 2px;padding:9px 11px;border:1px dashed var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.sw-status-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-status-card .sw-badge{align-self:center}
.sw-badge[data-verified='true']{color:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.sw-badge[data-verified='false']{color:var(--dsw-alias-label-tertiary)}
.sw-dot[data-state='verified']{background:var(--dsw-alias-state-success-primary)}
.sw-detail{flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin;padding:18px 20px 28px;display:flex;flex-direction:column;gap:14px}
.sw-hero{display:flex;gap:20px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:16px 18px;background:var(--dsw-alias-bg-layer-1)}
.sw-hero-main{display:flex;flex-direction:column;gap:8px;min-width:0;flex:1}
.sw-hero-name{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sw-name{font-size:18px;font-weight:600;letter-spacing:.01em}
.sw-code{font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.sw-price-line{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.sw-price{font-size:30px;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums;line-height:1.1}
.sw-change{font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.sw-summary{font-size:13px;color:var(--dsw-alias-label-secondary);line-height:1.55;max-width:62ch}
.sw-hero-side{display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex:none;min-width:168px}
.sw-action{display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 14px;border-radius:8px;font-size:14px;font-weight:600}
.sw-action-add{color:var(--sw-up);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-action-hold{color:var(--sw-warn);background:color-mix(in srgb,var(--sw-warn) 16%,transparent)}
.sw-action-watch{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.sw-action-trim{color:var(--sw-down);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-action-avoid{color:var(--sw-down);background:color-mix(in srgb,var(--sw-down) 18%,transparent)}
.sw-score-line{display:flex;align-items:baseline;gap:6px;font-variant-numeric:tabular-nums}
.sw-score-num{font-size:22px;font-weight:600}
.sw-score-label{font-size:11px;color:var(--dsw-alias-label-secondary);letter-spacing:.04em}
.sw-meta-line{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-dots{display:inline-flex;gap:3px}
.sw-dot{width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-border-l2)}
.sw-dot[data-on='true']{background:var(--dsw-alias-brand-primary)}
.sw-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}
.sw-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:14px 16px;min-width:0}
.sw-card-wide{grid-column:1 / -1}
.sw-layout-list{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.sw-layout-item{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.sw-layout-item[data-dragging='true']{opacity:.55;border-style:dashed}
.sw-layout-item:hover{border-color:var(--dsw-alias-brand-primary)}
.sw-layout-item-muted{opacity:.72;border-style:dashed}
.sw-layout-handle{cursor:grab;color:var(--dsw-alias-label-tertiary);font-size:12px;letter-spacing:1px;user-select:none}
.sw-layout-name{flex:0 0 auto;max-width:22%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-primary)}
.sw-layout-badge{flex:0 0 auto;font-size:10px;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-tertiary)}
.sw-layout-badge[data-half='true']{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.sw-layout-sample{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sw-layout-actions{display:flex;gap:4px;margin-left:auto}
.sw-layout-actions .sw-btn{min-width:24px;padding:0 6px}
.sw-layout-modal{width:min(880px,96vw)}
.sw-layout-body{max-height:calc(88vh - 120px);overflow-y:auto}
.sw-layout-zone{margin-top:14px}
.sw-layout-zone-title{font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary);margin-bottom:6px}
.sw-layout-preview{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:8px 0 4px}
.sw-layout-preview-cell{display:flex;align-items:center;gap:6px;border:1px dashed var(--dsw-alias-border-l1);border-radius:6px;padding:7px 8px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;cursor:grab}
.sw-layout-preview-cell:hover{border-color:var(--dsw-alias-brand-primary)}
.sw-layout-preview-cell[data-dragging='true']{opacity:.5;border-style:solid}
.sw-layout-preview-cell[data-half='false']{grid-column:1 / -1}
.sw-layout-preview-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.sw-layout-preview-head{display:flex;align-items:center;gap:6px;min-width:0}
.sw-layout-preview-name{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-layout-preview-sample{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.sw-layout-preview-del{flex:0 0 auto;min-width:22px;opacity:.55}
.sw-layout-preview-cell:hover .sw-layout-preview-del{opacity:1}
.sw-layout-empty{font-size:11px;color:var(--dsw-alias-label-tertiary);padding:8px;border:1px dashed var(--dsw-alias-border-l1);border-radius:8px;text-align:center}
.sw-card-title{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:650;color:var(--dsw-alias-label-secondary);margin-bottom:8px}
.sw-card-title-row{display:flex;align-items:center;gap:8px}
.sw-card-title-row .sw-card-tools{margin-left:auto;display:flex;align-items:center;gap:6px}
.sw-news-time{font-size:11px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-reasons{display:flex;flex-direction:column;gap:7px}
.sw-reason{display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.5}
.sw-tick{width:14px;height:14px;flex:none;margin-top:2px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700}
.sw-tick-pos{color:var(--sw-up);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-tick-neg{color:var(--sw-down);background:color-mix(in srgb,currentColor 10%,transparent)}
.sw-tick-neutral{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.sw-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 14px}
.sw-metric{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:12px;padding:2px 0;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.sw-metric:last-child{border-bottom:none}
.sw-metric-label{color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-metric-value{font-variant-numeric:tabular-nums;font-weight:600}
.sw-chips{display:flex;flex-wrap:wrap;gap:6px}

.sw-chip-tag{font-size:10px;color:var(--dsw-alias-label-secondary);letter-spacing:.04em}
      .sw-chip-pick{border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);transition:border-color .12s ease,color .12s ease,background .12s ease}
      .sw-chip-pick:hover{border-color:var(--dsw-alias-border-l2)}
      .sw-chip-pick[data-active='true']{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}
      .sw-chip-pick input{accent-color:var(--dsw-alias-brand-primary)}
.sw-peers{display:flex;flex-direction:column;gap:0}
.sw-peer{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:12px;border-bottom:1px dashed var(--dsw-alias-border-l1)}
.sw-peer:last-child{border-bottom:none}
.sw-peer-name{min-width:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-peer-code{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.sw-peer-pct{font-variant-numeric:tabular-nums;font-weight:600;width:64px;text-align:right}
.sw-news{display:flex;flex-direction:column;gap:8px}
.sw-news-item{display:flex;flex-direction:column;gap:2px}
.sw-news-title{font-size:13px;color:var(--dsw-alias-label-primary);text-decoration:none;line-height:1.45;display:block}
.sw-news-title:hover{text-decoration:underline}
.sw-news-meta{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-extras-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.sw-extras-col{min-width:0;display:flex;flex-direction:column;gap:6px}
.sw-extras-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.sw-extras-src{margin-left:auto;font-size:10px;font-weight:500;color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l2);border-radius:6px;padding:0 5px;white-space:nowrap}
.sw-extras-list{display:flex;flex-direction:column;gap:4px}
.sw-extras-row{display:grid;grid-template-columns:64px minmax(0,1fr) 56px;gap:6px;align-items:center;font-size:12px;font-variant-numeric:tabular-nums}
.sw-extras-date{color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap}
.sw-extras-pct{text-align:right;color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap}
.sw-extras-kv{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:12px}
.sw-extras-kv span{display:flex;align-items:baseline;justify-content:space-between;gap:6px;min-width:0}
.sw-extras-kv em{font-style:normal;font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-extras-kv strong{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
@media (max-width:820px){.sw-extras-grid{grid-template-columns:1fr}}
.sw-footer{font-size:11px;color:var(--dsw-alias-label-secondary);padding-top:4px;display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap}
.sw-notice{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-error{display:flex;align-items:center;gap:10px;border:1px solid color-mix(in srgb,var(--sw-up) 35%,transparent);background:color-mix(in srgb,var(--sw-up) 8%,transparent);color:var(--dsw-alias-label-primary);border-radius:10px;padding:10px 12px;font-size:12px}
.sw-skel{height:64px;border-radius:10px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);animation:sw-pulse 1.4s ease-in-out infinite}
@keyframes sw-pulse{0%,100%{opacity:1}50%{opacity:.55}}
.sw-spin{width:12px;height:12px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:sw-rot .8s linear infinite;display:inline-block}
@keyframes sw-rot{to{transform:rotate(360deg)}}
.sw-cond-item{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.sw-cond-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sw-cond-name{display:flex;gap:8px;align-items:center;font-weight:600}
.sw-cond-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.sw-cond-form{display:flex;flex-direction:column;gap:4px;margin:10px 0}
.sw-cond-inline{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
.sw-cond-inline .sw-input{width:auto;min-width:120px}
.sw-cond-group{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:8px 10px;margin:6px 0;display:flex;flex-direction:column;gap:4px}
.sw-cond-group-nested{margin-left:14px;background:var(--dsw-alias-bg-layer-1)}
.sw-cond-group-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.sw-cond-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:3px 0}
.sw-cond-ind{min-width:150px}
.sw-cond-cmp{width:70px}
.sw-cond-value{width:96px}
.sw-cond-test{margin:8px 0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:3px}
@media (max-width:900px){.sw-body{grid-template-columns:1fr}.sw-col-left{border-right:none;border-bottom:1px solid var(--dsw-alias-border-l1);max-height:42vh}.sw-cards{grid-template-columns:1fr}.sw-hero{flex-direction:column;gap:12px}.sw-hero-side{align-items:flex-start;min-width:0}}
.sw-bt{display:flex;flex-direction:column;gap:12px;padding-bottom:20px}
.sw-bt-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.sw-bt-title{font-size:14px;font-weight:650}
.sw-bt-sub{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.sw-bt-grid{display:grid;grid-template-columns:minmax(270px,330px) minmax(0,1fr);gap:12px;align-items:start}
.sw-bt-form{display:flex;flex-direction:column;gap:12px;min-width:0}
.sw-bt-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}
.sw-bt-field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-bt-fields{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sw-bt-field .sw-input{width:100%}
.sw-bt-metrics{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:8px}
.sw-bt-metric{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.sw-bt-metric-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-bt-metric-value{font-size:15px;font-weight:650;font-variant-numeric:tabular-nums}
.sw-bt-chart{width:100%;height:190px;display:block}
.sw-bt-equity{fill:none;stroke:var(--dsw-alias-brand-primary);stroke-width:2}
.sw-bt-bench{fill:none;stroke:var(--dsw-alias-label-tertiary);stroke-width:1.5;stroke-dasharray:4 4}
.sw-bt-legend{display:flex;gap:14px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-bt-table{width:100%;border-collapse:collapse;font-size:12px}
.sw-bt-table th,.sw-bt-table td{border-bottom:1px solid var(--dsw-alias-border-l1);padding:5px 6px;text-align:right;white-space:nowrap}
.sw-bt-table th:first-child,.sw-bt-table td:first-child{text-align:left}
.sw-bt-table-wrap{max-height:280px;overflow:auto}
.sw-bt-warn{font-size:12px;color:var(--dsw-alias-label-secondary)}
.sw-bt-history-row{display:flex;justify-content:space-between;gap:8px;align-items:center;width:100%;padding:6px 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:inherit;font-size:12px;text-align:left;cursor:pointer}
.sw-bt-history-row:hover{border-color:var(--dsw-alias-brand-primary)}
@media (max-width:900px){.sw-bt-grid{grid-template-columns:1fr}}
.sw-trader{display:flex;gap:14px;height:100%;min-height:0;padding:14px 16px}
.sw-trader .sw-hint{max-width:none;white-space:normal;overflow:visible;text-overflow:clip;line-height:1.5}
.sw-trader .sw-btn-danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,transparent)}
.sw-trader-side{width:280px;flex:none;display:flex;flex-direction:column;gap:10px;min-height:0}
.sw-trader-side-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.sw-trader-side-title{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600}
.sw-trader-count{font-size:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:1px 7px}
.sw-trader-list{display:flex;flex-direction:column;gap:8px;overflow-y:auto;min-height:0;padding-right:2px}
.sw-trader-card{display:flex;flex-direction:column;gap:4px;text-align:left;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:inherit;cursor:pointer;font-family:inherit;font-size:12px;transition:border-color .15s}
.sw-trader-card:hover{border-color:var(--dsw-alias-brand-primary)}
.sw-trader-card-active{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.sw-trader-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.sw-trader-name{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-trader-card-sub{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-trader-card-stats{display:flex;align-items:center;gap:8px;font-size:11px;margin-top:2px}
.sw-trader-card-muted{color:var(--dsw-alias-label-secondary)}
.sw-trader-empty{padding:18px 12px;text-align:center;display:flex;flex-direction:column;gap:6px}
.sw-trader-empty-title{font-weight:600}
.sw-trader-main{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto;padding-right:2px}
.sw-trader-main-empty{align-items:center;justify-content:center}
.sw-trader-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.sw-trader-detail-titles{display:flex;flex-direction:column;gap:3px;min-width:0}
.sw-trader-detail-title{font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px}
.sw-trader-detail-sub{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-trader-detail-actions{display:flex;gap:6px;flex-wrap:wrap}
.sw-trader-subtabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--dsw-alias-border-l1);padding-bottom:6px}
.sw-trader-subtab{background:none;border:none;border-radius:7px;padding:5px 10px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer;font-family:inherit}
.sw-trader-subtab:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.sw-trader-subtab-active{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);font-weight:600}
.sw-trader-section{display:flex;flex-direction:column;gap:10px}
.sw-trader-sectionline{font-size:12px;color:var(--dsw-alias-label-secondary);padding:14px 4px}
.sw-trader-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
.sw-trader-stat{gap:3px;padding:8px 10px}
.sw-trader-stat-label{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-trader-stat-value{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.sw-trader .sw-card{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.sw-trader .sw-card-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.sw-trader-table-wrap{overflow-x:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.sw-trader-table{width:100%;border-collapse:collapse;font-size:12px}
.sw-trader-table th{text-align:left;font-weight:600;color:var(--dsw-alias-label-secondary);font-size:11px;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);white-space:nowrap;background:var(--dsw-alias-bg-layer-2)}
.sw-trader-table td{padding:7px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top}
.sw-trader-table tr:last-child td{border-bottom:none}
.sw-trader-row-dim td{opacity:.62}
.sw-trader-cell-main{font-weight:500}
.sw-trader-cell-sub{font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-trader-reason{max-width:260px;min-width:160px}
.sw-trader-order-form{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sw-trader-order-form .sw-input{width:92px;flex:0 0 auto}
.sw-trader-order-form .sw-trader-order-note{flex:1;min-width:140px}
.sw-trader-pre{margin:0;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.6;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-primary);max-height:320px;overflow:auto}
.sw-trader-run-list{display:flex;flex-direction:column;gap:4px}
.sw-trader-run-row{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:inherit;cursor:pointer;font-family:inherit;font-size:12px;width:100%}
.sw-trader-run-row:hover{border-color:var(--dsw-alias-brand-primary)}
.sw-trader-run-row-active{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.sw-trader-run-time,.sw-trader-run-trigger,.sw-trader-run-ms{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sw-trader-run-summary{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sw-trader-run-detail{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.sw-trader-run-meta{display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-trader-run-block{display:flex;flex-direction:column;gap:4px}
.sw-trader-run-label{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);cursor:pointer}
.sw-trader-run-line{font-size:12px}
.sw-trader-run-text{font-size:12px;white-space:pre-wrap}
.sw-trader-run-warn{color:var(--dsw-alias-state-warn-primary)}
.sw-trader-chips{display:flex;flex-wrap:wrap;gap:4px}
.sw-trader-chip{font-size:11px;padding:2px 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.sw-trader-chart-wrap{display:flex;flex-direction:column;gap:4px}
.sw-trader-chart{width:100%;height:150px;display:block}
.sw-trader-chart-base{stroke:var(--dsw-alias-border-l1);stroke-width:1;stroke-dasharray:4 4}
.sw-trader-chart-line{stroke-width:1.8;vector-effect:non-scaling-stroke}
.sw-trader-chart-up{stroke:var(--sw-up);fill:var(--sw-up)}
.sw-trader-chart-down{stroke:var(--sw-down);fill:var(--sw-down)}
.sw-trader-chart-foot{display:flex;justify-content:space-between;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sw-trader-chart-empty{padding:16px 0}
.sw-trader-principles-history{display:flex;flex-direction:column;gap:8px}
.sw-trader-principle{display:flex;flex-direction:column;gap:3px}
.sw-trader-editor{display:flex;flex-direction:column;gap:10px;max-height:72vh;overflow-y:auto;padding:2px 2px 4px}
.sw-trader-editor .sw-card{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.sw-trader-editor-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.sw-trader-check{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}
.sw-trader-market-row{display:flex;gap:12px;flex-wrap:wrap}
.sw-trader-num-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.sw-trader-textarea{height:auto;min-height:64px;padding:8px 10px;resize:vertical;font-family:inherit;line-height:1.5}
.sw-trader-confirm{display:flex;flex-direction:column;gap:12px;padding:4px 2px}
.sw-trader .sw-inline-error{font-size:12px;color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:7px 10px}
@media (max-width:900px){.sw-trader{flex-direction:column;overflow-y:auto}.sw-trader-side{width:auto;flex:none}.sw-trader-list{max-height:200px}.sw-trader-main{overflow:visible}.sw-trader-num-row{grid-template-columns:1fr}}
`

    const ACTIONS = ['add', 'hold', 'watch', 'flat', 'trim', 'avoid']
    const ACTION_CLASS = {
      add: 'sw-pill-up',
      hold: 'sw-pill-warn',
      watch: 'sw-pill-quiet',
      trim: 'sw-pill-down',
      avoid: 'sw-pill-down',
    }

    // 评级列按七档结论渲染：
    // - 强烈看多 / 看多 / 看空 / 强烈看空：沿用原来的彩色 pill（涨红跌绿），不动；
    // - 观望偏多 → 偏多、平盘 → 平盘、观望偏空 → 偏空：三档灰色递进，越深越不看好。
    // 原先 lean-bull 与 lean-bear 都映射到 action=watch，列表里都显示「观望」，分不出来。
    // 彩色四档显示动作词（加仓/持有/减仓/回避），灰色三档显示方向词（偏多/平盘/偏空）。
    // 用户给的口径：强烈看多→加仓、看多→持有、观望偏多→偏多、平盘→平盘、
    //              观望偏空→偏空、看空→减仓、强烈看空→回避。
    // 七档评级：色板按「越红越强、越绿越弱」铺开（见 .sw-rating[data-band]）。
    // 彩色四档显示动作词（加仓/持有/减仓/回避），中间三档显示方向词（偏多/平盘/偏空）。
    const RATING_OF_BAND = {
      'strong-bull': { action: 'add' },
      bull: { action: 'hold' },
      'lean-bull': { level: 'bull' },
      flat: { level: 'flat' },
      'lean-bear': { level: 'bear' },
      bear: { action: 'trim' },
      'strong-bear': { action: 'avoid' },
    }

    function ratingOf(advice, translate) {
      if (!advice) return null
      const band = advice.band || null
      const hit = band && RATING_OF_BAND[band.id]
      if (hit) {
        return {
          band: band.id,
          label: hit.action ? translate(`action.${hit.action}`) : translate(`rating.${hit.level}`),
          title: band.zh || '',
        }
      }
      // 没有档位（老数据）：按分数退回三档
      const score = Number(advice.score)
      const fallbackBand = !Number.isFinite(score) ? 'flat' : score >= 6 ? 'lean-bull' : score <= -5 ? 'lean-bear' : 'flat'
      const level = RATING_OF_BAND[fallbackBand].level
      return { band: fallbackBand, label: translate(`rating.${level}`), title: '' }
    }

    function fmt(value, digits = 2) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
      return Number(value).toFixed(digits)
    }

    /** Vendor feeds pad short A-share names with spaces; strip them for display. */
    function displayName(value) {
      return String(value || '').replace(/\s+/g, '')
    }

    const QUOTE_STALE_MS = 5 * 60_000

    /** A quote older than five minutes during a live session is "late". */
    function quoteIsLate(stock) {
      const at = Number(stock && (stock.quoteAt || stock.scannedAt))
      if (!Number.isFinite(at) || at <= 0) return false
      if (Date.now() - at <= QUOTE_STALE_MS) return false
      const now = new Date()
      const day = now.getDay()
      if (day === 0 || day === 6) return false
      const minutes = now.getHours() * 60 + now.getMinutes()
      return minutes >= 555 && minutes <= 970
    }

    function kindLabel(kind, t) {
      if (kind === 'us') return t('kind.us')
      if (kind === 'hk') return t('kind.hk')
      if (kind === 'etf') return t('kind.etf')
      return t('kind.astock')
    }

    function pct(value) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
      const n = Number(value)
      return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`
    }

    function money(value) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
      const n = Number(value)
      if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(2)} 亿`
      if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(2)} 万`
      return n.toFixed(0)
    }

    // 与 Host 的 SCORE_BANDS 保持同一张表；客户端本地算档位，避免旧快照里没有 band
    // 字段或后端热更新滞后时整屏都是「平盘」。
    const SCORE_BANDS = [
      { min: 55, zh: '强烈看多', en: 'Strong bullish' },
      { min: 30, zh: '看多', en: 'Bullish' },
      { min: 6, zh: '观望偏多', en: 'Lean bullish' },
      { min: -5, zh: '平盘', en: 'Flat' },
      { min: -29, zh: '观望偏空', en: 'Lean bearish' },
      { min: -54, zh: '看空', en: 'Bearish' },
      { min: -Infinity, zh: '强烈看空', en: 'Strong bearish' },
    ]

    function bandOf(score) {
      const n = Number(score)
      if (!Number.isFinite(n)) return SCORE_BANDS[3]
      const clamped = Math.max(-100, Math.min(100, n))
      return SCORE_BANDS.find((band) => clamped >= band.min) || SCORE_BANDS[SCORE_BANDS.length - 1]
    }

    function toneOf(value) {
      const n = Number(value)
      if (!Number.isFinite(n) || n === 0) return 'sw-flat'
      return n > 0 ? 'sw-up' : 'sw-down'
    }

    async function api(path, body) {
      const response = await fetch(`/stock-watch/api${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers:
          body === undefined
            ? { 'x-stock-watch': '1' }
            : { 'x-stock-watch': '1', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || !payload || payload.ok !== true) {
        throw new Error((payload && payload.error) || `HTTP ${response.status}`)
      }
      return payload.data
    }

    function SidebarIcon(props) {
      const size = props && props.size ? props.size : 18
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', { d: 'M3 20h18' }),
        h('path', { d: 'M4 16l4.2-5.1 3.4 2.4L16.5 7' }),
        h('path', { d: 'M16.5 7h3.2v3.2' }),
        h('circle', { cx: 18.4, cy: 14.6, r: 2.6, opacity: 0.55 }),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'stock-watch: dictionaries')
        const t = ctx.locale.bind(NS)

        function useLocaleTick() {
          const [, force] = useState(0)
          useEffect(() => ctx.locale.subscribe(() => force((value) => value + 1)), [])
        }

        function Pill(props) {
          return h('span', { className: `sw-pill ${props.className || ''}`, title: props.title }, props.children)
        }

        function ActionPill(props) {
          const action = ACTIONS.includes(props.action) ? props.action : 'watch'
          return h('span', { className: `sw-action sw-action-${action}` }, t(`action.${action}`))
        }

        function Metric(props) {
          return h(
            'div',
            { className: 'sw-metric' },
            h('span', { className: 'sw-metric-label' }, props.label),
            h('span', { className: `sw-metric-value ${props.className || ''}` }, props.value),
          )
        }

        function IconTrend(props) {
          const size = props && props.size ? props.size : 14
          return h(
            'svg',
            {
              width: size,
              height: size,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': true,
              style: { display: 'block' },
            },
            h('path', { d: 'M3 17l6-6 4 4 7-7' }),
            h('path', { d: 'M14 8h6v6' }),
          )
        }

        function IconPlus(props) {
          const size = props && props.size ? props.size : 15
          return h(
            'svg',
            {
              width: size,
              height: size,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': true,
              style: { display: 'block' },
            },
            h('path', { d: 'M12 5v14' }),
            h('path', { d: 'M5 12h14' }),
          )
        }

        function IconNews(props) {
          const size = props && props.size ? props.size : 14
          return h(
            'svg',
            {
              width: size,
              height: size,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              'aria-hidden': true,
              style: { display: 'block' },
            },
            h('rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }),
            h('path', { d: 'M7 9h5M7 13h10M7 17h10' }),
          )
        }

        const boardPeerCache = new Map()

        function MarketStrip(props) {
          const market = props.market
          const [tip, setTip] = React.useState(null)
          const blockRef = React.useRef(null)
          const tipTimer = React.useRef(0)
          if (!market) {
            return h(
              'div',
              { className: 'sw-market' },
              h('div', { className: 'sw-mkt' }, h('span', { className: 'sw-mkt-label' }, t('market.title')), h('span', { className: 'sw-mkt-value' }, '—')),
            )
          }
          const openBoardTip = (event, board) => {
            const node = blockRef.current
            if (!node) return
            const blockRect = node.getBoundingClientRect()
            const rect = event.currentTarget.getBoundingClientRect()
            const width = 236
            const left = Math.max(8, Math.min(rect.left - blockRect.left, blockRect.width - width - 8))
            const next = { code: board.code, name: displayName(board.name), left, top: rect.bottom - blockRect.top + 6, items: null }
            setTip(next)
            window.clearTimeout(tipTimer.current)
            const cached = boardPeerCache.get(board.code)
            if (cached && Date.now() - cached.at < 300000) {
              setTip((prev) => (prev && prev.code === board.code ? { ...prev, items: cached.items } : prev))
              return
            }
            api(`/boards/constituents?code=${encodeURIComponent(board.code)}&size=6`)
              .then((payload) => {
                const items = Array.isArray(payload?.items) ? payload.items : []
                boardPeerCache.set(board.code, { at: Date.now(), items })
                setTip((prev) => (prev && prev.code === board.code ? { ...prev, items } : prev))
              })
              .catch(() => {
                setTip((prev) => (prev && prev.code === board.code ? { ...prev, items: [] } : prev))
              })
          }
          const closeBoardTip = () => {
            window.clearTimeout(tipTimer.current)
            tipTimer.current = window.setTimeout(() => setTip(null), 90)
          }
          const keepBoardTip = () => window.clearTimeout(tipTimer.current)
          const cells = []
          for (const index of market.indices || []) {
            cells.push(
              h(
                'div',
                { className: 'sw-mkt', key: index.secid },
                h('span', { className: 'sw-mkt-label' }, index.name),
                h(
                  'span',
                  { className: 'sw-mkt-value' },
                  h('span', { className: toneOf(index.changePct) }, fmt(index.price)),
                  h('span', { className: `sw-mkt-note ${toneOf(index.changePct)}` }, pct(index.changePct)),
                ),
              ),
            )
          }
          const leaders = (market.topBoards || []).slice(0, 12)
          cells.push(
            h(
              'div',
              { className: 'sw-mkt', key: 'sentiment' },
              h('span', { className: 'sw-mkt-label' }, t('market.sentiment')),
              h(
                'span',
                { className: 'sw-mkt-value' },
                h('span', { className: market.score > 0 ? 'sw-up' : market.score < 0 ? 'sw-down' : 'sw-flat' }, t(`market.regime.${market.regime}`)),
                h('span', { className: 'sw-mkt-note' }, `${market.score > 0 ? '+' : ''}${market.score}`),
              ),
              h('span', { className: 'sw-mkt-note' }, market.aboveMa20 === null ? '—' : t(market.aboveMa20 ? 'market.above' : 'market.below')),
            ),
          )
          if (market.hk) {
            cells.push(
              h(
                'div',
                { className: 'sw-mkt', key: 'sentiment-hk' },
                h('span', { className: 'sw-mkt-label' }, t('market.hkLabel')),
                h(
                  'span',
                  { className: 'sw-mkt-value' },
                  h(
                    'span',
                    { className: market.hk.score > 0 ? 'sw-up' : market.hk.score < 0 ? 'sw-down' : 'sw-flat' },
                    t(`market.regime.${market.hk.regime}`),
                  ),
                  h('span', { className: 'sw-mkt-note' }, `${market.hk.score > 0 ? '+' : ''}${market.hk.score}`),
                ),
                h('span', { className: 'sw-mkt-note' }, market.hk.aboveMa20 === null ? '—' : t(market.hk.aboveMa20 ? 'market.hkAbove' : 'market.hkBelow')),
              ),
            )
          }
          if (market.us) {
            cells.push(
              h(
                'div',
                { className: 'sw-mkt', key: 'sentiment-us' },
                h('span', { className: 'sw-mkt-label' }, t('market.usLabel')),
                h(
                  'span',
                  { className: 'sw-mkt-value' },
                  h(
                    'span',
                    { className: market.us.score > 0 ? 'sw-up' : market.us.score < 0 ? 'sw-down' : 'sw-flat' },
                    t(`market.regime.${market.us.regime}`),
                  ),
                  h('span', { className: 'sw-mkt-note' }, `${market.us.score > 0 ? '+' : ''}${market.us.score}`),
                ),
                h('span', { className: 'sw-mkt-note' }, market.us.aboveMa20 === null ? '—' : t(market.us.aboveMa20 ? 'market.usAbove' : 'market.usBelow')),
              ),
            )
          }
          const leadersRow = leaders.length
            ? h(
                'div',
                { className: 'sw-leaders', key: 'leaders' },
                h('span', { className: 'sw-leaders-label' }, t('market.leaders')),
                market.topBoardsStale ? h('span', { className: 'sw-leaders-stale' }, t('market.leadersClosed')) : null,
                h(
                  'div',
                  { className: 'sw-leaders-items' },
                  ...leaders.map((board) =>
                    h(
                      'span',
                      {
                        className: 'sw-leader-chip',
                        key: board.code,
                        onMouseEnter: (event) => openBoardTip(event, board),
                        onMouseLeave: closeBoardTip,
                      },
                      h('span', { className: 'sw-leader-name' }, displayName(board.name)),
                      h('span', { className: `sw-leader-pct ${toneOf(board.changePct)}` }, pct(board.changePct)),
                    ),
                  ),
                ),
              )
            : null
          const tipLayer =
            tip === null
              ? null
              : h(
                  'div',
                  {
                    className: 'sw-leader-tip',
                    style: { left: `${tip.left}px`, top: `${tip.top}px` },
                    onMouseEnter: keepBoardTip,
                    onMouseLeave: closeBoardTip,
                  },
                  h(
                    'div',
                    { className: 'sw-leader-tip-head' },
                    h('span', { className: 'sw-leader-tip-name' }, tip.name),
                    h('span', { className: 'sw-leader-tip-hint' }, t('market.tipLead')),
                  ),
                  tip.items === null
                    ? h('div', { className: 'sw-leader-tip-empty' }, t('app.loading'))
                    : tip.items.length === 0
                      ? h('div', { className: 'sw-leader-tip-empty' }, t('market.tipEmpty'))
                      : h(
                          'div',
                          { className: 'sw-leader-tip-list' },
                          ...tip.items.map((item) =>
                            h(
                              'div',
                              { className: 'sw-leader-tip-row', key: item.code },
                              h('span', { className: 'sw-leader-tip-code' }, item.name || item.code),
                              h('span', { className: `sw-leader-tip-pct ${toneOf(item.changePct)}` }, pct(item.changePct)),
                            ),
                          ),
                        ),
                )
          return h('div', { className: 'sw-market-block', ref: blockRef }, h('div', { className: 'sw-market' }, ...cells), leadersRow, tipLayer)
        }

        function AdviceHero(props) {
          const stock = props.stock
          const quote = stock.quote || {}
          const advice = stock.advice || null
          const score = advice ? advice.score : 0
          const industry = (stock.boards || []).find((board) => board.kind === 'industry')
          return h(
            'div',
            { className: 'sw-hero' },
            h(
              'div',
              { className: 'sw-hero-main' },
              h(
                'div',
                { className: 'sw-hero-name' },
                h('span', { className: 'sw-name' }, displayName(stock.name) || stock.code),
                h('span', { className: 'sw-code' }, stock.code),
                stock.kind && stock.kind !== 'astock'
                  ? h(Pill, { className: 'sw-pill-quiet', title: stock.kind === 'hk' || stock.kind === 'us' ? 'T+0' : 'T+1' },
                      `${kindLabel(stock.kind, t)}${stock.kind === 'hk' || stock.kind === 'us' ? ' · T+0' : ''}`)
                  : null,
                quote.state === 'preopen' ? h(Pill, { className: 'sw-pill-warn' }, t('quote.preopen')) : null,
                quote.state === 'suspended' ? h(Pill, { className: 'sw-pill-warn' }, t('quote.suspended')) : null,
                industry ? h(Pill, { className: 'sw-pill-quiet' }, displayName(industry.name)) : null,
                stock.error ? h(Pill, { className: 'sw-pill-warn' }, stock.error) : null,
              ),
              h(
                'div',
                { className: 'sw-price-line' },
                h('span', { className: 'sw-price' }, fmt(quote.price)),
                quoteIsLate(stock) ? h('span', { className: 'sw-late-badge' }, t('detail.lateQuote')) : null,
                h('span', { className: `sw-change ${toneOf(quote.changePct)}` }, pct(quote.changePct)),
                h('span', { className: `sw-change ${toneOf(quote.change)}` }, `${quote.change > 0 ? '+' : ''}${fmt(quote.change)}`),
                h('span', { className: 'sw-meta-line' }, `${t('detail.volRatio')} ${fmt(stock.trend && stock.trend.volRatio)}`),
              ),
              h('div', { className: 'sw-summary' }, advice ? advice.summary : t('detail.none')),
            ),
            h(
              'div',
              { className: 'sw-hero-side' },
              advice ? h(ActionPill, { action: advice.action }) : null,
              advice ? h('span', { className: 'sw-band' }, bandOf(advice.score).zh) : null,
              h(
                'div',
                { className: 'sw-score-row' },
                advice
                  ? h(
                      'div',
                      { className: 'sw-position' },
                      h('span', { className: 'sw-position-label' }, t('detail.position')),
                      h('span', { className: 'sw-position-value' }, advice.position),
                    )
                  : null,
                h(ScoreRing, { score, label: t('detail.score') }),
              ),
            ),
          )
        }

        function ReasonsCard(props) {
          const advice = props.advice
          const reasons = advice && Array.isArray(advice.reasons) ? advice.reasons : []
          const risks = advice && Array.isArray(advice.risks) ? advice.risks : []
          return h(
            'div',
            { className: 'sw-card sw-card-wide' },
            h('div', { className: 'sw-card-title' }, t('detail.reasons')),
            h(
              'div',
              { className: 'sw-reasons' },
              reasons.length === 0
                ? h('div', { className: 'sw-hint' }, '—')
                : reasons.map((reason, index) =>
                    h(
                      'div',
                      { className: 'sw-reason', key: index },
                      h(
                        'span',
                        {
                          className: `sw-tick ${reason.tone === 'pos' ? 'sw-tick-pos' : reason.tone === 'neg' ? 'sw-tick-neg' : 'sw-tick-neutral'}`,
                        },
                        reason.tone === 'pos' ? '↑' : reason.tone === 'neg' ? '↓' : '·',
                      ),
                      h('span', {}, reason.zh),
                    ),
                  ),
            ),
            risks.length
              ? h(
                  'div',
                  { style: { marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 } },
                  h('div', { className: 'sw-card-title', style: { marginBottom: 2 } }, t('detail.risks')),
                  ...risks.map((risk, index) =>
                    h(
                      'div',
                      { className: 'sw-reason', key: index },
                      h('span', { className: 'sw-tick sw-tick-neutral' }, '!'),
                      h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, risk.zh),
                    ),
                  ),
                )
              : null,
          )
        }

        function TechnicalCard(props) {
          const stock = props.stock
          const trend = stock.trend
          if (!trend) return h('div', { className: 'sw-card' }, h('div', { className: 'sw-card-title' }, t('detail.technical')), h('div', { className: 'sw-hint' }, '—'))
          return h(
            'div',
            { className: 'sw-card' },
            h('div', { className: 'sw-card-title' }, t('detail.technical')),
            h(
              'div',
              { className: 'sw-metrics' },
              h(Metric, { label: t('detail.ma5'), value: fmt(trend.ma5) }),
              h(Metric, { label: t('detail.ma10'), value: fmt(trend.ma10) }),
              h(Metric, { label: t('detail.ma20'), value: fmt(trend.ma20) }),
              h(Metric, { label: t('detail.ma60'), value: fmt(trend.ma60) }),
              h(Metric, { label: t('detail.rsi'), value: fmt(trend.rsi14, 1) }),
              h(Metric, { label: t('detail.volRatio'), value: fmt(trend.volRatio) }),
              h(Metric, { label: t('detail.fiveDay'), value: pct(trend.fiveDayPct), className: toneOf(trend.fiveDayPct) }),
              h(Metric, { label: t('detail.twentyDay'), value: pct(trend.twentyDayPct), className: toneOf(trend.twentyDayPct) }),
              h(Metric, { label: t('detail.support'), value: fmt(trend.low20) }),
              h(Metric, { label: t('detail.resistance'), value: fmt(trend.high20) }),
            ),
          )
        }

        function ConceptsCard(props) {
          const boards = props.stock.boards || []
          return h(
            'div',
            { className: 'sw-card' },
            h('div', { className: 'sw-card-title' }, t('detail.concepts')),
            boards.length === 0
              ? h('div', { className: 'sw-hint' }, t('detail.noBoards'))
              : h(
                  'div',
                  { className: 'sw-chips' },
                  ...boards.slice(0, 12).map((board) =>
                    h(
                      'span',
                      { className: 'sw-chip', key: board.code },
                      board.kind === 'industry' ? h('span', { className: 'sw-chip-tag' }, t('detail.industry')) : null,
                      h('span', {}, displayName(board.name)),
                      h('span', { className: toneOf(board.changePct) }, pct(board.changePct)),
                    ),
                  ),
                ),
          )
        }

        function PeersCard(props) {
          const peers = props.stock.peers || []
          const industry = (props.stock.boards || []).find((board) => board.kind === 'industry')
          return h(
            'div',
            { className: 'sw-card' },
            h('div', { className: 'sw-card-title' }, `${t('detail.peers')}${industry ? ` · ${displayName(industry.name)}` : ''}`),
            peers.length === 0
              ? h('div', { className: 'sw-hint' }, t('detail.noPeers'))
              : h(
                  'div',
                  { className: 'sw-peers' },
                  ...peers.map((peer) =>
                    h(
                      'div',
                      { className: 'sw-peer', key: peer.code },
                      h('span', { className: 'sw-peer-name' }, displayName(peer.name)),
                      h('span', { className: 'sw-peer-code' }, peer.code),
                      h('span', { className: 'sw-peer-pct ' + toneOf(peer.changePct) }, pct(peer.changePct)),
                    ),
                  ),
                ),
          )
        }

        function NewsCard(props) {
          const news = props.stock.news
          const items = news && Array.isArray(news.items) ? news.items : []
          const at = props.stock.newsAt
          return h(
            'div',
            { className: 'sw-card sw-card-wide' },
            h(
              'div',
              { className: 'sw-card-title sw-card-title-row' },
              h('span', {}, t('detail.news')),
              news
                ? h(Pill, { className: news.label === 'pos' ? 'sw-pill-up' : news.label === 'neg' ? 'sw-pill-down' : 'sw-pill-quiet' }, t(`news.${news.label}`))
                : null,
              h(
                'span',
                { className: 'sw-card-tools' },
                h('span', { className: 'sw-news-time' }, at ? `${t('news.updated')} ${new Date(at).toLocaleTimeString()}` : t('news.never')),
                h(
                  'button',
                  {
                    className: 'sw-btn sw-icon-btn',
                    type: 'button',
                    title: t('news.refresh'),
                    'aria-label': t('news.refresh'),
                    disabled: props.newsBusy,
                    onClick: props.onRefreshNews,
                  },
                  props.newsBusy ? '…' : '↻',
                ),
              ),
            ),
            items.length === 0
              ? h('div', { className: 'sw-hint' }, t('detail.noNews'))
              : h(
                  'div',
                  { className: 'sw-news' },
                  ...items.map((item, index) =>
                    h(
                      'div',
                      { className: 'sw-news-item', key: item.url || index },
                      h(
                        'a',
                        { className: 'sw-news-title', href: item.url, target: '_blank', rel: 'noreferrer noopener' },
                        item.title,
                      ),
                      h(
                        'span',
                        { className: 'sw-news-meta' },
                        h('span', { className: item.sentiment === 'pos' ? 'sw-up' : item.sentiment === 'neg' ? 'sw-down' : 'sw-flat' }, t(`news.${item.sentiment}`)),
                        h('span', {}, item.source),
                        h('span', {}, item.date),
                      ),
                    ),
                  ),
                ),
          )
        }

        function ExtrasCard(props) {
          const stock = props.stock || {}
          const code = stock.code
          const [data, setData] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')

          const load = async () => {
            if (!code) return
            setBusy(true)
            try {
              const result = await api(`/extras?code=${encodeURIComponent(code)}`)
              setData(result)
              setError('')
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }

          useEffect(() => {
            setData(null)
            setError('')
            load()
          }, [code])

          const chip = data && data.chip
          const flow = data && Array.isArray(data.fundFlow) ? data.fundFlow : []
          const signals = data && Array.isArray(data.signals) ? data.signals : []
          const flowRows = flow.slice().reverse().slice(0, 3)
          const chipText = (value, digits, suffix) => {
            if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
            return `${Number(value).toFixed(digits)}${suffix || ''}`
          }
          const sourceTag = (source) => (source ? h('span', { className: 'sw-extras-src' }, source) : null)

          return h(
            'div',
            { className: 'sw-card sw-card-wide sw-extras' },
            h(
              'div',
              { className: 'sw-card-title sw-card-title-row' },
              h('span', {}, t('detail.extras')),
              data && data.updatedAt
                ? h('span', { className: 'sw-news-time' }, `${t('news.updated')} ${new Date(data.updatedAt).toLocaleTimeString()}`)
                : null,
              h(
                'span',
                { className: 'sw-card-tools' },
                h(
                  'button',
                  { className: 'sw-btn sw-icon-btn', type: 'button', title: t('extras.refresh'), 'aria-label': t('extras.refresh'), disabled: busy, onClick: load },
                  busy ? '…' : '↻',
                ),
              ),
            ),
            error ? h('div', { className: 'sw-hint' }, error) : null,
            !data && busy ? h('div', { className: 'sw-hint' }, t('extras.loading')) : null,
            h(
              'div',
              { className: 'sw-extras-grid' },
              h(
                'div',
                { className: 'sw-extras-col' },
                h('div', { className: 'sw-extras-head' }, h('span', {}, t('extras.fundFlow')), sourceTag(data && data.fundFlowSource)),
                flowRows.length === 0
                  ? h('div', { className: 'sw-hint' }, t('extras.noFundFlow'))
                  : h(
                      'div',
                      { className: 'sw-extras-list' },
                      ...flowRows.map((row, index) =>
                        h(
                          'div',
                          { className: 'sw-extras-row', key: row.date || index },
                          h('span', { className: 'sw-extras-date' }, row.date || '—'),
                          h('span', { className: row.main > 0 ? 'sw-up' : row.main < 0 ? 'sw-down' : 'sw-flat' }, money(row.main)),
                          h('span', { className: 'sw-extras-pct' }, chipText(row.mainPct, 2, '%')),
                        ),
                      ),
                    ),
              ),
              h(
                'div',
                { className: 'sw-extras-col' },
                h('div', { className: 'sw-extras-head' }, h('span', {}, t('extras.chip')), sourceTag(data && data.chipSource)),
                chip
                  ? h(
                      'div',
                      { className: 'sw-extras-kv' },
                      h('span', {}, h('em', {}, t('extras.profitRatio')), h('strong', { className: chip.profitRatio >= 0.8 ? 'sw-up' : chip.profitRatio <= 0.2 ? 'sw-down' : '' }, chip.profitRatio === null || chip.profitRatio === undefined ? '—' : `${(Number(chip.profitRatio) * 100).toFixed(1)}%`)),
                      h('span', {}, h('em', {}, t('extras.avgCost')), h('strong', {}, chipText(chip.avgCost, 2))),
                      h('span', {}, h('em', {}, t('extras.costRange')), h('strong', {}, `${chipText(chip.cost90Low, 2)} – ${chipText(chip.cost90High, 2)}`)),
                      h('span', {}, h('em', {}, t('extras.range70')), h('strong', {}, `${chipText(chip.cost70Low, 2)} – ${chipText(chip.cost70High, 2)}`)),
                    )
                  : h('div', { className: 'sw-hint' }, t('extras.noChip')),
              ),
              h(
                'div',
                { className: 'sw-extras-col' },
                h('div', { className: 'sw-extras-head' }, h('span', {}, t('extras.signals')), sourceTag(data && data.signalsSource)),
                signals.length === 0
                  ? h('div', { className: 'sw-hint' }, t('extras.noSignals'))
                  : h(
                      'div',
                      { className: 'sw-extras-list' },
                      ...signals.slice(0, 4).map((item, index) =>
                        h(
                          'div',
                          { className: 'sw-extras-row', key: `${item.type}-${item.date}-${index}` },
                          h('span', { className: 'sw-extras-date' }, item.date || '—'),
                          h('span', { className: /golden|oversold|breakout_up|reversal_up/.test(String(item.type)) ? 'sw-up' : /death|overbought|breakout_down|reversal_down/.test(String(item.type)) ? 'sw-down' : 'sw-flat' }, item.label || item.type),
                          h('span', { className: 'sw-extras-pct' }, chipText(item.close, 2)),
                        ),
                      ),
                    ),
              ),
            ),
          )
        }

        function ScoreRing(props) {
          const score = Math.max(-100, Math.min(100, Number(props.score) || 0))
          const ratio = Math.abs(score) / 100
          const radius = 26
          const circumference = 2 * Math.PI * radius
          const dash = Math.max(0.01, circumference * ratio)
          const tone = score > 0 ? 'var(--sw-up)' : score < 0 ? 'var(--sw-down)' : 'var(--dsw-alias-border-l2)'
          return h(
            'div',
            { className: 'sw-ring', title: props.label + ': ' + score },
            h(
              'svg',
              { viewBox: '0 0 76 76', className: 'sw-ring-svg', role: 'img', 'aria-label': (props.label || '') + ' ' + score },
              h('circle', { cx: 38, cy: 38, r: radius, className: 'sw-ring-track' }),
              ratio > 0
                ? h('circle', {
                    cx: 38,
                    cy: 38,
                    r: radius,
                    className: 'sw-ring-fill',
                    stroke: tone,
                    style: {
                      strokeDasharray: dash + ' ' + circumference,
                      transform: 'rotate(-90deg)',
                      transformOrigin: '38px 38px',
                    },
                  })
                : null,
              h(
                'text',
                { x: 38, y: 43, className: 'sw-ring-value', textAnchor: 'middle', fill: tone === 'var(--dsw-alias-border-l2)' ? 'var(--dsw-alias-label-secondary)' : tone },
                (score > 0 ? '+' : '') + score,
              ),
            ),
            h('span', { className: 'sw-ring-label' }, props.label || ''),
          )
        }

        function candlePath(from, to) {
          return from === to ? null : from > to ? 'down' : 'up'
        }

        function IntradayChart(props) {
          const stock = props.stock || {}
          const [state, setState] = useState({ loading: true, error: '', bars: [], price: null, prevClose: null })
          const levels = Array.isArray(props.levels) ? props.levels : []
          const plan = props.plan || {}
          const [hover, setHover] = useState(null)

          useEffect(() => {
            let alive = true
            if (!stock.code) return () => {}
            setState((previous) => ({ ...previous, loading: true, error: '' }))
            api('/chart?code=' + encodeURIComponent(stock.code) + '&limit=240')
              .then((data) => {
                if (!alive) return
                setState({
                  loading: false,
                  error: '',
                  bars: Array.isArray(data.bars) ? data.bars : [],
                  price: Number.isFinite(data.price) ? data.price : null,
                  prevClose: Number.isFinite(data.prevClose) ? data.prevClose : null,
                })
              })
              .catch((error) => {
                if (!alive) return
                setState({ loading: false, error: error && error.message ? error.message : String(error), bars: [], price: null, prevClose: null })
              })
            return () => {
              alive = false
            }
          }, [stock.code, stock.scannedAt])

          if (state.loading) return h('div', { className: 'sw-chart-empty' }, t('forecast.chartLoading'))
          const bars = state.bars.slice(-96)
          if (!bars.length) {
            return h('div', { className: 'sw-chart-empty' }, state.error ? t('forecast.chartFailed') : t('forecast.chartEmpty'))
          }

          const width = 720
          const height = 282
          const padLeft = 46
          const padRight = 74
          const padTop = 10
          const chartBottom = 186
          const volumeTop = 200
          const volumeBottom = 248

          const price = state.price || bars[bars.length - 1].close
          const visibleLevels = levels.filter((level) => Math.abs(level.distancePct) <= 8)
          const prices = bars.map((bar) => bar.high).concat(bars.map((bar) => bar.low))
          if (price) prices.push(price)
          for (const level of visibleLevels) prices.push(level.price)
          if (Number.isFinite(plan.longTrigger)) prices.push(plan.longTrigger)
          if (Number.isFinite(plan.stop)) prices.push(plan.stop)
          if (state.prevClose) prices.push(state.prevClose)
          const max = Math.max(...prices)
          const min = Math.min(...prices)
          const pad = (max - min) * 0.08 || max * 0.01
          const top = max + pad
          const bottom = Math.max(0.0001, min - pad)
          const y = (value) => padTop + ((top - value) / (top - bottom)) * (chartBottom - padTop)
          const step = (width - padLeft - padRight) / bars.length
          const bw = Math.max(1.5, step * 0.6)
          const volumes = bars.map((bar) => bar.volume || 0)
          const vmax = Math.max(1, ...volumes)
          const vy = (value) => volumeBottom - (value / vmax) * (volumeBottom - volumeTop)
          const first = bars[0].date || ''
          const last = bars[bars.length - 1].date || ''
          const shortTime = (text) => (text.length >= 16 ? text.slice(11, 16) : text)

          const gridValues = [top, (top + bottom) / 2, bottom]
          const lines = []
          for (const level of visibleLevels) {
            const tone = level.kind === 'resistance' ? 'var(--sw-up)' : 'var(--sw-down)'
            lines.push(
              h('line', { key: 'lv' + level.price + level.kind, x1: padLeft, x2: width - padRight, y1: y(level.price), y2: y(level.price), stroke: tone, strokeWidth: 1, strokeDasharray: '4 3', opacity: 0.75 }),
            )
            lines.push(
              h('text', { key: 'lvt' + level.price + level.kind, x: width - padRight + 4, y: y(level.price) + 3, fill: tone, className: 'sw-chart-tag' }, String(level.price)),
            )
          }
          if (Number.isFinite(plan.pivot)) {
            lines.push(h('line', { key: 'pivot', x1: padLeft, x2: width - padRight, y1: y(plan.pivot), y2: y(plan.pivot), stroke: 'var(--dsw-alias-label-secondary)', strokeWidth: 1, opacity: 0.55 }))
            lines.push(h('text', { key: 'pivott', x: width - padRight + 4, y: y(plan.pivot) + 3, className: 'sw-chart-tag sw-chart-tag-quiet' }, String(plan.pivot)))
          }
          if (Number.isFinite(plan.longTrigger)) {
            lines.push(h('line', { key: 'lt', x1: padLeft, x2: width - padRight, y1: y(plan.longTrigger), y2: y(plan.longTrigger), stroke: 'var(--sw-up)', strokeWidth: 1, strokeDasharray: '2 3', opacity: 0.8 }))
          }
          if (Number.isFinite(plan.stop)) {
            lines.push(h('line', { key: 'stop', x1: padLeft, x2: width - padRight, y1: y(plan.stop), y2: y(plan.stop), stroke: 'var(--sw-down)', strokeWidth: 1, strokeDasharray: '2 3', opacity: 0.8 }))
          }

          const candles = bars.map((bar, index) => {
            const cx = padLeft + step * index + step / 2
            const openY = y(bar.open)
            const closeY = y(bar.close)
            const highY = y(bar.high)
            const lowY = y(bar.low)
            const rising = bar.close >= bar.open
            const tone = rising ? 'var(--sw-up)' : 'var(--sw-down)'
            const bodyTop = Math.min(openY, closeY)
            const bodyHeight = Math.max(1, Math.abs(closeY - openY))
            return h(
              'g',
              { key: 'c' + index },
              h('line', { x1: cx, x2: cx, y1: highY, y2: lowY, stroke: tone, strokeWidth: 1 }),
              h('rect', { x: cx - bw / 2, y: bodyTop, width: bw, height: bodyHeight, fill: rising ? tone : 'transparent', stroke: tone, strokeWidth: 1 }),
              h('rect', { x: cx - bw / 2, y: vy(volumes[index]), width: bw, height: Math.max(1, volumeBottom - vy(volumes[index])), fill: tone, opacity: 0.35 }),
            )
          })

          const onMove = (event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            if (!rect.width || !rect.height) return
            const x = ((event.clientX - rect.left) / rect.width) * width
            const y = ((event.clientY - rect.top) / rect.height) * height
            const index = Math.max(0, Math.min(bars.length - 1, Math.floor((x - padLeft) / step)))
            const bar = bars[index]
            const price = top - ((y - padTop) / (chartBottom - padTop)) * (top - bottom)
            const dy = Math.max(padTop, Math.min(chartBottom, y))
            setHover((prev) =>
              prev && prev.index === index && Math.abs(prev.y - dy) < 1
                ? prev
                : {
                    index,
                    x: padLeft + step * index + step / 2,
                    y: dy,
                    bar,
                    price: Math.max(bottom, Math.min(top, price)),
                  },
            )
          }
          const barText = (value) => (Number.isFinite(value) ? value.toFixed(value >= 100 ? 2 : 3) : '—')
          const amberPrice = hover && hover.bar && Number.isFinite(hover.bar.close) ? hover.bar.close : price
          const amberTagY = Number.isFinite(amberPrice)
            ? Math.max(padTop, Math.min(volumeBottom - 16, y(amberPrice) - 8))
            : -99
          const mouseTagY = hover
            ? (() => {
                const base = Math.max(padTop, Math.min(volumeBottom - 16, hover.y - 8))
                if (Math.abs(base - amberTagY) >= 18) return base
                return Math.max(padTop, Math.min(volumeBottom - 16, base + (base >= amberTagY ? 18 : -18)))
              })()
            : padTop
          const cross = hover
            ? h(
                'g',
                { className: 'sw-chart-cross' },
                h('line', { x1: hover.x, x2: hover.x, y1: padTop, y2: volumeBottom }),
                h('line', { x1: padLeft, x2: width - padRight, y1: hover.y, y2: hover.y }),
                h('rect', {
                  x: width - padRight + 2,
                  y: mouseTagY,
                  width: 68,
                  height: 16,
                  rx: 3,
                  className: 'sw-chart-pill',
                }),
                h(
                  'text',
                  {
                    x: width - padRight + 6,
                    y: mouseTagY + 11,
                    className: 'sw-chart-pill-text',
                  },
                  barText(hover.price),
                ),
                h('rect', {
                  x: Math.max(padLeft, Math.min(width - padRight - 90, hover.x - 45)),
                  y: volumeBottom + 7,
                  width: 90,
                  height: 15,
                  rx: 3,
                  className: 'sw-chart-pill',
                }),
                h(
                  'text',
                  {
                    x: Math.max(padLeft, Math.min(width - padRight - 90, hover.x - 45)) + 45,
                    y: volumeBottom + 18,
                    textAnchor: 'middle',
                    className: 'sw-chart-pill-text',
                  },
                  hover.bar.date.slice(11),
                ),
                h(
                  'text',
                  { x: padLeft + 4, y: padTop + 11, className: 'sw-chart-hover-info' },
                  `${hover.bar.date}  O ${barText(hover.bar.open)}  H ${barText(hover.bar.high)}  L ${barText(hover.bar.low)}  C ${barText(hover.bar.close)}`,
                ),
              )
            : null

          return h(
            'div',
            { className: 'sw-chart' },
            h(
              'svg',
              { viewBox: '0 0 ' + width + ' ' + height, className: 'sw-chart-svg', preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': t('forecast.chart'), onMouseMove: onMove, onMouseLeave: () => setHover(null) },
              gridValues.map((value, index) =>
                h('g', { key: 'grid' + index },
                  h('line', { x1: padLeft, x2: width - padRight, y1: y(value), y2: y(value), stroke: 'var(--dsw-alias-border-l1)', strokeWidth: 1 }),
                  h('text', { x: padLeft - 6, y: y(value) + 3, textAnchor: 'end', className: 'sw-chart-axis' }, value.toFixed(value >= 100 ? 1 : 3)),
                ),
              ),
              lines,
              candles,
              cross,
              h('line', { x1: padLeft, x2: width - padRight, y1: volumeBottom, y2: volumeBottom, stroke: 'var(--dsw-alias-border-l1)' }),
              h('text', { x: padLeft, y: height - 4, className: 'sw-chart-axis' }, shortTime(first)),
              h('text', { x: width - padRight, y: height - 4, textAnchor: 'end', className: 'sw-chart-axis' }, shortTime(last)),
              Number.isFinite(amberPrice)
                ? h(
                    'g',
                    { className: 'sw-chart-price' },
                    h('line', {
                      x1: padLeft,
                      x2: width - padRight,
                      y1: y(amberPrice),
                      y2: y(amberPrice),
                      stroke: 'var(--sw-warn, #f0b429)',
                      strokeWidth: 1,
                      strokeDasharray: '6 4',
                      opacity: 0.95,
                    }),
                    h('rect', {
                      x: width - padRight + 2,
                      y: amberTagY,
                      width: 68,
                      height: 16,
                      rx: 3,
                      className: 'sw-chart-pill',
                    }),
                    h(
                      'text',
                      {
                        x: width - padRight + 6,
                        y: amberTagY + 11,
                        className: 'sw-chart-price-text',
                      },
                      barText(amberPrice),
                    ),
                  )
                : null,
            ),
            h('div', { className: 'sw-chart-foot' },
              h('span', {}, t('forecast.chartHint')),
              h('span', { className: 'sw-chart-src' }, state.error || ''),
            ),
          )
        }

        function ForecastPanel(props) {
          const forecast = props.stock ? props.stock.forecast : null
          if (!forecast) return null
          const score = Number(forecast.score) || 0
          const side = score >= 0 ? 'up' : 'down'
          const width = Math.min(50, Math.abs(score) / 2)
          const money = (value) => (Number.isFinite(value) ? value.toFixed(value >= 100 ? 2 : 3) : '—')
          const confidence = (level) => t('forecast.confidence.' + (level || 'low'))
          const planCell = (label, value, tone) =>
            h(
              'div',
              { className: 'sw-fc-cell' },
              h('span', { className: 'sw-fc-cell-label' }, label),
              h('b', { className: tone ? 'sw-' + tone : '' }, money(value)),
            )
          const levels = Array.isArray(forecast.levels) ? forecast.levels : []
          const sortedLevels = levels.slice().sort((left, right) => right.price - left.price)
          const nearestLevel = sortedLevels.reduce((best, level, index) => {
            const gap = Math.abs(level.price - forecast.price)
            return !best || gap < best.gap ? { gap, index } : best
          }, null)
          const horizons = Array.isArray(forecast.horizons) ? forecast.horizons : []
          const bull = (forecast.reasons && forecast.reasons.bull) || []
          const bear = (forecast.reasons && forecast.reasons.bear) || []
          const reasonList = (items, tone) =>
            items.length
              ? items.map((item, index) =>
                  h(
                    'div',
                    { className: 'sw-fc-reason', key: tone + index },
                    h('b', { className: tone === 'up' ? 'sw-up' : 'sw-down' }, item.title),
                    h('span', {}, item.detail),
                  ),
                )
              : h('div', { className: 'sw-fc-empty' }, t('forecast.noReasons'))

          return h(
            'div',
            { className: 'sw-card sw-forecast' },
            h(
              'div',
              { className: 'sw-fc-head' },
              h('span', { className: 'sw-card-title' }, t('forecast.title')),
              h('span', { className: 'sw-fc-bias', 'data-bias': forecast.bias }, t('forecast.bias.' + forecast.bias)),
              h('span', { className: 'sw-fc-atr' }, t('forecast.atr') + ' ' + forecast.atrPct + '%'),
            ),
            h('div', { className: 'sw-fc-summary' }, forecast.summary),
            h(
              'div',
              { className: 'sw-fc-block' },
              h('div', { className: 'sw-sub-title' }, t('forecast.plan')),
              h(
                'div',
                { className: 'sw-fc-grid' },
                planCell(t('forecast.pivot'), forecast.intraday.pivot),
                planCell(t('forecast.longTrigger'), forecast.intraday.longTrigger, 'up'),
                planCell(t('forecast.longTarget'), forecast.intraday.longTarget, 'up'),
                planCell(t('forecast.shortTarget'), forecast.intraday.shortTarget, 'down'),
                planCell(t('forecast.stop'), forecast.intraday.stop, 'down'),
              ),
              h('div', { className: 'sw-fc-note' }, forecast.intraday.note),
            ),
            h(
              'div',
              { className: 'sw-fc-block' },
              h('div', { className: 'sw-sub-title' }, t('forecast.levels')),
              h(
                'div',
                { className: 'sw-levels-row' },
                h(
                  'div',
                  { className: 'sw-levels-chart' },
                  h(IntradayChart, { stock: props.stock, levels: levels, plan: forecast.intraday }),
                ),
                h(
                  'div',
                  { className: 'sw-levels-list' },
                  sortedLevels.length
                    ? sortedLevels.map((level, index) =>
                        h(
                          'div',
                          {
                            className: 'sw-fc-level' + (nearestLevel && nearestLevel.index === index ? ' is-nearest' : ''),
                            key: 'level' + index,
                          },
                          nearestLevel && nearestLevel.index === index
                            ? h('span', { className: 'sw-fc-near' }, t('forecast.near'))
                            : null,
                          h('b', { className: 'sw-mono' }, money(level.price)),
                          h('span', { className: 'sw-fc-tag', 'data-kind': level.kind }, t('forecast.' + level.kind)),
                          h('span', { className: 'sw-fc-tag' }, t('forecast.' + (level.strength || 'weak'))),
                          h('span', { className: 'sw-fc-dist' }, (level.distancePct > 0 ? '+' : '') + level.distancePct + '%'),
                          h('span', { className: 'sw-fc-action' }, level.action),
                        ),
                      )
                    : h('div', { className: 'sw-fc-empty' }, '—'),
                ),
              ),
            ),
            h(
              'div',
              { className: 'sw-fc-block' },
              h('div', { className: 'sw-sub-title' }, t('forecast.horizon')),
              h(
                'div',
                { className: 'sw-fc-horizons' },
                horizons.map((item) =>
                  h(
                    'div',
                    { className: 'sw-fc-horizon', key: 'h' + item.days },
                    h('div', { className: 'sw-fc-horizon-head' },
                      h('span', {}, item.days === 5 ? t('forecast.days5') : t('forecast.days30')),
                      h('span', { className: item.pct >= 0 ? 'sw-up' : 'sw-down' }, (item.pct > 0 ? '+' : '') + item.pct + '%'),
                    ),
                    h('div', { className: 'sw-fc-horizon-target' }, h('b', { className: 'sw-mono' }, money(item.target))),
                    h('div', { className: 'sw-fc-horizon-range' }, t('forecast.range') + ' ' + money(item.low) + ' – ' + money(item.high)),
                    h('div', { className: 'sw-fc-horizon-foot' }, confidence(item.confidence)),
                    h('div', { className: 'sw-fc-method' }, item.method),
                  ),
                ),
              ),
            ),
            h(
              'div',
              { className: 'sw-fc-block' },
              h('div', { className: 'sw-sub-title' }, t('forecast.reasons')),
              h('div', { className: 'sw-fc-reasons' },
                h('div', { className: 'sw-fc-reason-col' }, h('div', { className: 'sw-fc-reason-head sw-up' }, t('forecast.bull')), reasonList(bull, 'up')),
                h('div', { className: 'sw-fc-reason-col' }, h('div', { className: 'sw-fc-reason-head sw-down' }, t('forecast.bear')), reasonList(bear, 'down')),
              ),
            ),
            h('div', { className: 'sw-fc-score-note' }, t('forecast.scoreNote')),
          )
        }

        const DETAIL_BLOCKS = ['advice', 'forecast', 'holding', 'reasons', 'technical', 'concepts', 'peers', 'news', 'extras']
        const DETAIL_BLOCK_KEYS = {
          advice: 'layout.advice',
          forecast: 'layout.forecast',
          holding: 'layout.holding',
          reasons: 'layout.reasons',
          technical: 'layout.technical',
          concepts: 'layout.concepts',
          peers: 'layout.peers',
          news: 'layout.news',
          extras: 'layout.extras',
        }
        const DETAIL_CARD_BLOCKS = ['technical', 'concepts', 'peers', 'news', 'extras']

        function normalizeDetailOrder(raw) {
          const list = Array.isArray(raw) ? raw.filter((id) => DETAIL_BLOCKS.includes(id)) : []
          const unique = list.filter((id, index) => list.indexOf(id) === index)
          return [...unique, ...DETAIL_BLOCKS.filter((id) => !unique.includes(id))]
        }

        function loadDetailOrder() {
          try {
            const raw = window.localStorage.getItem('sw.detailLayout')
            return normalizeDetailOrder(raw ? JSON.parse(raw) : null)
          } catch (error) {
            return DETAIL_BLOCKS.slice()
          }
        }

        function normalizeDetailOrder(raw, hidden) {
          const fixed = Array.isArray(hidden) ? hidden : []
          const list = Array.isArray(raw) ? raw.filter((id) => DETAIL_BLOCKS.includes(id) && !fixed.includes(id)) : []
          const unique = list.filter((id, index) => list.indexOf(id) === index)
          const rest = DETAIL_BLOCKS.filter((id) => !fixed.includes(id) && !unique.includes(id))
          return [...unique, ...rest]
        }

        function normalizeDetailHidden(raw) {
          const list = Array.isArray(raw) ? raw.filter((id) => DETAIL_BLOCKS.includes(id)) : []
          return list.filter((id, index) => list.indexOf(id) === index)
        }

        const DETAIL_SAMPLES = {
          advice: '加仓 · 评分 62 · ¥1410.27 +0.57%',
          forecast: '5 日 +3.2% · 30 日 +7.5% · 关键位 1388 / 1432',
          holding: '1000 股 · 成本 1.230 · 浮盈 +8.4%',
          reasons: '站上 20 日线、量比 1.6；留意板块回落风险',
          technical: 'MA20 1.185 · RSI14 58 · 量比 1.6',
          concepts: 'HBM · 存储芯片 · 先进封装',
          peers: '中芯国际 +2.1% · 华虹公司 +1.4%',
          news: '政策加码算力基建，板块午后持续走强',
          extras: '主力净流入 +1.2 亿 · 获利盘 62% · MA 金叉',
        }

        function DetailLayoutButton(props) {
          return h(
            'div',
            { className: `sw-card${props.className ? ` ${props.className}` : ''}` },
            h(
              'div',
              { className: 'sw-card-title-row' },
              h('span', { className: 'sw-card-title', style: { marginBottom: '0' } }, t('settings.detailLayout'), hintDot(t('settings.detailLayoutHint'))),
              h(
                'span',
                { className: 'sw-card-tools' },
                h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', onClick: props.onOpen }, t('layout.edit')),
              ),
            ),
          )
        }

        function DetailLayoutModal(props) {
          const visible = normalizeDetailOrder(props.order, props.hidden)
          const hidden = DETAIL_BLOCKS.filter((id) => normalizeDetailHidden(props.hidden).includes(id))
          const [drag, setDrag] = useState(null)

          const commit = (nextVisible, nextHidden) => {
            props.onChange(nextVisible)
            props.onHidden(nextHidden)
          }
          const remove = (id) => {
            if (visible.length <= 1) return
            commit(visible.filter((item) => item !== id), [...hidden.filter((item) => item !== id), id])
          }
          const restore = (id, index) => {
            const next = visible.filter((item) => item !== id)
            const at = typeof index === 'number' ? Math.min(Math.max(index, 0), next.length) : next.length
            next.splice(at, 0, id)
            commit(next, hidden.filter((item) => item !== id))
          }
          const moveTo = (id, index) => {
            const next = visible.filter((item) => item !== id)
            const at = Math.min(Math.max(index, 0), next.length)
            next.splice(at, 0, id)
            commit(next, hidden)
          }
          const sample = (id) => h('span', { className: 'sw-layout-sample', title: DETAIL_SAMPLES[id] }, DETAIL_SAMPLES[id])
          const badge = (id) =>
            h(
              'span',
              { className: 'sw-layout-badge', 'data-half': DETAIL_CARD_BLOCKS.includes(id) ? 'true' : 'false' },
              DETAIL_CARD_BLOCKS.includes(id) ? t('layout.half') : t('layout.full'),
            )

          const hiddenList = hidden.length
            ? h(
                'div',
                {
                  className: 'sw-layout-list',
                  onDragOver: (event) => event.preventDefault(),
                },
                ...hidden.map((id) =>
                  h(
                    'div',
                    {
                      key: id,
                      className: 'sw-layout-item sw-layout-item-muted',
                      draggable: true,
                      onDragStart: (event) => {
                        setDrag({ id, zone: 'hidden' })
                        event.dataTransfer.effectAllowed = 'move'
                        event.dataTransfer.setData('text/plain', id)
                      },
                      onDragEnd: () => setDrag(null),
                    },
                    h('span', { className: 'sw-layout-handle', 'aria-hidden': 'true' }, '⠿'),
                    h('span', { className: 'sw-layout-name' }, t(DETAIL_BLOCK_KEYS[id])),
                    badge(id),
                    sample(id),
                    h('button', { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', title: t('layout.add'), onClick: () => restore(id) }, '＋'),
                  ),
                ),
              )
            : h('div', { className: 'sw-layout-empty' }, t('layout.hiddenEmpty'))

          return h(
            'div',
            {
              className: 'sw-modal',
              onClick: (event) => {
                if (event.target === event.currentTarget) props.onClose()
              },
            },
            h(
              'div',
              { className: 'sw-modal-card sw-layout-modal' },
              h(
                'div',
                { className: 'sw-modal-head' },
                h('div', { className: 'sw-modal-title' }, t('settings.detailLayout')),
                h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: props.onClose }, '✕'),
              ),
              h(
                'div',
                { className: 'sw-modal-body sw-layout-body' },
                h('div', { className: 'sw-hint' }, t('layout.modalHint')),
                h(
                  'div',
                  { className: 'sw-layout-preview' },
                  ...visible.map((id, index) =>
                    h(
                      'div',
                      {
                        key: id,
                        className: 'sw-layout-preview-cell',
                        'data-half': DETAIL_CARD_BLOCKS.includes(id) ? 'true' : 'false',
                        'data-dragging': drag && drag.id === id && drag.zone === 'preview' ? 'true' : 'false',
                        draggable: true,
                        title: t('layout.previewHint'),
                        onDragStart: (event) => {
                          setDrag({ id, zone: 'preview' })
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData('text/plain', id)
                        },
                        onDragOver: (event) => {
                          event.preventDefault()
                          event.dataTransfer.dropEffect = 'move'
                        },
                        onDragEnter: () => {
                          if (!drag || drag.id === id) return
                          if (drag.zone === 'hidden') restore(drag.id, index)
                          else moveTo(drag.id, index)
                        },
                        onDrop: (event) => {
                          event.preventDefault()
                          setDrag(null)
                        },
                        onDragEnd: () => setDrag(null),
                      },
                      h(
                        'span',
                        { className: 'sw-layout-preview-main' },
                        h(
                          'span',
                          { className: 'sw-layout-preview-head' },
                          h('span', { className: 'sw-layout-preview-name' }, t(DETAIL_BLOCK_KEYS[id])),
                          h('span', { className: 'sw-layout-badge', 'data-half': DETAIL_CARD_BLOCKS.includes(id) ? 'true' : 'false' }, DETAIL_CARD_BLOCKS.includes(id) ? t('layout.half') : t('layout.full')),
                        ),
                        h('span', { className: 'sw-layout-preview-sample' }, DETAIL_SAMPLES[id]),
                      ),
                      h(
                        'button',
                        {
                          className: 'sw-btn sw-btn-sm sw-btn-ghost sw-layout-preview-del',
                          type: 'button',
                          title: t('layout.remove'),
                          disabled: visible.length <= 1,
                          onClick: () => remove(id),
                        },
                        '×',
                      ),
                    ),
                  ),
                ),
                h('div', { className: 'sw-layout-zone' }, h('div', { className: 'sw-layout-zone-title' }, `${t('layout.hidden')} (${hidden.length})`), hiddenList),
              ),
              h(
                'div',
                { className: 'sw-modal-foot' },
                h(
                  'button',
                  {
                    className: 'sw-btn sw-btn-sm',
                    type: 'button',
                    onClick: () => {
                      props.onChange(DETAIL_BLOCKS.slice())
                      props.onHidden([])
                    },
                  },
                  t('layout.reset'),
                ),
                h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', onClick: props.onClose }, t('layout.close')),
              ),
            ),
          )
        }

        function Detail(props) {
          const stock = props.stock
          const labels = props.labels || {}
          const [dialog, setDialog] = useState(null)
          if (!stock) {
            return h(
              'div',
              { className: 'sw-detail' },
              h('div', { className: 'sw-empty' }, h('span', {}, props.loading ? t('app.loading') : t('detail.none'))),
            )
          }
          const order = normalizeDetailOrder(props.order, props.hidden)
          const blocks = []
          let cardBuffer = []
          const flushCards = () => {
            if (!cardBuffer.length) return
            blocks.push(h('div', { className: 'sw-cards', key: `cards-${blocks.length}` }, ...cardBuffer))
            cardBuffer = []
          }
          for (const id of order) {
            if (DETAIL_CARD_BLOCKS.includes(id)) {
              if (id === 'technical') cardBuffer.push(h(TechnicalCard, { stock, key: 'technical' }))
              else if (id === 'concepts') cardBuffer.push(h(ConceptsCard, { stock, key: 'concepts' }))
              else if (id === 'peers') cardBuffer.push(h(PeersCard, { stock, key: 'peers' }))
              else if (id === 'extras') cardBuffer.push(h(ExtrasCard, { stock, key: 'extras' }))
              else cardBuffer.push(h(NewsCard, { stock, key: 'news', newsBusy: props.newsBusy, onRefreshNews: props.onRefreshNews }))
              continue
            }
            flushCards()
            if (id === 'advice') blocks.push(h(AdviceHero, { stock, key: 'advice' }))
            else if (id === 'forecast') blocks.push(h(ForecastPanel, { stock, key: 'forecast' }))
            else if (id === 'holding' && stock.holding) blocks.push(h(HoldingCard, { stock, key: 'holding', onTips: () => setDialog('tips'), onEdit: () => setDialog('position'), onTrade: () => setDialog('trade') }))
            else if (id === 'reasons') blocks.push(h(ReasonsCard, { advice: stock.advice, key: 'reasons' }))
          }
          flushCards()
          return h(
            'div',
            { className: 'sw-detail' },
            ...blocks,
            h(
              'div',
              { className: 'sw-footer' },
              h('span', {}, t('app.disclaimer')),
              h('span', {}, `${stock.source ? `${labels[stock.source] || stock.source} · ` : ''}${t('footer.updated')} ${stock.scannedAt ? new Date(stock.scannedAt).toLocaleTimeString() : '—'}`),
              stock.source === 'tencent' ? h('span', { className: 'sw-fallback-note' }, t('detail.fallbackSource')) : null,
            ),
            dialog === 'tips'
              ? h(TipsDialog, { stock, onClose: () => setDialog(null) })
              : dialog === 'position'
                ? h(HoldingDialog, { stock, onChanged: props.onChanged, onClose: () => setDialog(null) })
                : dialog === 'trade'
                  ? h(TradeDialog, { stock, onChanged: props.onChanged, onClose: () => setDialog(null) })
                  : null,
          )
        }

        function money(value, digits = 2) {
          if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
          const n = Number(value)
          return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
        }

        function HoldingCard(props) {
          const stock = props.stock
          const holding = stock && stock.holding
          const plan = stock && stock.plan
          const planText = (() => {
            if (!plan) return ''
            if (plan.side === 'add') return t('hold.planAdd').replace('{n}', String(plan.shares))
            if (plan.side === 'reduce') return t('hold.planReduce').replace('{n}', String(plan.shares))
            return t('hold.planHold')
          })()
          return h(
            'section',
            { className: 'sw-card sw-hold-card' },
            h(
              'div',
              { className: 'sw-card-head' },
              h('h3', {}, t('hold.title')),
              h(
                'div',
                { className: 'sw-hold-actions' },
                h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onTips }, t('tips.button')),
                h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onEdit }, t('hold.edit')),
                h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onTrade }, t('hold.trade')),
              ),
            ),
            holding
              ? h(
                  'div',
                  { className: 'sw-hold-grid' },
                  h('div', { className: 'sw-hold-cell' }, h('span', {}, t('hold.qty')), h('strong', {}, `${holding.qty}`)),
                  h('div', { className: 'sw-hold-cell' }, h('span', {}, t('hold.cost')), h('strong', {}, fmt(holding.cost, 3))),
                  h('div', { className: 'sw-hold-cell' }, h('span', {}, t('hold.value')), h('strong', {}, fmt(holding.value))),
                  h(
                    'div',
                    { className: 'sw-hold-cell' },
                    h('span', {}, t('hold.pnl')),
                    h('strong', { className: toneOf(holding.pnlPct) }, `${money(holding.pnl)} (${pct(holding.pnlPct)})`),
                  ),
                  h(
                    'div',
                    { className: 'sw-hold-cell' },
                    h('span', {}, t('hold.weight')),
                    h('strong', {}, holding.weight === null ? '—' : `${fmt(holding.weight, 1)}%`),
                  ),
                )
              : h('div', { className: 'sw-hold-empty' }, t('hold.none')),
            plan
              ? h(
                  'div',
                  { className: 'sw-hold-plan' },
                  h('span', { className: `sw-plan-pill ${plan.side === 'add' ? 'sw-pill-up' : plan.side === 'reduce' ? 'sw-pill-down' : 'sw-pill-quiet'}` }, planText),
                  plan.invalidationText ? h('span', { className: 'sw-hold-invalidation' }, `${t('hold.invalidation')} · ${plan.invalidationText}`) : null,
                  plan.sellable !== undefined && stock.kind !== 'hk' && stock.kind !== 'us'
                    ? h('span', { className: 'sw-hold-sellable' }, t('hold.sellable').replace('{n}', String(plan.sellable)))
                    : null,
                )
              : null,
          )
        }

        function ModalShell(props) {
          return h(
            'div',
            { className: 'sw-modal', role: 'dialog', 'aria-modal': 'true' },
            h(
              'div',
              { className: 'sw-modal-card' },
              h(
                'div',
                { className: 'sw-modal-head' },
                h(
                  'div',
                  { className: 'sw-modal-titles' },
                  h('strong', {}, props.title),
                  props.subtitle ? h('span', { className: 'sw-modal-sub' }, props.subtitle) : null,
                ),
                h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onClose }, '✕'),
              ),
              props.children,
            ),
          )
        }

        function TipsDialog(props) {
          const stock = props.stock || {}
          const [state, setState] = useState({ loading: true, tips: null, error: '' })
          const [stats, setStats] = useState(null)
          const [copied, setCopied] = useState(false)
          const [condBusy, setCondBusy] = useState(false)
          const [condMsg, setCondMsg] = useState('')
          const [condError, setCondError] = useState('')

          useEffect(() => {
            let alive = true
            setState({ loading: true, tips: null, error: '' })
            ;(async () => {
              try {
                const data = await api(`/tips?code=${encodeURIComponent(stock.code || '')}`)
                if (alive) {
                  setState({ loading: false, tips: data?.tips || null, error: '' })
                  setStats(data?.stats || null)
                }
              } catch (error) {
                if (alive) setState({ loading: false, tips: null, error: error?.message || String(error) })
              }
            })()
            return () => {
              alive = false
            }
          }, [stock.code])

          const tips = state.tips
          const urgency = tips
            ? tips.urgency === 'today'
              ? t('tips.urgencyToday')
              : tips.urgency === 'this-week'
                ? t('tips.urgencyWeek')
                : t('tips.urgencyWait')
            : ''

          const copyOrder = async () => {
            const text = tips && tips.order ? tips.order.text : ''
            if (!text) return
            try {
              await navigator.clipboard.writeText(text)
              setCopied(true)
              setTimeout(() => setCopied(false), 1600)
            } catch {
              setCopied(false)
            }
          }

          const createCondition = async () => {
            if (condBusy || !tips || !tips.condition) return
            setCondBusy(true)
            setCondError('')
            try {
              const rule = {
                name: `${stock.name || stock.code} · ${tips.title}`,
                enabled: true,
                scope: 'stock',
                codes: [stock.code],
                tree: { op: 'and', items: [tips.condition] },
                dailyLimit: 20,
                cooldownMin: 30,
                channel: '',
              }
              await api('/conditions/save', { rule })
              setCondMsg(t('tips.conditionCreated'))
            } catch (err) {
              setCondError(err?.message || String(err))
            } finally {
              setCondBusy(false)
            }
          }

          const body = h(
            'div',
            { className: 'sw-modal-body' },
            state.loading
              ? h('div', { className: 'sw-hint' }, t('tips.loading'))
              : state.error
                ? h('div', { className: 'sw-error' }, state.error)
                : tips
                  ? [
                      h(
                        'div',
                        { className: 'sw-tips-head', key: 'head' },
                        h('strong', { className: 'sw-tips-title', 'data-tone': tips.tone || 'muted' }, tips.title),
                        h('span', { className: 'sw-tips-urgency' }, urgency),
                      ),
                      tips.pitch
                        ? h(
                            'div',
                            { className: 'sw-tips-pitch', key: 'pitch' },
                            h('span', { className: 'sw-tips-label' }, t('tips.pitch')),
                            h('div', { className: 'sw-tips-pitch-text' }, tips.pitch),
                          )
                        : null,
                      stats && stats.evaluated > 0
                        ? h(
                            'div',
                            { className: 'sw-tips-stats', key: 'stats' },
                            `${t('tips.hitRate')} ${stats.hitRate}%（${stats.evaluated} ${t('tips.records')}，T+1，噪声带 ±0.3%）`,
                          )
                        : null,
                      h(
                        'div',
                        { className: 'sw-tips-sec', key: 'now' },
                        h('span', { className: 'sw-tips-label' }, t('tips.now')),
                        (tips.reasoning || []).length
                          ? h('div', { className: 'sw-tips-chips' }, ...(tips.reasoning || []).map((item, index) => h('span', { className: 'sw-chip', key: index }, item)))
                          : h('div', { className: 'sw-hint' }, '—'),
                      ),
                      h(
                        'div',
                        { className: 'sw-tips-sec', key: 'levels' },
                        h('span', { className: 'sw-tips-label' }, t('tips.levels')),
                        (tips.levels || []).length
                          ? h(
                              'div',
                              { className: 'sw-tips-levels' },
                              ...(tips.levels || []).map((level, index) =>
                                h(
                                  'div',
                                  { className: 'sw-tips-level', key: index },
                                  h('span', { className: 'sw-tips-price' }, `${level.price}`),
                                  h(
                                    'span',
                                    { className: 'sw-tips-level-why' },
                                    h('span', { style: { color: 'var(--dsw-alias-label-primary)' } }, level.label),
                                    ` · ${level.why}`,
                                  ),
                                ),
                              ),
                            )
                          : h('div', { className: 'sw-hint' }, t('tips.noLevels')),
                      ),
                      tips.order
                        ? h(
                            'div',
                            { className: 'sw-tips-sec', key: 'order' },
                            h('span', { className: 'sw-tips-label' }, t('tips.order')),
                            h('div', { className: 'sw-tips-order' }, h('pre', {}, tips.order.text)),
                            h('div', { className: 'sw-hint' }, t('tips.hint')),
                          )
                        : null,
                      tips.invalidation
                        ? h('div', { className: 'sw-tips-inval', key: 'inval' }, `${t('tips.invalidate')}：${tips.invalidation}`)
                        : null,
                    ]
                  : null,
          )

          return h(
            ModalShell,
            { title: `${t('tips.title')} · ${displayName(stock.name) || stock.code}`, onClose: props.onClose },
            body,
            h(
              'div',
              { className: 'sw-modal-foot' },
              tips && tips.order
                ? h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: copyOrder }, copied ? t('tips.copied') : t('tips.copyOrder'))
                : null,
              tips && tips.condition
                ? h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: condBusy, onClick: createCondition }, t('tips.createCondition'))
                : null,
              condMsg ? h('span', { className: 'sw-hint' }, condMsg) : null,
              condError ? h('span', { className: 'sw-error' }, `${t('tips.conditionFailed')}${condError}`) : null,
              h('span', { style: { flex: 1 } }),
              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onClose }, t('hold.cancel')),
            ),
          )
        }

        function HoldingDialog(props) {
          const stock = props.stock
          const holding = stock && stock.holding
          const [qty, setQty] = useState(holding ? String(holding.qty) : '')
          const [cost, setCost] = useState(holding ? String(holding.cost) : '')
          const [note, setNote] = useState(holding ? holding.note || '' : '')
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const save = async () => {
            if (busy) return
            setBusy(true)
            setError('')
            try {
              const next = await api('/portfolio/position', { code: stock.code, qty: Number(qty), cost: Number(cost), note })
              if (props.onChanged) props.onChanged(next)
              props.onClose()
            } catch (err) {
              setError(err?.message || String(err))
            } finally {
              setBusy(false)
            }
          }
          const remove = async () => {
            if (busy || !holding) return
            setBusy(true)
            try {
              const next = await api('/portfolio/position/remove', { code: stock.code })
              if (props.onChanged) props.onChanged(next)
              props.onClose()
            } catch (err) {
              setError(err?.message || String(err))
            } finally {
              setBusy(false)
            }
          }
          return h(
            ModalShell,
            { title: `${t('hold.title')} · ${displayName(stock.name) || stock.code}`, onClose: props.onClose },
            h(
              'div',
              { className: 'sw-modal-body' },
              h('label', { className: 'sw-field' }, h('span', {}, t('hold.qty')), h('input', { className: 'sw-input', type: 'number', min: 0, step: 100, value: qty, onInput: (event) => setQty(event.target.value) })),
              h('label', { className: 'sw-field' }, h('span', {}, t('hold.cost')), h('input', { className: 'sw-input', type: 'number', min: 0, step: 0.01, value: cost, onInput: (event) => setCost(event.target.value) })),
              h('label', { className: 'sw-field' }, h('span', {}, t('hold.note')), h('input', { className: 'sw-input', type: 'text', value: note, onInput: (event) => setNote(event.target.value) })),
              error ? h('div', { className: 'sw-error' }, error) : null,
            ),
            h(
              'div',
              { className: 'sw-modal-foot' },
              holding ? h('button', { className: 'sw-btn sw-btn-sm sw-btn-danger', type: 'button', disabled: busy, onClick: remove }, t('hold.remove')) : null,
              h('span', { style: { flex: 1 } }),
              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onClose }, t('hold.cancel')),
              h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy, onClick: save }, t('hold.save')),
            ),
          )
        }

        function UpgradeDialog(props) {
          const stock = props.stock || {}
          const quote = stock.quote || {}
          const [qty, setQty] = useState('100')
          const [cost, setCost] = useState(quote.price ? String(quote.price) : '')
          const [note, setNote] = useState('')
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')

          const save = async () => {
            if (busy) return
            const amount = Math.round(Number(qty))
            const price = Number(cost)
            if (!Number.isFinite(amount) || amount <= 0) return setError(t('hold.qty') + ' ' + t('app.invalid'))
            if (!Number.isFinite(price) || price <= 0) return setError(t('hold.cost') + ' ' + t('app.invalid'))
            setBusy(true)
            setError('')
            try {
              const next = await api('/portfolio/position', { code: stock.code, qty: amount, cost: price, note })
              if (props.onChanged) props.onChanged(next)
              if (props.onDone) props.onDone(t('hold.upgraded'))
              props.onClose()
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          return h(
            ModalShell,
            { title: t('hold.upgradeTitle'), subtitle: (displayName(stock.name) || stock.code) + ' · ' + stock.code, onClose: props.onClose },
            h(
              'div',
              { className: 'sw-modal-body' },
              h(
                'div',
                { className: 'sw-modal-summary' },
                h('span', { className: 'sw-modal-summary-price' }, fmt(quote.price)),
                h('span', { className: 'sw-modal-summary-pct ' + toneOf(quote.changePct) }, pct(quote.changePct)),
                h('span', { className: 'sw-modal-summary-hint' }, t('hold.upgradeHint')),
              ),
              h(
                'div',
                { className: 'sw-modal-grid' },
                h('label', { className: 'sw-field' }, h('span', {}, t('hold.qty')), h('input', { className: 'sw-input', type: 'number', min: 1, step: 100, value: qty, onInput: (event) => setQty(event.target.value) })),
                h('label', { className: 'sw-field' }, h('span', {}, t('hold.cost')), h('input', { className: 'sw-input', type: 'number', step: '0.001', value: cost, onInput: (event) => setCost(event.target.value) })),
              ),
              h('label', { className: 'sw-field' }, h('span', {}, t('hold.note')), h('input', { className: 'sw-input', value: note, placeholder: t('hold.noteHint'), onInput: (event) => setNote(event.target.value) })),
              error ? h('div', { className: 'sw-error' }, error) : null,
            ),
            h(
              'div',
              { className: 'sw-modal-foot' },
              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onClose }, t('hold.cancel')),
              h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy, onClick: save }, busy ? t('app.saving') : t('hold.upgrade')),
            ),
          )
        }

        function TradeDialog(props) {
          const stock = props.stock
          const plan = stock && stock.plan
          const quote = (stock && stock.quote) || {}
          const [side, setSide] = useState('buy')
          const [price, setPrice] = useState(Number.isFinite(Number(quote.price)) ? String(quote.price) : '')
          const [qty, setQty] = useState(plan && plan.shares ? String(plan.shares) : '100')
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const submit = async () => {
            if (busy) return
            setBusy(true)
            setError('')
            try {
              const next = await api('/portfolio/trade', { code: stock.code, side, price: Number(price), qty: Number(qty) })
              if (props.onChanged) props.onChanged(next)
              props.onClose()
            } catch (err) {
              setError(err?.message || String(err))
            } finally {
              setBusy(false)
            }
          }
          return h(
            ModalShell,
            { title: `${t('hold.trade')} · ${displayName(stock.name) || stock.code}`, onClose: props.onClose },
            h(
              'div',
              { className: 'sw-modal-body' },
              h(
                'div',
                { className: 'sw-seg' },
                h('button', { className: `sw-seg-btn`, 'data-active': side === 'buy' ? 'true' : 'false', type: 'button', onClick: () => setSide('buy') }, t('hold.buy')),
                h('button', { className: `sw-seg-btn`, 'data-active': side === 'sell' ? 'true' : 'false', type: 'button', onClick: () => setSide('sell') }, t('hold.sell')),
              ),
              h('label', { className: 'sw-field' }, h('span', {}, t('hold.price')), h('input', { className: 'sw-input', type: 'number', step: 0.001, value: price, onInput: (event) => setPrice(event.target.value) })),
              h('label', { className: 'sw-field' }, h('span', {}, t('hold.amount')), h('input', { className: 'sw-input', type: 'number', min: 1, step: 100, value: qty, onInput: (event) => setQty(event.target.value) })),
              h('div', { className: 'sw-hint' }, t('hold.tradeHint')),
              error ? h('div', { className: 'sw-error' }, error) : null,
            ),
            h(
              'div',
              { className: 'sw-modal-foot' },
              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onClose }, t('hold.cancel')),
              h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy, onClick: submit }, t('hold.saveTrade')),
            ),
          )
        }

        function RiskDialog(props) {
          const [risk, setRisk] = useState(null)
          const [trades, setTrades] = useState([])
          const [error, setError] = useState('')
          useEffect(() => {
            let alive = true
            Promise.all([api('/portfolio/risk'), api('/portfolio/trades?limit=8')])
              .then(([riskData, tradeData]) => {
                if (!alive) return
                setRisk(riskData)
                setTrades((tradeData && tradeData.trades) || [])
              })
              .catch((err) => {
                if (alive) setError(err?.message || String(err))
              })
            return () => {
              alive = false
            }
          }, [])

          useEffect(() => {
            const onKey = (event) => {
              if (event.key === 'Escape') props.onClose()
            }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])
          const cell = (label, value, detail) =>
            h('div', { className: 'sw-risk-card' }, h('span', { className: 'sw-risk-label' }, label), h('strong', {}, value), detail ? h('span', { className: 'sw-risk-detail' }, detail) : null)
          // 协议字段缺一块也不允许把整个弹窗打崩：一律降级成 '—'
          const fmtNum = (value, digits = 2) => (Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : '—')
          const single = (risk && risk.single) || {}
          const industry = (risk && risk.industry) || {}
          const correlation = (risk && risk.correlation) || {}
          const stats = (risk && risk.stats) || {}
          const showRisk = Boolean(risk && !risk.empty)
          return h(
            ModalShell,
            { title: t('hold.riskTitle'), onClose: props.onClose },
            h(
              'div',
              { className: 'sw-modal-body' },
              error ? h('div', { className: 'sw-error' }, error) : null,
              !risk && !error ? h('div', { className: 'sw-hint' }, t('hold.loading')) : null,
              risk && risk.empty ? h('div', { className: 'sw-hold-empty' }, t('hold.emptyRisk')) : null,
              showRisk
                ? h(
                    'div',
                    { className: 'sw-risk-grid' },
                    cell(t('hold.single'), fmtNum(single.hhi, 3), t('hold.effectiveN').replace('{n}', fmtNum(single.effectiveN, 1))),
                    cell(t('hold.industry'), fmtNum(industry.hhi, 3), (Array.isArray(industry.top) ? industry.top : []).slice(0, 3).map((item) => `${item.name || '—'} ${fmtNum(item.weight, 1)}%`).join(' · ')),
                    cell(t('hold.correlation'), fmtNum(correlation.avg, 3), t('hold.maxCorr').replace('{n}', fmtNum(correlation.max, 3))),
                    cell(t('hold.drawdown'), fmtNum(risk.drawdown, 2) === '—' ? '—' : `${fmtNum(risk.drawdown, 2)}%`, ''),
                    cell(t('hold.volatility'), fmtNum(risk.volatility, 2) === '—' ? '—' : `${fmtNum(risk.volatility, 2)}%`, ''),
                    cell(t('hold.tradeStats'), String(stats.count || 0), t('hold.avgDeviation').replace('{n}', fmtNum(stats.avgDeviation, 2))),
                  )
                : null,
              showRisk ? h('div', { className: 'sw-sub-title' }, t('hold.top')) : null,
              showRisk
                ? (Array.isArray(single.top) ? single.top : []).map((item) =>
                    h('div', { className: 'sw-trade-row', key: item.code }, h('span', {}, item.name || item.code), h('span', { className: 'sw-risk-weight' }, `${fmtNum(item.weight, 1)}%`)),
                  )
                : null,
              trades.length ? h('div', { className: 'sw-sub-title' }, t('hold.trades')) : null,
              trades.map((trade) =>
                h(
                  'div',
                  { className: 'sw-trade-row', key: trade.id },
                  h('span', { className: trade.side === 'buy' ? 'sw-up' : 'sw-down' }, t(trade.side === 'buy' ? 'hold.buy' : 'hold.sell')),
                  h('span', {}, `${trade.name || trade.code} ${fmt(trade.price, 3)} × ${trade.qty}`),
                  h(
                    'span',
                    { className: 'sw-trade-dev', title: trade.adviceAction ? `${t('hold.advice')} ${t(`action.${trade.adviceAction}`)} @ ${fmt(trade.advicePrice, 3)}` : undefined },
                    trade.deviationPct === null ? '—' : `${trade.deviationPct > 0 ? '+' : ''}${trade.deviationPct}%`,
                  ),
                  h('button', {
                    className: 'sw-trade-del',
                    type: 'button',
                    title: t('hold.removeTrade'),
                    onClick: async () => {
                      try {
                        await api('/portfolio/trade/remove', { id: trade.id })
                        setTrades((list) => list.filter((item) => item.id !== trade.id))
                        setRisk(await api('/portfolio/risk'))
                      } catch (err) {
                        setError(err?.message || String(err))
                      }
                    },
                  }, '✕'),
                ),
              ),
            ),
          )
        }

        function AddBox(props) {
          const [query, setQuery] = useState('')
          const [items, setItems] = useState([])
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)
          const timer = useRef(null)
          const inputRef = useRef(null)

          useEffect(() => {
            if (inputRef.current) inputRef.current.focus()
          }, [])

          useEffect(
            () => () => {
              if (timer.current) clearTimeout(timer.current)
            },
            [],
          )

          const search = useCallback((text) => {
            if (timer.current) clearTimeout(timer.current)
            if (!text || text.trim().length === 0) {
              setItems([])
              return
            }
            timer.current = setTimeout(async () => {
              try {
                const results = await api(`/search?q=${encodeURIComponent(text.trim())}`)
                setItems(Array.isArray(results) ? results.slice(0, 6) : [])
              } catch {
                setItems([])
              }
            }, 280)
          }, [])

          const submit = useCallback(
            async (value) => {
              const text = String(value || query || '').trim()
              if (!text || busy) return
              setBusy(true)
              setError('')
              try {
                await props.onAdd(text)
                setQuery('')
                setItems([])
                props.onClose()
              } catch (err) {
                setError(err && err.message ? err.message : String(err))
              } finally {
                setBusy(false)
              }
            },
            [query, busy, props],
          )

          return h(
            'div',
            { className: 'sw-addbox' },
            h(
              'div',
              { className: 'sw-field' },
              h('input', {
                ref: inputRef,
                className: 'sw-input',
                value: query,
                placeholder: t('add.placeholder'),
                'aria-label': t('add.placeholder'),
                disabled: busy,
                onChange: (event) => {
                  const text = event.target.value
                  setQuery(text)
                  setError('')
                  search(text)
                },
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    if (items.length === 1) submit(items[0].code)
                    else submit(query)
                  } else if (event.key === 'Escape') {
                    props.onClose()
                  }
                },
              }),
              h(
                'button',
                { className: 'sw-btn sw-btn-primary', type: 'button', disabled: busy, onClick: () => submit(query) },
                busy ? t('add.adding') : t('add.submit'),
              ),
            ),
            items.length
              ? h(
                  'div',
                  { className: 'sw-suggest', role: 'listbox' },
                  ...items.map((item) =>
                    h(
                      'div',
                      {
                        className: 'sw-suggest-item',
                        key: item.code,
                        role: 'option',
                        onMouseDown: (event) => {
                          event.preventDefault()
                          submit(item.code)
                        },
                      },
                      h('span', {}, displayName(item.name)),
                      item.kind && item.kind !== 'astock' ? h('span', { className: 'sw-chip-tag' }, kindLabel(item.kind, t)) : null,
                      h('span', { className: 'sw-suggest-code' }, item.code),
                    ),
                  ),
                )
              : null,
            error ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)', marginTop: 6 } }, error) : null,
          )
        }

        function SourcesPanel(props) {
          const sources = props.sources || {}
          const enabled = sources.enabled || {}
          const health = sources.health || {}
          const labels = sources.labels || {}
          const [busyId, setBusyId] = useState(null)
          const [results, setResults] = useState({})

          const toggle = async (id, value) => {
            try {
              await props.onSave({ enabled: { [id]: value } })
            } catch (error) {
              setResults((current) => ({ ...current, [id]: { ok: false, error: error.message } }))
            }
          }

          const makePrimary = async (id) => {
            try {
              await props.onSave({ primary: id })
            } catch (error) {
              setResults((current) => ({ ...current, [id]: { ok: false, error: error.message } }))
            }
          }

          const test = async (id) => {
            setBusyId(id)
            try {
              const result = await props.onTest(id)
              setResults((current) => ({ ...current, [id]: result }))
            } catch (error) {
              setResults((current) => ({ ...current, [id]: { ok: false, error: error.message } }))
            } finally {
              setBusyId(null)
            }
          }

          const latencyLabel = (value) => {
            const ms = Number(value)
            return Number.isFinite(ms) && ms > 0 ? `${Math.round(ms)}ms` : '—'
          }

          const statusOf = (id) => {
            const tested = results[id]
            if (tested) {
              return {
                tone: tested.ok ? 'ok' : 'fail',
                text: tested.ok
                  ? `${t('sources.ok')} · ${latencyLabel(tested.latencyMs)}`
                  : `${t('sources.fail')}：${tested.error || ''}`,
              }
            }
            const entry = health[id]
            if (entry && entry.lastOkAt) {
              return {
                tone: Number(entry.consecutiveFailures) > 0 ? 'warn' : 'ok',
                text: `${t('sources.ok')} · ${latencyLabel(entry.lastLatencyMs ?? entry.avgLatencyMs)}`,
              }
            }
            if (entry && entry.lastFailAt) {
              return { tone: 'fail', text: `${t('sources.fail')}：${entry.lastError || ''}` }
            }
            return { tone: 'idle', text: t('sources.never') }
          }

          const rateOf = (id) => {
            const entry = health[id]
            const rate = Number(entry && entry.successRate)
            if (!Number.isFinite(rate) || rate < 0) return null
            return { value: rate, tone: rate >= 0.95 ? 'ok' : rate >= 0.8 ? 'warn' : 'fail' }
          }

          return h(
            'div',
            { className: 'sw-settings-row' },
            ...['eastmoney', 'tencent'].map((id) => {
              const status = statusOf(id)
              const rate = rateOf(id)
              return h(
                'div',
                { className: 'sw-source-row', key: id },
                h(
                  'label',
                  { className: 'sw-check' },
                  h('input', {
                    type: 'checkbox',
                    checked: enabled[id] !== false,
                    onChange: (event) => toggle(id, event.target.checked),
                  }),
                  h('span', {}, `${labels[id] || id}${sources.primary === id ? ` · ${t('sources.primary')}` : ''}`),
                ),
                h(
                  'span',
                  { className: 'sw-health', 'data-tone': status.tone, title: status.text, 'aria-label': status.text },
                  h('span', { className: 'sw-health-dot' }),
                  h('span', { className: 'sw-health-text' }, status.text),
                  rate
                    ? h(
                        'span',
                        { className: 'sw-health-rate', 'data-tone': rate.tone },
                        `${Math.round(rate.value * 100)}%`,
                      )
                    : null,
                ),
                sources.primary !== id && enabled[id] !== false
                  ? h(
                      'button',
                      { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: () => makePrimary(id) },
                      t('sources.setPrimary'),
                    )
                  : null,
                h(
                  'button',
                  { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busyId === id, onClick: () => test(id) },
                  busyId === id ? t('sources.testing') : t('sources.test'),
                ),
              )
            }),
          )
        }

        function hintDot(text) {
          return h('span', { className: 'sw-title-info', title: text, 'aria-label': text, tabIndex: 0 }, '!')
        }

        const SCORING_FLOW = [
          'gate',
          'percentile',
          'industry',
          'weight',
          'bonus',
          'rank',
          'enrich',
          'review',
        ]

        function scoringShare(value) {
          return `${Math.round((Number(value) || 0) * 100)}%`
        }

        function scoringFormula(value) {
          const number = Number(value)
          if (!Number.isFinite(number)) return '--'
          return number.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
        }

        // 评分标准的两种讲法。文案里的数字由 ctx 注入，保持与后端常量同源。
        const SCORING_COPY = {
          zh: {
            flow: {
              stock: ['硬门槛过滤', '行业内分位化', '四因子加权', '题材加成', '排序与精筛', '模型复核'],
              batch: ['建仓当日记录', '每交易日收盘追加', '算超额与命中', '四因子合成', '分数分档'],
              regime: ['取主要指数当日涨跌', 'MA20 与 5 日修正', '截断到 ±100', '映射行情档位', '影响降级与冲突'],
            },
            stock: {
              pro: [
                (c) => `候选先过规则里的硬门槛（涨幅、换手、量比、成交额、概念归属等），不过的直接淘汰；门槛只做筛选，不产生分数。`,
                (c) => `通过门槛的候选按行业分组做截面分位：同行业 ≥3 只时用行业池，否则退回当批全池。趋势 = ${c.trendA} × 20 日涨幅分位 + ${c.trendB} × MA20 偏离分位；量价 = ${c.volumeA} × 量比分位 + ${c.volumeB} × 换手分位；资金 = ${c.capitalA} × 主力净占比分位 + ${c.capitalB} × 3 日主力净额/流通市值分位；振幅 = 1 − 20 日振幅分位。`,
                (c) => `四个因子按规则权重加权：base = ${c.base} × Σ(w × f) / Σ(w)。某只票缺字段时，该因子按中性 0.5 计入并保留权重，保证同批内可比；缺 2 个及以上不入选，候选不足时下游会回退保留。`,
                (c) => `题材：热度 = ${c.hotChange} × 板块涨幅分位 + ${c.hotBreadth} × 上涨家数占比，热度 ≥ ${c.hotLine} 视为热门；题材分 = min(1, 最高热度 × ${c.hotPrimary} + 次高 × ${c.hotSecondary})。最终 score = base + ${c.bonus} × 题材分。`,
                (c) => `按 score 降序取「数量 × 4」进入精筛（至少 60 只），补查资金、概念、新闻后交大模型复核。模型只做减法（剔除追高、封板、异动等），不会提分或换人。`,
              ],
              plain: [
                (c) => `先按规则设的硬性条件把不合格的票筛掉——涨太多、换手太低、成交太小的都不进候选。这一步只做淘汰，不打分。`,
                (c) => `剩下的票会被拿去和「同类票」比。比四件事：最近涨得好不好、量能活不活跃、资金愿不愿意买、波动大不大（越小越好）。每件事都换算成 0~100 的分位，再按规则配的比例加权。`,
                (c) => `四项加权后会得到一个基础分（满分 ${c.base}）。如果某只票缺了某项数据，就当它这项「中等」来算，不会因为缺数据被埋没；但缺两项以上的不入选，宁可少选也不瞎猜。`,
                (c) => `如果它同时还属于当前的热门板块，会再加一点分（最多 ${c.bonus} 分）。热度不是拍脑袋，是「板块涨得多不多 + 里面有多少只在涨」算出来的。`,
                (c) => `最后按分数从高到低排，取需要数量的 4 倍去看细节，再让大模型过一遍：它能看出「今天已经涨了 42%」「一字板买不进」这种分数看不出的坑，只会往下砍，不会往上提。`,
              ],
            },
            batch: {
              pro: [
                (c) => `建仓当日记第一个点（入场价按 T+1 开盘，取不到时退回收盘），此后每个交易日收盘追加一个点，最多 ${c.track} 个交易日。`,
                (c) => `逐点计算：扣费后收益 = 收盘 / 入场 − 1 − ${c.cost}%（双边成本），超额 = 扣费后收益 − 基准收益（中证 500 为主、国证 2000 为辅）；超额超过噪声带 ${c.noise}pp 记为一次命中。`,
                (c) => `窗口取 T+1/3/5/10/20/30，主窗口默认 T+5，另给一个「当前」窗口（建仓至今）。超额分 = clamp01((超额 pp + ${c.excessScale}) / 6)，回撤分 = 1 − min(1, |最大回撤| / ${c.drawNorm})。`,
                (c) => `score = 100 × (${c.wExcess} × 超额分 + ${c.wHit} × 命中率 + ${c.wDraw} × 回撤分)；多窗口一致性当前权重 ${c.wConsist}，只展示不计分。口径版本 v${c.version}。`,
                (c) => `分档：A ≥ ${c.cutA}、B ≥ ${c.cutB}、C ≥ ${c.cutC}、其余 D。样本少于 8 只或基准缺失时只提示、不评级。`,
              ],
              plain: [
                (c) => `一批票选出来之后的第二天开始算成绩：买进去，然后每天收盘记一次账，最多记 ${c.track} 个交易日。`,
                (c) => `每天算两件事：一是赚了还是亏了（扣掉 ${c.cost}% 的买卖成本），二是比大盘多赚还是少赚。比大盘多赚超过 ${c.noise} 个百分点，才算「赢了一次」。`,
                (c) => `同时会看最惨的时候回撤了多少——赚得多但中途腰斩的，分数会被扣。`,
                (c) => `三样合成百分制：超额占 ${c.wExcess}、赢的次数占 ${c.wHit}、回撤控制占 ${c.wDraw}。${c.cutA} 分以上 A，${c.cutB} 分以上 B，${c.cutC} 分以上 C，再低是 D。`,
                (c) => `如果一批里只有三五只，样本太小，系统只给数字不下结论——这是故意的，避免拿运气当能力。`,
              ],
            },
            regime: {
              pro: [
                (c) => `取主要指数当日平均涨跌 × ${c.rScale}（截断 ±${c.rCap}），加上站上 MA20 的 ±${c.rMa}，再加 clamp(5 日涨幅 × ${c.rFive}, ±${c.rFiveCap})，得到 −100 ~ +100 的市场分。`,
                (c) => `按分档判定：强 ≥ ${c.bandStrong}、偏多 ≥ ${c.bandUp}、平盘 ≥ ${c.bandFlat}、偏空 ≥ ${c.bandDown}、其余为弱。`,
                (c) => `它不参与个股排序，只影响两件事：弱势行情下的降级规则（只留抗跌、资金净流入的标的），以及筛选前的规则冲突检测。`,
              ],
              plain: [
                (c) => `用一个「市场温度」概括今天大盘：几个主要指数平均涨了多少、有没有站上 20 日均线、这五天累计怎么样，三样加起来。`,
                (c) => `温度 ≥ ${c.bandStrong} 是很强，≥ ${c.bandUp} 偏多，${c.bandFlat} 到 ${c.bandUp} 之间算平盘，≤ ${c.bandDown} 是弱市。`,
                (c) => `它不给个股打分，但弱市时会提醒你「现在只留抗跌的」，也会在开跑前检查规则有没有互相打架。`,
              ],
            },
          },
          en: {
            flow: {
              stock: ['Hard gates', 'Industry percentiles', 'Weighted factors', 'Theme bonus', 'Rank & shortlist', 'Model review'],
              batch: ['Entry snapshot', 'Daily close points', 'Excess & hit rate', 'Score blend', 'Grade A–D'],
              regime: ['Index moves', 'MA20 & 5-day', 'Clamp to ±100', 'Regime band', 'Downgrade & conflict checks'],
            },
            stock: {
              pro: [
                (c) => `Candidates must pass the rule's hard gates (change, turnover, volume ratio, amount, theme membership). Gates filter only; they add no score.`,
                (c) => `Survivors are percentiled inside their industry (industry pool when ≥3 peers, otherwise the batch pool). Trend = ${c.trendA} × 20-day change percentile + ${c.trendB} × MA20 deviation percentile; volume = ${c.volumeA} × volume-ratio + ${c.volumeB} × turnover; capital = ${c.capitalA} × main net ratio + ${c.capitalB} × 3-day net / float cap; amplitude = 1 − 20-day amplitude percentile.`,
                (c) => `Factors are weighted by the rule: base = ${c.base} × Σ(w × f) / Σ(w). A missing factor enters at a neutral 0.5 with its weight kept, so scores stay comparable; two or more missing drops the stock, with a downstream fallback when candidates are scarce.`,
                (c) => `Theme: heat = ${c.hotChange} × sector change percentile + ${c.hotBreadth} × breadth, hot when heat ≥ ${c.hotLine}; theme score = min(1, best × ${c.hotPrimary} + second × ${c.hotSecondary}). Final score = base + ${c.bonus} × theme.`,
                (c) => `Top N × 4 (at least 60) go to enrichment (capital, concepts, news) and the model review, which only removes names (chasing, limit-up, abnormal moves) and never adds or reorders.`,
              ],
              plain: [
                (c) => `First the hard rule conditions knock out names that obviously do not fit — too much of a move, too little turnover, too thin a market. This step only eliminates.`,
                (c) => `The rest are compared with similar stocks on four things: recent strength, trading activity, whether money is flowing in, and how wild the swings are (calmer is better). Each becomes a 0–100 percentile and gets weighted by the rule.`,
                (c) => `The weighted blend gives a base score out of ${c.base}. If a value is missing it counts as "average" instead of being guessed; two or more missing and the stock is dropped — better to pick fewer than to invent data.`,
                (c) => `Belonging to a hot sector adds up to ${c.bonus} points. Heat is measured, not guessed: how much the sector rose plus how many of its names are up.`,
                (c) => `Finally names are ranked, the top 4× count is inspected in detail, and the model takes one last pass — it can spot "already up 42%" or "sealed limit-up" that a score cannot, and only cuts.`,
              ],
            },
            batch: {
              pro: [
                (c) => `The entry point is recorded on day 0 (T+1 open, falling back to close), then one point per trading-day close for up to ${c.track} days.`,
                (c) => `Each point: net return = close / entry − 1 − ${c.cost}% (round-trip cost); excess = net return − benchmark (CSI 500 primary, CNI 2000 secondary). Excess above the ${c.noise}pp noise band counts as a hit.`,
                (c) => `Windows are T+1/3/5/10/20/30 (default T+5) plus a rolling "current" window. Excess score = clamp01((excess pp + ${c.excessScale}) / 6); drawdown score = 1 − min(1, |max drawdown| / ${c.drawNorm}).`,
                (c) => `score = 100 × (${c.wExcess} × excess + ${c.wHit} × hit rate + ${c.wDraw} × drawdown). Multi-window consistency currently weighs ${c.wConsist} and is display-only. Scorecard version v${c.version}.`,
                (c) => `Grades: A ≥ ${c.cutA}, B ≥ ${c.cutB}, C ≥ ${c.cutC}, else D. Fewer than 8 names or a missing benchmark gives numbers but no grade.`,
              ],
              plain: [
                (c) => `Starting the day after a batch is picked, the system books a result every trading-day close for up to ${c.track} days.`,
                (c) => `Two things are tracked daily: did it make money after ${c.cost}% round-trip cost, and did it beat the market? Beating it by more than ${c.noise} percentage points counts as a win.`,
                (c) => `The worst drawdown along the way also counts — big gains with a violent dip get marked down.`,
                (c) => `The three combine into a 0–100 grade: excess ${c.wExcess}, win rate ${c.wHit}, drawdown control ${c.wDraw}. Above ${c.cutA} is A, ${c.cutB} B, ${c.cutC} C, otherwise D.`,
                (c) => `With only a handful of names the numbers are shown but no verdict is given — small samples mostly measure luck.`,
              ],
            },
            regime: {
              pro: [
                (c) => `Average index change × ${c.rScale} (capped ±${c.rCap}), plus ±${c.rMa} for trading above MA20, plus clamp(5-day change × ${c.rFive}, ±${c.rFiveCap}) gives a −100…+100 market score.`,
                (c) => `Bands: strong ≥ ${c.bandStrong}, up ≥ ${c.bandUp}, flat ≥ ${c.bandFlat}, down ≥ ${c.bandDown}, otherwise weak.`,
                (c) => `It never ranks stocks. It only drives the weak-market downgrade (keep resilient names with inflows) and the pre-run conflict check.`,
              ],
              plain: [
                (c) => `A single "market temperature" for today: how much the main indices moved on average, whether they are above the 20-day line, and how the last five days went.`,
                (c) => `${c.bandStrong}+ is very strong, ${c.bandUp}+ bullish, between ${c.bandFlat} and ${c.bandUp} flat, at or below ${c.bandDown} weak.`,
                (c) => `It does not score stocks, but in a weak tape it reminds you to keep only resilient names, and it checks whether your rules contradict each other before a run.`,
              ],
            },
          },
        }

        function ScoringDialog({ onClose, settings }) {
          const [spec, setSpec] = useState(null)
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(true)
          const [tab, setTab] = useState('stock')
          const [mode, setMode] = useState('pro')

          useEffect(() => {
            let alive = true
            api('/scoring')
              .then((value) => {
                if (alive) setSpec(value)
              })
              .catch((err) => {
                if (alive) setError(err && err.message ? err.message : String(err))
              })
              .finally(() => {
                if (alive) setBusy(false)
              })
            return () => {
              alive = false
            }
          }, [])

          const share = (value) => `${Math.round((Number(value) || 0) * 100)}%`
          const num = (value, fallback = '--') => {
            const number = Number(value)
            if (!Number.isFinite(number)) return fallback
            return String(number).replace(/\.00$/, '')
          }

          const weights = (spec && spec.scorecardWeights) || {}
          const card = (spec && spec.scorecard) || {}
          const blend = (spec && spec.factorBlend) || {}
          const heat = (spec && spec.conceptHeat) || {}
          const regime = (spec && spec.regime) || {}
          const cuts = card.gradeCuts || {}
          const bands = regime.bands || []
          const presets = ((spec && spec.presets) || []).slice()
          const costPct = spec ? spec.costPct : null
          const noiseBand = spec ? spec.noiseBand : null
          const trackDays = spec ? spec.trackDays : null
          const isEn = t('scoring.title') !== '评分标准'
          const copy = (isEn ? SCORING_COPY.en : SCORING_COPY.zh)

          const ctx = {
            base: num(spec && spec.baseScore),
            bonus: num(spec && spec.conceptBonusMax),
            trendA: share(blend.trendChg20),
            trendB: share(blend.trendMa20),
            volumeA: share(blend.volumeRatio),
            volumeB: share(blend.turnover),
            capitalA: share(blend.mainPct),
            capitalB: share(blend.net3),
            hotChange: share(heat.changeWeight),
            hotBreadth: share(heat.breadthWeight),
            hotLine: num(heat.hotThreshold),
            hotPrimary: share(heat.primary),
            hotSecondary: share(heat.secondary),
            wExcess: share(weights.excess),
            wHit: share(weights.hitRate),
            wDraw: share(weights.drawdown),
            wConsist: share(weights.consistency),
            cutA: num(cuts.A),
            cutB: num(cuts.B),
            cutC: num(cuts.C),
            excessScale: num(card.excessScale),
            drawNorm: num(card.drawdownNorm),
            version: num(card.version),
            cost: costPct == null ? '--' : String(Math.round(Number(costPct) * 100) / 100),
            noise: noiseBand == null ? '--' : String(noiseBand),
            track: num(trackDays),
            rScale: num(regime.changeScale),
            rCap: num(regime.changeCap),
            rMa: num(regime.ma20Bonus),
            rFive: num(regime.fiveDayScale),
            rFiveCap: num(regime.fiveDayCap),
            bandStrong: num((bands.find((b) => b.regime === 'strong') || {}).min),
            bandUp: num((bands.find((b) => b.regime === 'up') || {}).min),
            bandFlat: num((bands.find((b) => b.regime === 'flat') || {}).min),
            bandDown: num((bands.find((b) => b.regime === 'down') || {}).min),
          }

          const dataRows = () => {
            const cfg = settings || {}
            const anomaly = cfg.anomaly || {}
            const push = cfg.push || {}
            return [
              {
                label: t('scoring.data.quotes'),
                value: cfg.autoQuotes
                  ? `${t('scoring.data.every')} ${num(cfg.autoQuoteMin)} ${t('scoring.data.minutes')}`
                  : t('scoring.data.off'),
              },
              {
                label: t('scoring.data.anomaly'),
                value: `${num(anomaly.intervalSec)}s · ${t('scoring.data.jump')} ≥ ${num(anomaly.jumpPct)}% · ${t('scoring.data.volumeRatio')} ≥ ${num(anomaly.volumeRatio)} · ${t('scoring.data.cooldown')} ${num(anomaly.cooldownMin)} ${t('scoring.data.minutes')}`,
              },
              {
                label: t('scoring.data.news'),
                value:
                  (cfg.news || {}).onSchedule !== false
                    ? t('settings.newsScheduleHint')
                    : t('scoring.data.off'),
              },
              { label: t('scoring.data.batch'), value: t('scoring.data.batchValue') },
              {
                label: t('scoring.data.push'),
                value: push.enabled
                  ? `${t('scoring.data.dailyMax')} ${num(push.maxPerDay)} ${t('scoring.data.items')}`
                  : t('scoring.data.off'),
              },
            ]
          }

          // 每个评分体系一个页签：左边固定是这套算法的流程图，右边是同一件事的两种讲法。
          // 文案里所有数字都来自 /scoring，改常量不会让说明滞后。
          const tabs = [
            {
              id: 'stock',
              label: t('scoring.tab.stock'),
              steps: copy.flow.stock,
              pro: copy.stock.pro,
              plain: copy.stock.plain,
            },
            {
              id: 'batch',
              label: t('scoring.tab.batch'),
              steps: copy.flow.batch,
              pro: copy.batch.pro,
              plain: copy.batch.plain,
            },
            {
              id: 'regime',
              label: t('scoring.tab.regime'),
              steps: copy.flow.regime,
              pro: copy.regime.pro,
              plain: copy.regime.plain,
            },
            { id: 'rules', label: t('scoring.tab.rules') },
          ]

          const active = tabs.find((item) => item.id === tab) || tabs[0]
          const paragraphs = active.id === 'rules' ? [] : (mode === 'plain' ? active.plain : active.pro)

          const flow = (steps) =>
            h(
              'div',
              { className: 'sw-flow' },
              ...steps.flatMap((step, index) => [
                h(
                  'div',
                  { className: 'sw-flow-step', key: `s${index}` },
                  h('span', { className: 'sw-flow-idx' }, String(index + 1)),
                  h('span', { className: 'sw-flow-text' }, step),
                ),
                index === steps.length - 1
                  ? null
                  : h('div', { className: 'sw-flow-arrow', key: `a${index}` }, '↓'),
              ]),
            )

          const rulesPanel = () =>
            h(
              'div',
              { className: 'sw-scoring-stack' },
              h(
                'section',
                { className: 'sw-scoring-sec' },
                h(
                  'header',
                  null,
                  h('h4', null, t('scoring.rulesTitle')),
                  h('span', { className: 'sw-hint' }, t('scoring.rulesHint')),
                ),
                h(
                  'table',
                  { className: 'sw-scoring-table' },
                  h(
                    'thead',
                    null,
                    h(
                      'tr',
                      null,
                      h('th', null, t('scoring.colName')),
                      h('th', null, t('scoring.colWeight')),
                      h('th', null, t('scoring.colHold')),
                    ),
                  ),
                  h(
                    'tbody',
                    null,
                    presets.map((preset) =>
                      h(
                        'tr',
                        { key: preset.id, style: preset.enabled ? undefined : { opacity: 0.55 } },
                        h('td', { title: (preset.conditions || []).join(' · ') }, preset.name),
                        h(
                          'td',
                          null,
                          [
                            share((preset.weight || {}).trend),
                            share((preset.weight || {}).volume),
                            share((preset.weight || {}).capital),
                            share((preset.weight || {}).amp),
                          ].join(' / '),
                        ),
                        h('td', null, `${(preset.holdDays || [])[0] ?? '--'}~${(preset.holdDays || [])[1] ?? '--'} 日`),
                      ),
                    ),
                  ),
                ),
              ),
              h(
                'section',
                { className: 'sw-scoring-sec' },
                h(
                  'header',
                  null,
                  h('h4', null, t('scoring.dataTitle')),
                  h('span', { className: 'sw-hint' }, t('scoring.dataHint')),
                ),
                h(
                  'table',
                  { className: 'sw-scoring-table' },
                  h(
                    'tbody',
                    null,
                    ...dataRows().map((row) =>
                      h('tr', { key: row.label }, h('td', null, row.label), h('td', null, row.value)),
                    ),
                  ),
                ),
              ),
            )

          return h(
            'div',
            { className: 'sw-modal', role: 'dialog', 'aria-modal': 'true', onClick: onClose },
            h(
              'div',
              {
                className: 'sw-scoring-card sw-modal-card',
                onClick: (event) => event.stopPropagation(),
              },
              h(
                'div',
                { className: 'sw-modal-head' },
                h(
                  'div',
                  { className: 'sw-modal-titles' },
                  h('b', { className: 'sw-modal-title' }, t('scoring.title')),
                  h('span', { className: 'sw-modal-sub' }, t('scoring.lead')),
                ),
                h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: onClose }, '✕'),
              ),
            h(
              'div',
              { className: 'sw-scoring-body' },
              h(
              'div',
              { className: 'sw-scoring-tabs', role: 'tablist' },
              ...tabs.map((item) =>
                h(
                  'button',
                  {
                    key: item.id,
                    type: 'button',
                    role: 'tab',
                    className: 'sw-scoring-tab',
                    'data-active': item.id === active.id ? 'true' : 'false',
                    onClick: () => setTab(item.id),
                  },
                  item.label,
                ),
              ),
            ),
            busy
              ? h('div', { className: 'sw-hint', style: { padding: '24px 0' } }, t('scoring.loading'))
              : error
                ? h('div', { className: 'sw-hint sw-error', style: { padding: '24px 0' } }, error)
                : active.id === 'rules'
                  ? rulesPanel()
                  : h(
                      'div',
                      { className: 'sw-scoring-grid' },
                      flow(active.steps),
                      h(
                        'div',
                        { className: 'sw-scoring-text' },
                        h(
                          'div',
                          { className: 'sw-scoring-textbar' },
                          h(
                            'div',
                            { className: 'sw-mode', role: 'group' },
                            h(
                              'button',
                              {
                                type: 'button',
                                'data-active': mode === 'pro' ? 'true' : 'false',
                                onClick: () => setMode('pro'),
                              },
                              t('scoring.mode.pro'),
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                'data-active': mode === 'plain' ? 'true' : 'false',
                                onClick: () => setMode('plain'),
                              },
                              t('scoring.mode.plain'),
                            ),
                          ),
                          h('span', { className: 'sw-hint' }, t('scoring.modeHint')),
                        ),
                        ...paragraphs.map((text, index) => h('p', { key: `p${index}` }, text(ctx))),
                      ),
                    ),
              ),
            ),
          )
        }

        function SettingsPage(props) {
          const settings = props.settings || {}
          const [holdScanEveryMin, setHoldScanEveryMin] = useState(Number(settings.holdScanEveryMin) || 60)
          const [watchScanEveryMin, setWatchScanEveryMin] = useState(Number(settings.watchScanEveryMin) || 240)
          const [autoScan, setAutoScan] = useState(settings.autoScan !== false)
          const [autoQuotes, setAutoQuotes] = useState(settings.autoQuotes !== false)
          const [autoQuoteMin, setAutoQuoteMin] = useState(Number(settings.autoQuoteMin) || 10)
          const [newsOnSchedule, setNewsOnSchedule] = useState((settings.news || {}).onSchedule !== false)
          const [newsScheduleScope, setNewsScheduleScope] = useState((settings.news || {}).scheduleScope || 'all')
          const [newsOnPreMarket, setNewsOnPreMarket] = useState((settings.news || {}).onPreMarket !== false)
          const [newsPreMarketScope, setNewsPreMarketScope] = useState((settings.news || {}).preMarketScope || 'all')
          const [preMarketAt, setPreMarketAt] = useState(settings.preMarketAt || '09:15')
          const [busy, setBusy] = useState(false)
          const [message, setMessage] = useState('')
          const [failed, setFailed] = useState(false)
          const push = settings.push || {}
          const [pushEnabled, setPushEnabled] = useState(push.enabled === true)
          const [pushChannel, setPushChannel] = useState(push.channel || 'dingtalk')
          const [pushBusy, setPushBusy] = useState(false)
          const [pushMessage, setPushMessage] = useState('')
          const [pushOk, setPushOk] = useState(true)
          const [layoutOpen, setLayoutOpen] = useState(false)
          const [scoringOpen, setScoringOpen] = useState(false)
          const [modelProvider, setModelProvider] = useState((settings.model || {}).provider || '')
          const [modelName, setModelName] = useState((settings.model || {}).model || '')
          const [modelList, setModelList] = useState({ providers: [], default: null })
          const [modelError, setModelError] = useState('')
          const [modelBusy, setModelBusy] = useState(false)
          const [modelMsg, setModelMsg] = useState('')
          const [modelFailed, setModelFailed] = useState(false)
          const [mcp, setMcp] = useState(null)
          const [mcpBusy, setMcpBusy] = useState(false)
          const [mcpError, setMcpError] = useState('')

          const loadMcp = async () => {
            setMcpBusy(true)
            setMcpError('')
            try {
              setMcp(await api('/mcp'))
            } catch (error) {
              setMcpError(error && error.message ? error.message : String(error))
            } finally {
              setMcpBusy(false)
            }
          }

          useEffect(() => {
            loadMcp()
          }, [])

          useEffect(() => {
            let alive = true
            api('/llm/models')
              .then((result) => {
                if (!alive) return
                setModelList({
                  providers: Array.isArray(result?.providers) ? result.providers : [],
                  default: result?.default || null,
                })
              })
              .catch((error) => {
                if (alive) setModelError(error && error.message ? error.message : String(error))
              })
            return () => {
              alive = false
            }
          }, [])

          const CHANNEL_FIELDS = {
            dingtalk: [['webhook', 'push.webhook'], ['secret', 'push.secret']],
            wecom: [['webhook', 'push.webhook']],
            feishu: [['webhook', 'push.webhook'], ['secret', 'push.feishuSecret']],
            bark: [['endpoint', 'push.barkEndpoint'], ['key', 'push.barkKey']],
            serverchan: [['key', 'push.serverKey']],
            pushplus: [['token', 'push.pushplusToken']],
            telegram: [['botToken', 'push.botToken'], ['chatId', 'push.chatId']],
            webhook: [['url', 'push.webhook']],
          }
          const CHANNEL_IDS = Object.keys(CHANNEL_FIELDS)
          const buildForm = () => {
            const form = {}
            for (const id of CHANNEL_IDS) {
              form[id] = {}
              for (const field of CHANNEL_FIELDS[id]) {
                form[id][field[0]] = push.channels?.[id]?.[field[0]] || ''
              }
            }
            return form
          }
          const [pushForm, setPushForm] = useState(buildForm)
          const [backups, setBackups] = useState([])
          const [backupBusy, setBackupBusy] = useState(false)
          const [backupMsg, setBackupMsg] = useState('')

          const loadBackups = async () => {
            try {
              const result = await api('/backup/list')
              setBackups(Array.isArray(result.backups) ? result.backups : [])
            } catch (error) {
              setBackupMsg(error && error.message ? error.message : String(error))
            }
          }

          useEffect(() => {
            loadBackups()
          }, [])

          const createBackupNow = async () => {
            setBackupBusy(true)
            setBackupMsg('')
            try {
              await api('/backup/create', {})
              await loadBackups()
              setBackupMsg(t('backup.created'))
            } catch (error) {
              setBackupMsg(error && error.message ? error.message : String(error))
            } finally {
              setBackupBusy(false)
            }
          }

          const restoreFrom = async (name) => {
            const okFirst = window.confirm(t('backup.restoreConfirm1').replace('{name}', name))
            if (!okFirst) return
            const okSecond = window.confirm(t('backup.restoreConfirm2'))
            if (!okSecond) return
            setBackupBusy(true)
            setBackupMsg('')
            try {
              const result = await api('/backup/restore', { name })
              await loadBackups()
              setBackupMsg(t('backup.restored').replace('{stocks}', String(result.stocks)).replace('{tasks}', String(result.tasks)))
              if (props.onRestored) await props.onRestored()
            } catch (error) {
              setBackupMsg(error && error.message ? error.message : String(error))
            } finally {
              setBackupBusy(false)
            }
          }

          useEffect(() => {
            const news = settings.news || {}
            setHoldScanEveryMin(Number(settings.holdScanEveryMin) || 60)
            setWatchScanEveryMin(Number(settings.watchScanEveryMin) || 240)
            setAutoScan(settings.autoScan !== false)
            setAutoQuotes(settings.autoQuotes !== false)
            setAutoQuoteMin(Number(settings.autoQuoteMin) || 10)
            setNewsOnSchedule(news.onSchedule !== false)
            setNewsScheduleScope(news.scheduleScope || 'all')
            setNewsOnPreMarket(news.onPreMarket !== false)
            setNewsPreMarketScope(news.preMarketScope || 'all')
            setPreMarketAt(settings.preMarketAt || '09:15')
          }, [
            settings.holdScanEveryMin,
            settings.watchScanEveryMin,
            settings.autoScan,
            settings.autoQuotes,
            settings.autoQuoteMin,
            settings.news,
            settings.preMarketAt,
          ])

          useEffect(() => {
            setPushEnabled(push.enabled === true)
            setPushChannel(push.channel || 'dingtalk')
            setPushForm(buildForm())
          }, [settings.push])

          const save = async () => {
            setBusy(true)
            setMessage('')
            setFailed(false)
            try {
              await props.onSave({
                holdScanEveryMin,
                watchScanEveryMin,
                autoScan,
                autoQuotes,
                autoQuoteMin,
                news: {
                  onSchedule: newsOnSchedule,
                  scheduleScope: newsScheduleScope,
                  onPreMarket: newsOnPreMarket,
                  preMarketScope: newsPreMarketScope,
                },
                preMarketAt,
              })
              setMessage(t('settings.saved'))
            } catch (error) {
              setFailed(true)
              setMessage(error && error.message ? error.message : String(error))
            } finally {
              setBusy(false)
            }
          }

          const filledChannel = () => {            const filled = {}
            for (const field of CHANNEL_FIELDS[pushChannel]) {
              const value = String(pushForm[pushChannel]?.[field[0]] || '').trim()
              if (value) filled[field[0]] = value
            }
            return filled
          }

          const savePush = async () => {
            setPushBusy(true)
            setPushMessage('')
            try {
              await props.onSavePush({
                enabled: pushEnabled,
                channel: pushChannel,
                channels: { [pushChannel]: filledChannel() },
              })
              setPushOk(true)
              setPushMessage(`${t('settings.saved')} · ${t('push.notTested')}`)
            } catch (error) {
              setPushOk(false)
              setPushMessage(error.message)
            } finally {
              setPushBusy(false)
            }
          }

          const testPush = async () => {
            if (!pushEnabled) {
              setPushOk(false)
              setPushMessage(t('push.needEnable'))
              return
            }
            setPushBusy(true)
            setPushMessage('')
            try {
              await props.onSavePush({
                enabled: true,
                channel: pushChannel,
                channels: { [pushChannel]: filledChannel() },
              })
              const result = await props.onTestPush(pushChannel)
              if (result && result.ok) {
                setPushOk(true)
                setPushMessage(`${t('push.ok')} · ${result.channel} · ${result.ms || 0}ms · ${t('push.verified')}`)
              } else {
                setPushOk(false)
                setPushMessage(`${t('push.fail')}：${result?.error || ''}`)
              }
            } catch (error) {
              setPushOk(false)
              setPushMessage(error.message)
            } finally {
              setPushBusy(false)
            }
          }

          const channelConfigured = (id) => {
            const config = push.channels?.[id] || {}
            const primary = CHANNEL_FIELDS[id][0][0]
            return Boolean(String(config[primary] || '').trim()) || config.has?.[primary] === true
          }

          const channelVerified = (id) => push.channels?.[id]?.verified === true
          const channelStatus = (id) => {
            const config = push.channels?.[id] || {}
            if (config.verified === true) {
              return `${t('push.verified')}${config.testedAt ? ` · ${new Date(config.testedAt).toLocaleString()}` : ''}`
            }
            if (config.testError) return `${t('push.notTested')} · ${config.testError}`
            return channelConfigured(id) ? t('push.notTested') : t('push.notConfigured')
          }
          const channelTarget = (id) => {
            const config = push.channels?.[id] || {}
            const value = config.url || config.webhook || config.endpoint || ''
            if (!value) return ''
            try {
              return new URL(value).host
            } catch {
              return ''
            }
          }
          const verifiedNames = CHANNEL_IDS.filter(channelVerified).map((id) => t(`push.channel.${id}`))
          const savedNames = CHANNEL_IDS.filter(channelConfigured).map((id) => {
            const host = channelTarget(id)
            return `${t(`push.channel.${id}`)}${channelVerified(id) ? ` · ${t('push.verified')}` : ''}${host ? ` · ${host}` : ''}`
          })

          const scopeSeg = (value, disabled, onChange) =>
            h(
              'div',
              { className: 'sw-seg sw-seg-sm sw-scope-seg', 'data-disabled': disabled ? 'true' : 'false' },
              ...[
                ['all', 'settings.newsScope.all'],
                ['hold', 'settings.newsScope.hold'],
                ['watch', 'settings.newsScope.watch'],
              ].map(([id, label]) =>
                h(
                  'button',
                  {
                    key: id,
                    className: 'sw-seg-btn',
                    type: 'button',
                    'data-active': value === id ? 'true' : 'false',
                    disabled,
                    onClick: () => onChange(id),
                  },
                  t(label),
                ),
              ),
            )

          const modelCard = () => {            const providers = modelList.providers || []
            const current = providers.find((item) => item.id === modelProvider)
            const models = current ? current.models || [] : []
            const fallback = modelList.default
            return h(
              'div',
              { className: 'sw-card' },
              h('div', { className: 'sw-card-title' }, t('settings.model'), hintDot(t('settings.modelHint'))),
              h(
                'div',
                { className: 'sw-setting' },
                h(
                  'div',
                  { className: 'sw-setting-head' },
                  h(
                    'div',
                    { className: 'sw-setting-title' },
                    h('div', { className: 'sw-setting-name' }, t('settings.modelProvider')),
                  ),
                  h(
                    'select',
                    {
                      className: 'sw-select',
                      value: modelProvider,
                      onChange: (event) => {
                        const next = event.target.value
                        setModelProvider(next)
                        const hit = providers.find((item) => item.id === next)
                        setModelName(hit && hit.models && hit.models.length ? hit.models[0].id : '')
                      },
                    },
                    h('option', { value: '' }, t('settings.modelFollow')),
                    ...providers.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'sw-setting' },
                h(
                  'div',
                  { className: 'sw-setting-head' },
                  h(
                    'div',
                    { className: 'sw-setting-title' },
                    h('div', { className: 'sw-setting-name' }, t('settings.modelName')),
                  ),
                  h(
                    'select',
                    {
                      className: 'sw-select',
                      value: modelName,
                      disabled: !modelProvider,
                      onChange: (event) => setModelName(event.target.value),
                    },
                    modelName && !models.some((item) => item.id === modelName)
                      ? h('option', { value: modelName }, modelName)
                      : null,
                    ...models.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
                  ),
                ),
              ),
              h(
                'span',
                { className: 'sw-hint' },
                fallback
                  ? `${t('settings.modelDefault')}：${fallback.provider} / ${fallback.model}`
                  : t('settings.modelDefaultNone'),
              ),
              current && current.error
                ? h('span', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, current.error)
                : null,
              h(
                'div',
                { className: 'sw-import-foot' },
                h(
                  'button',
                  {
                    className: 'sw-btn sw-btn-sm',
                    type: 'button',
                    disabled: modelBusy,
                    onClick: async () => {
                      setModelBusy(true)
                      setModelMsg('')
                      setModelFailed(false)
                      try {
                        await props.onSave({ model: { provider: modelProvider, model: modelName } })
                        setModelMsg(t('settings.saved'))
                      } catch (error) {
                        setModelFailed(true)
                        setModelMsg(error && error.message ? error.message : String(error))
                      } finally {
                        setModelBusy(false)
                      }
                    },
                  },
                  modelBusy ? t('app.saving') : t('app.save'),
                ),
                modelFailed
                  ? h('span', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, modelMsg)
                  : modelMsg
                    ? h('span', { className: 'sw-hint' }, modelMsg)
                    : null,
              ),
            )
          }

          return h(
            'div',
            { className: 'sw-import' },
            scoringOpen ? h(ScoringDialog, { onClose: () => setScoringOpen(false), settings }) : null,
            h(
              'div',
              { className: 'sw-import-head' },
              h(
                'span',
                { style: { fontSize: 15, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 } },
                t('settings.title'),
              ),
              h(
                'button',
                {
                  className: 'sw-btn sw-btn-sm',
                  type: 'button',
                  style: { marginLeft: 'auto' },
                  onClick: () => setScoringOpen(true),
                },
                t('settings.scoringOpen'),
              ),
              props.onClose
                  ? h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', style: { marginLeft: 'auto' }, onClick: props.onClose }, '✕')
                  : null,
            ),
            h(
              'div',
              { className: 'sw-settings-flow' },
              h(
                'div',
                { className: 'sw-settings-col' },
                h(
                  'div',
                  { className: 'sw-card sw-card-general' },
                  h('div', { className: 'sw-card-title' }, t('settings.general')),
                  h(
                    'div',
                    { className: 'sw-setting' },
                    h(
                      'div',
                      { className: 'sw-setting-head' },
                      h(
                        'div',
                        { className: 'sw-setting-title' },
                        h('div', { className: 'sw-setting-name' }, t('settings.scanName'), hintDot(t('settings.scanDesc'))),
                      ),
                      h(
                        'label',
                        { className: 'sw-switch' },
                        h('input', {
                          type: 'checkbox',
                          checked: autoScan,
                          onChange: (event) => setAutoScan(event.target.checked),
                        }),
                        h('span', { className: 'sw-switch-track' }, h('span', { className: 'sw-switch-dot' })),
                      ),
                    ),
                    autoScan
                      ? h(
                          'div',
                          { className: 'sw-setting-field' },
                          h('span', { className: 'sw-setting-key' }, t('settings.holdScan'), hintDot(t('settings.scanSplitHint'))),
                          h('input', {
                            className: 'sw-input sw-input-sm',
                            type: 'number',
                            min: 5,
                            max: 240,
                            value: holdScanEveryMin,
                            'aria-label': t('settings.holdScan'),
                            onChange: (event) => setHoldScanEveryMin(Number(event.target.value) || 60),
                          }),
                          h('span', { className: 'sw-hint' }, t('task.minutes')),
                        )
                      : null,
                    autoScan
                      ? h(
                          'div',
                          { className: 'sw-setting-field' },
                          h('span', { className: 'sw-setting-key' }, t('settings.watchScan')),
                          h('input', {
                            className: 'sw-input sw-input-sm',
                            type: 'number',
                            min: 5,
                            max: 480,
                            value: watchScanEveryMin,
                            'aria-label': t('settings.watchScan'),
                            onChange: (event) => setWatchScanEveryMin(Number(event.target.value) || 240),
                          }),
                          h('span', { className: 'sw-hint' }, t('task.minutes')),
                        )
                      : null,
                  ),
                  h(
                    'div',
                    { className: 'sw-setting' },
                    h(
                      'div',
                      { className: 'sw-setting-head' },
                      h(
                        'div',
                        { className: 'sw-setting-title' },
                        h('div', { className: 'sw-setting-name' }, t('settings.quotesName'), hintDot(t('settings.quotesDesc'))),
                      ),
                      h(
                        'label',
                        { className: 'sw-switch' },
                        h('input', {
                          type: 'checkbox',
                          checked: autoQuotes,
                          onChange: (event) => setAutoQuotes(event.target.checked),
                        }),
                        h('span', { className: 'sw-switch-track' }, h('span', { className: 'sw-switch-dot' })),
                      ),
                    ),
                    autoQuotes
                      ? h(
                          'div',
                          { className: 'sw-setting-field' },
                          h('span', { className: 'sw-setting-key' }, t('settings.quotesEvery')),
                          h('input', {
                            className: 'sw-input sw-input-sm',
                            type: 'number',
                            min: 1,
                            max: 120,
                            value: autoQuoteMin,
                            'aria-label': t('settings.quotesEvery'),
                            onChange: (event) => setAutoQuoteMin(Number(event.target.value) || 1),
                          }),
                          h('span', { className: 'sw-hint' }, t('task.minutes')),
                        )
                      : null,
                  ),
                  h(
                    'div',
                    { className: 'sw-setting' },
                    h(
                      'div',
                      { className: 'sw-setting-title' },
                      h('div', { className: 'sw-setting-name' }, t('settings.newsTitle'), hintDot(t('settings.newsDesc')), hintDot(t('settings.newsManualAlways'))),
                    ),
                    h(
                      'div',
                      { className: 'sw-setting-field' },
                      h(
                        'label',
                        { className: 'sw-setting-check' },
                        h('input', {
                          type: 'checkbox',
                          checked: newsOnPreMarket,
                          onChange: (event) => setNewsOnPreMarket(event.target.checked),
                        }),
                        h('span', { className: 'sw-setting-key' }, t('settings.newsOnPreMarket')),
                      ),
                      h('span', { className: 'sw-setting-key' }, t('settings.preMarketAt')),
                      h('input', {
                        className: 'sw-input sw-input-sm',
                        type: 'time',
                        value: preMarketAt,
                        disabled: !newsOnPreMarket,
                        'aria-label': t('settings.preMarketAt'),
                        onChange: (event) => setPreMarketAt(event.target.value || '09:15'),
                      }),
                      scopeSeg(newsPreMarketScope, !newsOnPreMarket, setNewsPreMarketScope),
                    ),
                    h(
                      'div',
                      { className: 'sw-setting-field' },
                      h(
                        'label',
                        { className: 'sw-setting-check' },
                        h('input', {
                          type: 'checkbox',
                          checked: newsOnSchedule,
                          onChange: (event) => setNewsOnSchedule(event.target.checked),
                        }),
                        h('span', { className: 'sw-setting-key' }, t('settings.newsOnSchedule'), hintDot(t('settings.newsScheduleHint'))),
                      ),
                      scopeSeg(newsScheduleScope, !newsOnSchedule, setNewsScheduleScope),
                    ),
                  ),
                h(
                  'div',
                  { className: 'sw-import-foot' },
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: save }, busy ? t('app.saving') : t('app.save')),
                  failed
                    ? h('span', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, message)
                    : message
                      ? h('span', { className: 'sw-hint' }, message)
                      : null,
                ),
              ),
                modelCard(),
                h(
                  'div',
                  { className: 'sw-card sw-card-sources' },
                  h('div', { className: 'sw-card-title' }, t('sources.title'), hintDot(t('sources.hint'))),
                h(SourcesPanel, {
                  sources: props.sources,
                  onSave: props.onSaveSources,
                  onTest: props.onTest,
                }),
              ),
              h(DetailLayoutButton, { className: 'sw-card-layout', onOpen: () => setLayoutOpen(true) }),
              h(
                'div',
                { className: 'sw-card sw-card-vision' },
                h('div', { className: 'sw-card-title' }, t('settings.vision'), hintDot(t('settings.visionHint'))),
                h(
                  'span',
                  {
                    className: 'sw-hint',
                    style: props.vision && props.vision.available ? undefined : { color: 'var(--dsw-alias-state-warn-primary)' },
                  },
                  props.vision && props.vision.available ? t('settings.visionOk') : t('settings.visionMissing'),
                ),
              ),
              h(
                'div',
                { className: 'sw-card sw-card-mcp' },
                h(
                  'div',
                  { className: 'sw-card-title' },
                  t('settings.mcp'),
                  hintDot(t('settings.mcpHint')),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sw-icon-btn sw-mcp-refresh',
                      title: t('settings.mcpRefresh'),
                      disabled: mcpBusy,
                      onClick: () => loadMcp(),
                    },
                    mcpBusy ? '…' : '↻',
                  ),
                ),
                mcpError
                  ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-warn-primary)' } }, mcpError)
                  : null,
                mcp && mcp.hostTools === false
                  ? h('div', { className: 'sw-hint' }, t('settings.mcpUnavailable'))
                  : null,
                mcp && Array.isArray(mcp.tools)
                  ? h(
                      'div',
                      { className: 'sw-mcp-list' },
                      ...mcp.tools.map((tool) =>
                        h(
                          'div',
                          { key: tool.name, className: 'sw-mcp-row', 'data-ok': tool.registered ? 'true' : 'false' },
                          h('span', { className: 'sw-mcp-name' }, t(`settings.mcpTool.${tool.name}`)),
                          h(
                            'span',
                            { className: 'sw-mcp-state' },
                            tool.registered ? t('settings.mcpReady') : t('settings.mcpMissing'),
                          ),
                        ),
                      ),
                    )
                  : null,
                mcp && mcp.stats
                  ? h(
                      'div',
                      { className: 'sw-mcp-foot' },
                      `${t('settings.mcpCalls')} ${mcp.stats.calls} · ${t('settings.mcpOk')} ${mcp.stats.ok} · ${t('settings.mcpFailed')} ${mcp.stats.failed}`,
                      mcp.stats.lastError ? ` · ${t('settings.mcpLastError')}：${mcp.stats.lastError}` : '',
                    )
                  : null,
              ),
              ),
              h(
                'div',
                { className: 'sw-settings-col' },
              h(
                'div',
                { className: 'sw-card sw-card-push' },
                h('div', { className: 'sw-card-title' }, t('push.title')),
                h(
                  'label',
                  { className: 'sw-check' },
                  h('input', {
                    type: 'checkbox',
                    checked: pushEnabled,
                    onChange: (event) => setPushEnabled(event.target.checked),
                  }),
                  h('span', {}, t('push.enabled')),
                ),
                h(
                  'div',
                  { className: 'sw-tabs sw-tabs-wrap' },
                  ...CHANNEL_IDS.map((channel) =>
                    h(
                      'button',
                      {
                        key: channel,
                        type: 'button',
                        className: 'sw-tab',
                        'data-active': pushChannel === channel ? 'true' : 'false',
                        title: t(`push.hint.${channel}`),
                        onClick: () => setPushChannel(channel),
                      },
                      t(`push.channel.${channel}`),
                      channelVerified(channel)
                        ? h('span', { className: 'sw-dot', 'data-state': 'verified' })
                        : channelConfigured(channel)
                          ? h('span', { className: 'sw-dot' })
                          : null,
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'sw-status-card' },
                  h(
                    'div',
                    { className: 'sw-status-line' },
                    h('span', { className: 'sw-settings-label' }, t('push.statusTitle'), hintDot(t('push.needTest'))),
                    h(
                      'span',
                      {
                        className: 'sw-badge',
                        'data-verified': channelVerified(pushChannel) ? 'true' : 'false',
                      },
                      channelVerified(pushChannel)
                        ? t('push.verified')
                        : channelConfigured(pushChannel)
                          ? t('push.notTested')
                          : t('push.notConfigured'),
                    ),
                    h('span', { className: 'sw-hint' }, channelStatus(pushChannel)),
                  ),
                  h(
                    'div',
                    { className: 'sw-hint' },
                    `${t('push.verifiedList')}: ${verifiedNames.length ? verifiedNames.join(', ') : '—'}`,
                  ),
                  h(
                    'div',
                    { className: 'sw-hint' },
                    `${t('push.savedList')}: ${savedNames.length ? savedNames.join(', ') : '—'}`,
                  ),
                ),
                ...CHANNEL_FIELDS[pushChannel].map((field) => {
                  const [name, labelKey] = field
                  const saved =
                    push.channels?.[pushChannel]?.has?.[name] ||
                    Boolean(String(push.channels?.[pushChannel]?.[name] || '').trim())
                  return h(
                    'div',
                    { className: 'sw-settings-row', key: name },
                    h('span', { className: 'sw-settings-label' }, t(labelKey)),
                    h('input', {
                      className: 'sw-input',
                      type: name === 'secret' || name === 'key' || name === 'token' || name === 'botToken' ? 'password' : 'text',
                      value: pushForm[pushChannel]?.[name] || '',
                      placeholder: saved ? t('push.savedKeep') : t(labelKey),
                      'aria-label': t(labelKey),
                      onChange: (event) =>
                        setPushForm((current) => ({
                          ...current,
                          [pushChannel]: { ...current[pushChannel], [name]: event.target.value },
                        })),
                    }),
                  )
                }),
                h(
                  'div',
                  { className: 'sw-import-foot' },
                  h(
                    'button',
                    { className: 'sw-btn sw-btn-sm', type: 'button', disabled: pushBusy, onClick: savePush },
                    t('app.save'),
                  ),
                  h(
                    'button',
                    { className: 'sw-btn sw-btn-sm', type: 'button', disabled: pushBusy, onClick: testPush },
                    pushBusy ? t('push.testing') : t('push.test'),
                  ),
                ),
                pushMessage
                  ? h(
                      'span',
                      {
                        className: 'sw-hint',
                        style: { color: pushOk ? undefined : 'var(--dsw-alias-state-error-primary)' },
                      },
                      pushMessage,
                    )
                  : null,
                (props.pushLog || []).length
                  ? h(
                      'div',
                      { className: 'sw-settings-row' },
                      h('span', { className: 'sw-settings-label' }, t('push.log')),
                      ...(props.pushLog || []).slice(0, 3).map((entry) =>
                        h(
                          'span',
                          { className: 'sw-hint', key: `${entry.at}-${entry.title}` },
                          `${new Date(entry.at).toLocaleTimeString()} · ${entry.ok ? t('push.ok') : `${t('push.fail')}：${entry.error || ''}`}`,
                        ),
                      ),
                    )
                  : null,
              ),
              h(
                'div',
                { className: 'sw-card sw-card-backup' },
                h(
                  'div',
                  { className: 'sw-card-title-row' },
                  h('div', { className: 'sw-card-title' }, t('backup.title'), hintDot(t('backup.hint'))),
                  h(
                    'div',
                    { className: 'sw-card-tools' },
                    h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: backupBusy, onClick: createBackupNow }, t('backup.create')),
                    h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: backupBusy, onClick: loadBackups }, t('backup.refresh')),
                  ),
                ),
                backups.length
                  ? h(
                      'div',
                      { className: 'sw-backup-list' },
                      ...backups.map((item) =>
                        h(
                          'div',
                          { className: 'sw-backup-row', key: item.name },
                          h('span', { className: 'sw-backup-at' }, new Date(item.at).toLocaleString()),
                          h('span', { className: 'sw-backup-reason' }, t(`backup.reason.${item.reason}`)),
                          h('span', { className: 'sw-backup-size' }, `${Math.max(1, Math.round(item.size / 1024))} KB`),
                          h(
                            'button',
                            {
                              className: 'sw-btn sw-btn-sm',
                              type: 'button',
                              disabled: backupBusy,
                              onClick: () => restoreFrom(item.name),
                            },
                            t('backup.restore'),
                          ),
                        ),
                      ),
                    )
                  : h('div', { className: 'sw-hint' }, t('backup.empty')),
                backupMsg
                  ? h('div', { className: 'sw-hint', style: { marginTop: 6 } }, backupMsg)
                  : null,
              ),
              ),
              layoutOpen
                ? h(DetailLayoutModal, {
                    order: props.detailOrder,
                    hidden: props.detailHidden,
                    onChange: props.onDetailOrder,
                    onHidden: props.onHiddenOrder,
                    onClose: () => setLayoutOpen(false),
                  })
                : null,
            ),
            )
        }

        function ReviewPanel(props) {
          const [days, setDays] = useState(7)
          const [tick, setTick] = useState(0)
          const [data, setData] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')

          useEffect(() => {
            let alive = true
            setBusy(true)
            setError('')
            api(`/review?days=${days}`)
              .then((result) => {
                if (alive) setData(result)
              })
              .catch((err) => {
                if (alive) setError(err.message)
              })
              .finally(() => {
                if (alive) setBusy(false)
              })
            return () => {
              alive = false
            }
          }, [days, tick])

          const windows = [1, 3, 5]
          const actionRows = data ? Object.values(data.actions || {}) : []
          const records = data ? data.records || [] : []

          return h(
            'div',
            { className: 'sw-import' },
            h(
              'div',
              { className: 'sw-import-head' },
              h('span', { style: { fontSize: 15, fontWeight: 600 } }, t('review.title')),
              h(
                'div',
                { className: 'sw-tabs' },
                ...[7, 30, 90].map((value) =>
                  h(
                    'button',
                    {
                      key: value,
                      type: 'button',
                      className: 'sw-tab',
                      'data-active': days === value ? 'true' : 'false',
                      onClick: () => setDays(value),
                    },
                    `${value}d`,
                  ),
                ),
              ),
              h(
                'button',
                {
                  className: 'sw-btn sw-btn-sm sw-btn-ghost',
                  type: 'button',
                  style: { marginLeft: 'auto' },
                  disabled: busy,
                  onClick: () => setTick((value) => value + 1),
                },
                busy ? t('review.loading') : t('review.refresh'),
              ),
              props.onClose
                  ? h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: props.onClose }, '✕')
                  : null,
            ),
            error ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
            data && data.total === 0 ? h('div', { className: 'sw-empty' }, h('span', {}, t('review.empty'))) : null,
            data && data.total > 0
              ? h(
                  'div',
                  { className: 'sw-review-grid' },
                  ...windows.map((window) => {
                    const stat = data.windows[window] || { judged: 0, hit: 0, rate: 0, avgExcess: null }
                    return h(
                      'div',
                      { className: 'sw-stat', key: window },
                      h('span', { className: 'sw-stat-label' }, `T+${window}`),
                      h('span', { className: 'sw-stat-value' }, `${stat.rate}%`),
                      h('span', { className: 'sw-hint' }, `${stat.hit}/${stat.judged} · ${t('review.avgExcess')} ${stat.avgExcess ?? '—'}%`),
                    )
                  }),
                )
              : null,
            data && data.total > 0
              ? h(
                  'div',
                  { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('review.actions')),
                  ...actionRows.map((bucket) =>
                    h(
                      'div',
                      { className: 'sw-metric', key: bucket.action },
                      h('span', { className: 'sw-metric-label' }, t(`action.${bucket.action}`)),
                      h(
                        'span',
                        { className: 'sw-metric-value' },
                        `${bucket.rate}% · ${bucket.hit}/${bucket.judged} · ${bucket.avgExcess ?? '—'}%`,
                      ),
                    ),
                  ),
                )
              : null,
            data && data.total > 0
              ? h(
                  'div',
                  { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('review.records')),
                  ...records.map((record, index) =>
                    h(
                      'div',
                      { className: 'sw-review-row', key: `${record.code}-${record.at}-${index}` },
                      h('span', { className: 'sw-review-name' }, `${record.name} ${record.code}`),
                      h('span', { className: `sw-pill ${ACTION_CLASS[record.action] || 'sw-pill-quiet'}` }, t(`action.${record.action}`)),
                      ...windows.map((window) => {
                        const outcome = record.outcomes[window]
                        return h(
                          'span',
                          {
                            className: `sw-review-ex ${outcome ? (outcome.correct ? 'sw-up' : 'sw-down') : 'sw-flat'}`,
                            key: window,
                          },
                          h('span', { className: 'sw-hint' }, `T+${window} `),
                          outcome ? `${outcome.excess > 0 ? '+' : ''}${outcome.excess}%` : t('review.pending'),
                        )
                      }),
                    ),
                  ),
                )
              : null,
          )
        }

        function ConditionAlerts(props) {
          const [rules, setRules] = useState([])
          const [indicators, setIndicators] = useState([])
          const [comparators, setComparators] = useState(['>', '>=', '<', '<=', '=='])
          const [draft, setDraft] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [message, setMessage] = useState('')
          const [tested, setTested] = useState(null)

          const load = async () => {
            try {
              const next = await api('/conditions')
              setRules(next.rules || [])
              setIndicators(next.indicators || [])
              setComparators(next.comparators || ['>', '>=', '<', '<=', '=='])
            } catch (err) {
              setError(err.message)
            }
          }

          useEffect(() => {
            load()
          }, [])

          const blank = () => ({
            name: '',
            enabled: true,
            scope: 'stock',
            codes: [],
            validFrom: '',
            validTo: '',
            dailyLimit: 20,
            cooldownMin: 30,
            channel: '',
            tree: { op: 'and', items: [{ indicator: 'changePct', comparator: '>=', value: 2 }] },
          })

          const openNew = () => {
            setError('')
            setMessage('')
            setTested(null)
            setDraft(blank())
          }
          const openEdit = (rule) => {
            setError('')
            setMessage('')
            setTested(null)
            setDraft(JSON.parse(JSON.stringify(rule)))
          }
          const close = () => {
            setDraft(null)
            setTested(null)
          }
          const field = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }))

          const cloneTree = () => JSON.parse(JSON.stringify(draft.tree))
          const patchItem = (path, patch) => {
            setDraft((prev) => {
              const tree = JSON.parse(JSON.stringify(prev.tree))
              const target = path.length === 1 ? tree.items[path[0]] : tree.items[path[0]].items[path[1]]
              if (target) Object.assign(target, patch)
              return { ...prev, tree }
            })
          }
          const removeItem = (path) =>
            setDraft((prev) => {
              const tree = JSON.parse(JSON.stringify(prev.tree))
              if (path.length === 1) tree.items.splice(path[0], 1)
              else {
                tree.items[path[0]].items.splice(path[1], 1)
                if (tree.items[path[0]].items.length === 0) tree.items.splice(path[0], 1)
              }
              return { ...prev, tree }
            })
          const addCondition = (group) =>
            setDraft((prev) => {
              const tree = cloneTree()
              const item = { indicator: prev.scope === 'market' ? 'indexChangePct' : 'changePct', comparator: '>=', value: 2 }
              if (group === null) tree.items.push(item)
              else tree.items[group].items.push(item)
              return { ...prev, tree }
            })
          const addGroup = () =>
            setDraft((prev) => {
              const tree = cloneTree()
              tree.items.push({ op: 'or', items: [{ indicator: 'volumeRatio', comparator: '>=', value: 1.5 }] })
              return { ...prev, tree }
            })

          const save = async () => {
            setBusy(true)
            setError('')
            try {
              const next = await api('/conditions/save', { rule: draft })
              setRules(next.rules || [])
              setDraft(null)
              setMessage(t('anomaly.condSaved'))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }
          const remove = async (rule) => {
            if (!window.confirm(t('anomaly.condDeleteConfirm'))) return
            try {
              const next = await api('/conditions/delete', { id: rule.id })
              setRules(next.rules || [])
              setMessage(t('anomaly.condDeleted'))
            } catch (err) {
              setError(err.message)
            }
          }
          const toggle = async (rule, enabled) => {
            try {
              const next = await api('/conditions/toggle', { id: rule.id, enabled })
              setRules(next.rules || [])
            } catch (err) {
              setError(err.message)
            }
          }
          const test = async () => {
            setBusy(true)
            setError('')
            try {
              setTested(await api('/conditions/test', { rule: draft }))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const unitOf = (id) => (indicators.find((item) => item.id === id)?.unit) || ''
          const labelOf = (id) => indicators.find((item) => item.id === id)?.label || id
          const treeText = (node) => {
            if (!node || !Array.isArray(node.items) || node.items.length === 0) return '—'
            const joiner = node.op === 'or' ? ' 或 ' : ' 且 '
            return node.items
              .map((item) =>
                Array.isArray(item.items) ? '(' + treeText(item) + ')' : item.indicator + ' ' + item.comparator + ' ' + item.value + unitOf(item.indicator),
              )
              .join(joiner)
          }

          const options = (scope) =>
            indicators
              .filter((item) => (scope === 'market' ? item.scope === 'market' : item.scope === 'stock'))
              .map((item) => h('option', { value: item.id, key: item.id }, item.label + (item.unit ? ' (' + item.unit + ')' : '')))

          const conditionRow = (item, path) =>
            h(
              'div',
              { className: 'sw-cond-row', key: 'c' + path.join('-') },
              h('select', { className: 'sw-select sw-cond-ind', value: item.indicator, onChange: (event) => patchItem(path, { indicator: event.target.value }) }, options(draft.scope)),
              h(
                'select',
                { className: 'sw-select sw-cond-cmp', value: item.comparator, onChange: (event) => patchItem(path, { comparator: event.target.value }) },
                comparators.map((cmp) => h('option', { value: cmp, key: cmp }, cmp)),
              ),
              h('input', {
                className: 'sw-input sw-cond-value',
                type: 'number',
                value: item.value,
                onChange: (event) => patchItem(path, { value: Number(event.target.value) }),
              }),
              h('span', { className: 'sw-hint' }, unitOf(item.indicator)),
              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => removeItem(path) }, t('anomaly.condRemove')),
            )

          const groupBox = (group, index) => {
            const isRoot = index === null
            return h(
              'div',
              { className: isRoot ? 'sw-cond-group' : 'sw-cond-group sw-cond-group-nested', key: isRoot ? 'root' : 'g' + index },
              h(
                'div',
                { className: 'sw-cond-group-head' },
                h(
                  'div',
                  { className: 'sw-seg' },
                  ['and', 'or'].map((op) =>
                    h(
                      'button',
                      {
                        className: 'sw-seg-btn',
                        type: 'button',
                        key: op,
                        'data-active': group.op === op,
                        onClick: () =>
                          setDraft((prev) => {
                            const tree = cloneTree()
                            if (isRoot) tree.op = op
                            else tree.items[index].op = op
                            return { ...prev, tree }
                          }),
                      },
                      op === 'and' ? '且' : '或',
                    ),
                  ),
                ),
                h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => addCondition(isRoot ? null : index) }, t('anomaly.condAdd')),
                !isRoot ? h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => removeItem([index]) }, t('anomaly.condRemove')) : null,
              ),
              group.items.map((item, at) => (Array.isArray(item.items) ? groupBox(item, at) : conditionRow(item, isRoot ? [at] : [index, at]))),
            )
          }

          return h(
            'div',
            { className: 'sw-card' },
            h(
              'div',
              { className: 'sw-card-title' },
              t('anomaly.condTitle'),
              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', style: { marginLeft: 'auto' }, onClick: openNew }, t('anomaly.condNew')),
            ),
            error ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
            message ? h('div', { className: 'sw-hint' }, message) : null,
            rules.length === 0
              ? h('div', { className: 'sw-hint', style: { lineHeight: 1.6 } }, t('anomaly.condEmpty'))
              : rules.map((rule) =>
                  h(
                    'div',
                    { className: 'sw-cond-item', key: rule.id },
                    h(
                      'div',
                      { className: 'sw-cond-main' },
                      h('div', { className: 'sw-cond-name' }, h('span', {}, rule.name), h('span', { className: 'sw-pill' }, rule.scope === 'market' ? t('anomaly.condScope.market') : t('anomaly.condScope.stock'))),
                      h('div', { className: 'sw-hint' }, treeText(rule.tree)),
                      h(
                        'div',
                        { className: 'sw-hint' },
                        (rule.validFrom || rule.validTo ? t('anomaly.condValid') + ' ' + (rule.validFrom || '…') + ' → ' + (rule.validTo || '…') + ' · ' : '') +
                          t('anomaly.condDaily') + ' ' + rule.dailyLimit + ' · ' + t('anomaly.condCooldown') + ' ' + rule.cooldownMin + ' · ' +
                          (rule.channel ? t('push.channel.' + rule.channel) : t('anomaly.condChannelFollow')),
                      ),
                    ),
                    h(
                      'div',
                      { className: 'sw-cond-actions' },
                      h('label', { className: 'sw-check' }, h('input', { type: 'checkbox', checked: rule.enabled !== false, onChange: (event) => toggle(rule, event.target.checked) }), h('span', {}, '')),
                      h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => openEdit(rule) }, t('app.edit')),
                      h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => remove(rule) }, t('app.delete')),
                    ),
                  ),
                ),
            draft
              ? h(
                  ModalShell,
                  { title: draft.id ? t('app.edit') : t('anomaly.condNew'), onClose: close },
                  h('div', { className: 'sw-cond-form' }, h('label', { className: 'sw-settings-label' }, t('anomaly.condName')), h('input', { className: 'sw-input', value: draft.name, onChange: (event) => field('name', event.target.value) })),
                  h(
                    'div',
                    { className: 'sw-cond-form' },
                    h('label', { className: 'sw-settings-label' }, t('anomaly.condScope')),
                    h(
                      'select',
                      { className: 'sw-select', value: draft.scope, onChange: (event) => field('scope', event.target.value) },
                      h('option', { value: 'stock' }, t('anomaly.condScope.stock')),
                      h('option', { value: 'market' }, t('anomaly.condScope.market')),
                    ),
                  ),
                  draft.scope === 'stock'
                    ? h(
                        'div',
                        { className: 'sw-cond-form' },
                        h('label', { className: 'sw-settings-label' }, t('anomaly.condCodes')),
                        h('input', {
                          className: 'sw-input',
                          type: 'text',
                          value: (draft.codes || []).join(','),
                          placeholder: t('anomaly.condCodesPh'),
                          onChange: (event) =>
                            field(
                              'codes',
                              event.target.value
                                .split(/[,，\s]+/)
                                .map((item) => item.trim())
                                .filter(Boolean),
                            ),
                        }),
                      )
                    : null,
                  h(
                    'div',
                    { className: 'sw-cond-inline' },
                    h('label', { className: 'sw-settings-label' }, t('anomaly.condValid')),
                    h('input', { className: 'sw-input', type: 'date', value: draft.validFrom, onChange: (event) => field('validFrom', event.target.value) }),
                    h('input', { className: 'sw-input', type: 'date', value: draft.validTo, onChange: (event) => field('validTo', event.target.value) }),
                  ),
                  h(
                    'div',
                    { className: 'sw-cond-inline' },
                    h('label', { className: 'sw-settings-label' }, t('anomaly.condDaily')),
                    h('input', { className: 'sw-input sw-cond-value', type: 'number', min: 1, max: 500, value: draft.dailyLimit, onChange: (event) => field('dailyLimit', Number(event.target.value)) }),
                    h('label', { className: 'sw-settings-label' }, t('anomaly.condCooldown')),
                    h('input', { className: 'sw-input sw-cond-value', type: 'number', min: 0, max: 1440, value: draft.cooldownMin, onChange: (event) => field('cooldownMin', Number(event.target.value)) }),
                  ),
                  h(
                    'div',
                    { className: 'sw-cond-inline' },
                    h('label', { className: 'sw-settings-label' }, t('anomaly.condChannel')),
                    h(
                      'select',
                      { className: 'sw-select', value: draft.channel || '', onChange: (event) => field('channel', event.target.value) },
                      h('option', { value: '' }, t('anomaly.condChannelFollow')),
                      ['dingtalk', 'wecom', 'feishu', 'bark', 'serverchan', 'pushplus', 'telegram', 'webhook'].map((id) => h('option', { value: id, key: id }, t('push.channel.' + id))),
                    ),
                  ),
                  h('div', { className: 'sw-settings-label' }, t('anomaly.condTree')),
                  groupBox(draft.tree, null),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: addGroup }, t('anomaly.condAddGroup')),
                  h('div', { className: 'sw-hint' }, t('anomaly.condHint')),
                  tested
                    ? h(
                        'div',
                        { className: 'sw-cond-test' },
                        h('strong', {}, t('anomaly.condTestResult') + ' ' + tested.matched.length + '/' + tested.total),
                        tested.matched.length === 0
                          ? h('div', { className: 'sw-hint' }, t('anomaly.condTestEmpty'))
                          : tested.matched.map((row) => h('div', { className: 'sw-hint', key: row.code || row.name }, (row.name || row.code) + '：' + row.hits.join('；'))),
                      )
                    : null,
                  h(
                    'div',
                    { className: 'sw-import-foot' },
                    h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: test }, t('anomaly.condTest')),
                    h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy, onClick: save }, busy ? t('app.saving') : t('app.save')),
                  ),
                )
              : null,
          )
        }

        function AnomalyPanel(props) {
          const cfg = props.settings || {}
          const alerts = props.alerts || []
          const [enabled, setEnabled] = useState(cfg.enabled !== false)
          const [jumpPct, setJumpPct] = useState(cfg.jumpPct ?? 1.5)
          const [volumeRatio, setVolumeRatio] = useState(cfg.volumeRatio ?? 3)
          const [cooldownMin, setCooldownMin] = useState(cfg.cooldownMin ?? 30)
          const [push, setPush] = useState(cfg.push !== false)
          const [includeMarket, setIncludeMarket] = useState(cfg.includeMarket !== false)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [message, setMessage] = useState('')
          const [confirmClear, setConfirmClear] = useState(false)

          useEffect(() => {
            setEnabled(cfg.enabled !== false)
            setJumpPct(cfg.jumpPct ?? 1.5)
            setVolumeRatio(cfg.volumeRatio ?? 3)
            setCooldownMin(cfg.cooldownMin ?? 30)
            setPush(cfg.push !== false)
            setIncludeMarket(cfg.includeMarket !== false)
          }, [cfg.enabled, cfg.jumpPct, cfg.volumeRatio, cfg.cooldownMin, cfg.push, cfg.includeMarket])

          const save = async () => {
            setBusy(true)
            setError('')
            setMessage('')
            try {
              const next = await api('/anomaly/settings', {
                enabled,
                jumpPct: Number(jumpPct),
                volumeRatio: Number(volumeRatio),
                cooldownMin: Number(cooldownMin),
                push,
                includeMarket,
              })
              props.onChanged(next)
              setMessage(t('settings.saved'))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const check = async () => {
            setBusy(true)
            setError('')
            setMessage('')
            try {
              const next = await api('/anomaly/check', {})
              props.onChanged(next)
              const count = next.result?.alerts?.length || 0
              setMessage(count ? `${t('anomaly.found')} ${count} ${t('anomaly.countSuffix')}` : t('anomaly.none'))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const clear = async () => {
            if (busy) return
            if (!confirmClear) {
              setConfirmClear(true)
              setTimeout(() => setConfirmClear(false), 3000)
              return
            }
            setBusy(true)
            setError('')
            try {
              const next = await api('/anomaly/clear', {})
              props.onChanged(next)
              setConfirmClear(false)
              setMessage(t('anomaly.cleared'))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const numberField = (label, value, setter) =>
            h(
              'div',
              { className: 'sw-settings-row' },
              h('span', { className: 'sw-settings-label' }, label),
              h('input', {
                className: 'sw-input',
                type: 'number',
                value,
                onChange: (event) => setter(event.target.value),
              }),
            )

          return h(
            'div',
            { className: 'sw-import' },
            h(
              'div',
              { className: 'sw-import-head' },
              h('span', { style: { fontSize: 15, fontWeight: 600 } }, t('anomaly.title')),
              h(
                'button',
                { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', style: { marginLeft: 'auto' }, disabled: busy, onClick: check },
                busy ? t('anomaly.checking') : t('anomaly.check'),
              ),
              h(
                'button',
                { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy || alerts.length === 0, onClick: clear },
                confirmClear ? t('anomaly.confirmClear') : t('anomaly.clear'),
              ),
              props.onClose
                  ? h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: props.onClose }, '✕')
                  : null,
            ),
            error ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
            message ? h('div', { className: 'sw-hint' }, message) : null,
            h(
              'div',
              { className: 'sw-card' },
              h('div', { className: 'sw-card-title' }, t('anomaly.settings')),
              h(
                'label',
                { className: 'sw-check' },
                h('input', { type: 'checkbox', checked: enabled, onChange: (event) => setEnabled(event.target.checked) }),
                h('span', {}, t('anomaly.enabled')),
              ),
              numberField(t('anomaly.jump'), jumpPct, setJumpPct),
              numberField(t('anomaly.volume'), volumeRatio, setVolumeRatio),
              numberField(t('anomaly.cooldown'), cooldownMin, setCooldownMin),
              h(
                'label',
                { className: 'sw-check' },
                h('input', { type: 'checkbox', checked: push, onChange: (event) => setPush(event.target.checked) }),
                h('span', {}, t('anomaly.push')),
              ),
              h(
                'label',
                { className: 'sw-check' },
                h('input', { type: 'checkbox', checked: includeMarket, onChange: (event) => setIncludeMarket(event.target.checked) }),
                h('span', {}, t('anomaly.market')),
              ),
              h('div', { className: 'sw-hint', style: { lineHeight: 1.6 } }, t('anomaly.rulesHint')),
              h(
                'div',
                { className: 'sw-import-foot' },
                h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: save }, t('app.save')),
              ),
            ),
            h(ConditionAlerts),
            h(
              'div',
              { className: 'sw-card' },
              h('div', { className: 'sw-card-title' }, `${t('anomaly.title')} · ${alerts.length}`),
              alerts.length === 0
                ? h('div', { className: 'sw-hint' }, t('anomaly.empty'))
                : alerts.map((alert) =>
                    h(
                      'div',
                      { className: 'sw-alert', key: alert.id },
                      h('span', { className: 'sw-alert-time' }, new Date(alert.at).toLocaleTimeString()),
                      h(
                        'div',
                        { className: 'sw-alert-main' },
                        h(
                          'div',
                          {},
                          `${alert.name} ${alert.code} `,
                          h('span', { className: 'sw-pill sw-pill-warn' }, alert.ruleName || alert.label),
                        ),
                        h(
                          'span',
                          { className: 'sw-hint' },
                          `${alert.detail} · 现价 ${alert.price ?? '—'} ${pct(alert.changePct)}`,
                        ),
                      ),
                    ),
                  ),
            ),
          )
        }

        // 选股类任务的产出在「选股 · 批次」里，盯盘报告不再列它们
        const isPickRunEntry = (run) =>
          Boolean(run) &&
          (run.type === 'pick-screen' || run.type === 'pick-track' || /^task-pick-/.test(String(run.taskId || '')))

        // 任务侧同一判断：选股任务不出现在「盯盘报告」的任务筛选项里
        const isPickTaskEntry = (task) =>
          Boolean(task) &&
          (task.type === 'pick-screen' || task.type === 'pick-track' || /^task-pick-/.test(String(task.id || '')))

        function ReportSheet(props) {
          const [runs, setRuns] = useState([])
          const [taskId, setTaskId] = useState(props.taskId || '')
          const [runId, setRunId] = useState(props.runId || '')
          const [run, setRun] = useState(null)
          const [analysis, setAnalysis] = useState(null)
          const [analysisError, setAnalysisError] = useState('')
          const [view, setView] = useState('review')
          const [stats, setStats] = useState(null)
          const [days, setDays] = useState(30)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [tasks, setTasks] = useState([])
          const [proposal, setProposal] = useState(null)
          const [proposalBusy, setProposalBusy] = useState(false)
          const [applied, setApplied] = useState('')
          const [undoTarget, setUndoTarget] = useState(null)

          const fmtPct = (value) => {
            if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
            const number = Number(value)
            return `${number > 0 ? '+' : ''}${number.toFixed(2)}%`
          }
          const fmtPrice = (value) => (value === null || value === undefined ? '—' : String(value))
          const fmtTime = (at) => {
            const date = new Date(Number(at) || Date.now())
            return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
          }
          const statusText = (status) =>
            status === 'quiet' ? t('task.status.quiet') : status === 'error' ? t('task.status.error') : t('task.status.ok')

          const openRun = async (id) => {
            if (!id) return
            setRunId(id)
            setBusy(true)
            setError('')
            setAnalysis(null)
            setAnalysisError('')
            setProposal(null)
            setApplied('')
            setUndoTarget(null)
            try {
              const detail = await api(`/tasks/run?id=${encodeURIComponent(id)}`).catch(() => ({}))
              setRun(detail.run || null)
              const judged = await api(`/report/run?runId=${encodeURIComponent(id)}`).catch((err) => ({ error: err.message }))
              if (judged.analysis) setAnalysis(judged.analysis)
              else setAnalysisError(judged.error || t('report.error'))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          // 每次从任务/运行记录里点「查看报告」都会递增 focusSeq，
          // 即使重复点同一个任务，也会把筛选重新切回该任务并选中那次运行。
          useEffect(() => {
            const wanted = String(props.focusTaskId || '')
            setTaskId(wanted)
            if (props.focusRunId) openRun(props.focusRunId)
            // eslint-disable-next-line react-hooks/exhaustive-deps
          }, [props.focusSeq])

          const loadRuns = async (selectId) => {            try {
              const query = `/tasks/runs?limit=100${taskId ? `&taskId=${encodeURIComponent(taskId)}` : ''}`
              const next = await api(query)
              const list = (next.runs || []).filter((item) => !isPickRunEntry(item))
              setRuns(list)
              const wanted = (selectId && list.some((item) => item.id === selectId) ? selectId : '') || list[0]?.id
              if (wanted) openRun(wanted)
            } catch (err) {
              setError(err.message)
            }
          }

          const loadStats = async (force) => {
            setBusy(true)
            setError('')
            try {
              const query = `/report/stats?days=${days}${taskId ? `&taskId=${encodeURIComponent(taskId)}` : ''}${force ? '&force=1' : ''}`
              const next = await api(query)
              setStats(next)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const openProposal = async () => {
            if (!runId) return
            setProposalBusy(true)
            setError('')
            setApplied('')
            try {
              const next = await api(`/report/proposal?runId=${encodeURIComponent(runId)}`)
              setProposal(next.proposal)
            } catch (err) {
              setError(err.message)
            } finally {
              setProposalBusy(false)
            }
          }

          const applyProposal = async (undo) => {
            setProposalBusy(true)
            setError('')
            try {
              const target = undoTarget || proposal?.target
              if (!target) return
              const payload = undo
                ? { target, undo: true }
                : {
                    target,
                    before: proposal.before,
                    after: proposal.after,
                    note: proposal.reason,
                    score: proposal.score,
                  }
              await api('/report/apply-prompt', payload)
              setApplied(undo ? t('audit.undone') : t('audit.applied'))
              setUndoTarget(undo ? null : target)
              setProposal(null)
            } catch (err) {
              setError(err.message)
            } finally {
              setProposalBusy(false)
            }
          }

          useEffect(() => {
            api('/tasks').then((next) => setTasks(next.tasks || [])).catch(() => {})
          }, [])

          useEffect(() => {
            loadRuns(props.runId || '')
          }, [taskId])

          useEffect(() => {
            if (view === 'stats') loadStats(false)
          }, [view, days, taskId])

          const winCell = (win) => {
            if (!win) return h('span', { className: 'sw-win sw-win-none' }, '—')
            const cls = win.stockHit === true ? ' sw-win-hit' : win.stockHit === false ? ' sw-win-miss' : ''
            return h(
              'span',
              { className: `sw-win${cls}`, title: `方向 ${win.directionHit ? '✓' : '✗'} · 超额 ${fmtPct(win.excess)}` },
              fmtPct(win.stockReturn),
              h('em', null, fmtPct(win.excess)),
            )
          }

          const decisionRows = (rows) =>
            rows.map((row) =>
              h(
                'div',
                { className: 'sw-dec-row', key: row.code },
                h('div', { className: 'sw-dec-name' }, h('b', null, row.name || row.code), h('span', null, row.code)),
                h('div', { className: 'sw-dec-action', 'data-action': row.action }, row.actionLabel),
                h('div', { className: 'sw-dec-price' }, h('span', null, t('report.price')), h('b', null, fmtPrice(row.price))),
                h('div', { className: 'sw-dec-wins' }, winCell(row.windows?.[1]), winCell(row.windows?.[3]), winCell(row.windows?.[5])),
              ),
            )

          const statCard = (label, rate, detail, suffix = '%') =>
            h(
              'div',
              { className: 'sw-stat-card' },
              h('span', { className: 'sw-stat-label' }, label),
              h('b', { className: 'sw-stat-value' }, `${rate === null || rate === undefined ? '—' : rate + suffix}`),
              h('span', { className: 'sw-stat-detail' }, detail),
            )

          const auditCard = () => {
            if (!analysis?.audit) return null
            const audit = analysis.audit
            const grade = audit.grade || 'pending'
            const gradeText = grade === 'pending' ? t('audit.pending') : `${grade} ${audit.gradeLabel || ''}`
            return h(
              'div',
              { className: 'sw-audit', 'data-grade': grade },
              h(
                'div',
                { className: 'sw-audit-score' },
                h('b', null, audit.score === null || audit.score === undefined ? '—' : String(audit.score)),
                h('span', null, t('audit.score')),
              ),
              h(
                'div',
                { className: 'sw-audit-body' },
                h(
                  'div',
                  { className: 'sw-audit-title' },
                  h('b', null, `${t('audit.grade')} ${gradeText}`),
                  h(
                    'span',
                    null,
                    `${t('audit.coverage')} ${audit.coverage?.judged || 0}/${audit.coverage?.total || 0} · ${t('report.dimension.direction')} ${audit.direction?.rate ?? '—'}% · ${t('report.dimension.stock')} ${audit.stock?.rate ?? '—'}%`,
                  ),
                ),
                h(
                  'div',
                  { className: 'sw-audit-actions' },
                  applied ? h('span', { className: 'sw-audit-ok' }, applied) : null,
                  h(
                    'button',
                    { className: 'sw-btn sw-btn-sm', type: 'button', disabled: proposalBusy, onClick: openProposal },
                    proposalBusy ? t('audit.loading') : t('audit.optimize'),
                  ),
                  undoTarget
                    ? h(
                        'button',
                        { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', disabled: proposalBusy, onClick: () => applyProposal(true) },
                        t('audit.undo'),
                      )
                    : null,
                ),
              ),
            )
          }

          const proposalView = () => {
            if (!proposal) return null
            const close = () => setProposal(null)
            if (proposal.supported === false) {
              return h(
                'div',
                { className: 'sw-proposal' },
                h(
                  'div',
                  { className: 'sw-proposal-card' },
                  h(
                    'div',
                    { className: 'sw-proposal-head' },
                    h('div', null, h('b', null, t('audit.proposal')), h('span', null, t('audit.unsupported'))),
                    h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: close, title: t('audit.cancel') }, '✕'),
                  ),
                  h('div', { className: 'sw-proposal-hint' }, proposal.hint || ''),
                  h(
                    'div',
                    { className: 'sw-proposal-foot' },
                    h('span', null, ''),
                    h('button', { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: close }, t('audit.cancel')),
                  ),
                ),
              )
            }
            const lines = proposal.diff || []
            return h(
              'div',
              { className: 'sw-proposal' },
              h(
                'div',
                { className: 'sw-proposal-card' },
                h(
                  'div',
                  { className: 'sw-proposal-head' },
                  h(
                    'div',
                    null,
                    h('b', null, `${t('audit.proposal')} · ${proposal.target?.name || ''}`),
                    h('span', null, proposal.reason || ''),
                  ),
                  h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: close, title: t('audit.cancel') }, '✕'),
                ),
                proposal.unchanged
                  ? h('div', { className: 'sw-proposal-hint' }, proposal.hint || '')
                  : h(
                      'div',
                      { className: 'sw-diff' },
                      lines.map((line, index) =>
                        h(
                          'div',
                          { className: `sw-diff-row sw-diff-${line.type}`, key: index },
                          h('span', { className: 'sw-diff-mark' }, line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '),
                          h('span', null, line.text === '' ? ' ' : line.text),
                        ),
                      ),
                    ),
                h(
                  'div',
                  { className: 'sw-proposal-foot' },
                  h('span', null, proposal.unchanged ? '' : t('audit.appendOnly')),
                  h('button', { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: close }, t('audit.cancel')),
                  h(
                    'button',
                    {
                      className: 'sw-btn sw-btn-sm sw-btn-primary',
                      type: 'button',
                      disabled: proposalBusy || proposal.unchanged,
                      onClick: () => applyProposal(false),
                    },
                    proposalBusy ? t('audit.loading') : t('audit.confirm'),
                  ),
                ),
              ),
            )
          }

          const analysisView = () => {
            if (busy && !analysis) return h('div', { className: 'sw-empty' }, t('report.loading'))
            if (analysisError) return h('div', { className: 'sw-empty' }, analysisError)
            if (!analysis) return h('div', { className: 'sw-empty' }, t('report.pick'))
            const dir = analysis.decisions.filter((row) => row.windows?.[1])
            const dirHit = dir.filter((row) => row.windows[1].directionHit).length
            const stockHit = dir.filter((row) => row.windows[1].stockHit).length
            return h(
              'div',
              { className: 'sw-report' },
              h(
                'div',
                { className: 'sw-report-meta' },
                h('b', null, analysis.title || ''),
                h('span', null, `${analysis.entryDate} · ${summaryOf(analysis)}`),
              ),
              auditCard(),
              h(
                'div',
                { className: 'sw-stat-grid' },
                statCard(t('report.dimension.direction'), dir.length ? Math.round((dirHit / dir.length) * 100) : null, `${t('report.judged')} ${dir.length}`),
                statCard(t('report.dimension.stock'), dir.length ? Math.round((stockHit / dir.length) * 100) : null, `${t('report.pending')} ${analysis.decisions.length - dir.length}`),
                statCard(
                  t('report.dimension.market'),
                  analysis.market && analysis.market.hit !== null ? (analysis.market.hit ? 100 : 0) : null,
                  analysis.marketCall === 'up' ? t('report.call.up') : analysis.marketCall === 'down' ? t('report.call.down') : t('report.call.none'),
                ),
              ),
              h(
                'div',
                { className: 'sw-dec-head' },
                h('span', null, t('report.decisions')),
                h('span', null, t('report.action')),
                h('span', null, t('report.price')),
                h('span', null, 'T+1'),
                h('span', null, 'T+3'),
                h('span', null, 'T+5'),
              ),
              analysis.decisions.length
                ? decisionRows(analysis.decisions)
                : h('div', { className: 'sw-empty' }, t('report.noDecisions')),
              h('h4', { className: 'sw-sub-title' }, t('report.suggestions')),
              (analysis.suggestions || []).length
                ? analysis.suggestions.map((item, index) =>
                    h(
                      'div',
                      { className: 'sw-sugg', 'data-level': item.level, key: index },
                      h('b', null, item.title),
                      h('p', null, item.detail),
                    ),
                  )
                : h('div', { className: 'sw-empty' }, t('report.noSuggestions')),
            )
          }

          const statsView = () => {            if (!stats) return h('div', { className: 'sw-empty' }, busy ? t('report.loading') : t('report.pick'))
            const data = stats.stats || {}
            return h(
              'div',
              { className: 'sw-report' },
              h(
                'div',
                { className: 'sw-report-meta' },
                h('b', null, t('report.statsTitle')),
                h('span', null, `${stats.analyzed}/${stats.scanned} ${t('report.runs')} · ${stats.days} ${t('report.daysUnit')}`),
                h(
                  'select',
                  {
                    className: 'sw-input sw-input-sm sw-select',
                    value: String(days),
                    onChange: (event) => setDays(Number(event.target.value) || 240),
                  },
                  [7, 30, 90].map((value) => h('option', { value: String(value), key: value }, `${value} ${t('report.daysUnit')}`)),
                ),
                h(
                  'button',
                  { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: () => loadStats(true) },
                  t('report.refresh'),
                ),
              ),
              h(
                'div',
                { className: 'sw-stat-grid' },
                statCard(t('audit.score'), data.score, `${t('audit.graded')} ${data.scoredRuns || 0}`, ''),
                statCard(t('report.dimension.direction'), data.direction?.rate, `${t('report.judged')} ${data.direction?.judged || 0}`),
                statCard(t('report.dimension.stock'), data.stock?.rate, `${t('report.avgExcess')} ${fmtPct(data.stock?.avgExcess)}`),
                statCard(t('report.dimension.market'), data.market?.rate, `${t('report.judged')} ${data.market?.judged || 0}`),
              ),
              h('h4', { className: 'sw-sub-title' }, t('report.byAction')),
              h(
                'div',
                { className: 'sw-table' },
                h('div', { className: 'sw-table-row sw-table-head' }, h('span', null, t('report.action')), h('span', null, t('report.judged')), h('span', null, t('report.dimension.direction')), h('span', null, t('report.dimension.stock')), h('span', null, t('report.avgExcess'))),
                (data.byAction || []).map((row) =>
                  h(
                    'div',
                    { className: 'sw-table-row', key: row.action },
                    h('span', null, row.label),
                    h('span', null, String(row.judged)),
                    h('span', null, `${row.directionRate}%`),
                    h('span', null, `${row.stockRate}%`),
                    h('span', null, fmtPct(row.avgExcess)),
                  ),
                ),
              ),
              h('h4', { className: 'sw-sub-title' }, t('report.byTask')),
              h(
                'div',
                { className: 'sw-table' },
                h('div', { className: 'sw-table-row sw-table-head' }, h('span', null, t('report.task')), h('span', null, t('report.judged')), h('span', null, t('report.dimension.direction')), h('span', null, t('report.dimension.stock'))),
                (data.byTask || []).map((row) =>
                  h(
                    'div',
                    { className: 'sw-table-row', key: row.taskId },
                    h('span', null, row.taskName || row.taskId),
                    h('span', null, String(row.judged)),
                    h('span', null, `${row.directionRate}%`),
                    h('span', null, `${row.stockRate}%`),
                  ),
                ),
              ),
              data.execution
                ? h(
                    'div',
                    { className: 'sw-sub-title', style: { display: 'flex', gap: 12, alignItems: 'baseline' } },
                    h('span', null, t('hold.tradeStats')),
                    h(
                      'span',
                      { className: 'sw-hint' },
                      `${data.execution.count} ${t('report.runs')} · ${t('hold.avgDeviation')} ${Number(data.execution.avgDeviation ?? 0).toFixed(2)}%`,
                    ),
                  )
                : null,
              h('h4', { className: 'sw-sub-title' }, t('report.suggestions')),
              (data.suggestions || []).length
                ? data.suggestions.map((item, index) =>
                    h(
                      'div',
                      { className: 'sw-sugg', 'data-level': item.level, key: index },
                      h('b', null, item.title),
                      h('p', null, item.detail),
                    ),
                  )
                : h('div', { className: 'sw-empty' }, t('report.noSuggestions')),
            )
          }

          const summaryOf = (item) => (item.status === 'quiet' ? t('task.status.quiet') : item.summary || '')

          const tabs = [
            ['report', t('report.tab.report')],
            ['review', t('report.tab.review')],
            ['stats', t('report.tab.stats')],
          ]

          return h(
            'div',
            {
              className: props.inline ? 'sw-sheet sw-sheet-inline' : 'sw-sheet',
              role: props.inline ? 'region' : 'dialog',
              'aria-label': t('report.title'),
            },
            h(
              'div',
              { className: 'sw-sheet-head' },
              h(
                'div',
                { className: 'sw-sheet-title' },
                h('b', null, t('report.title')),
                h('span', null, t('report.subtitle')),
              ),
              h(
                'div',
                { className: 'sw-sheet-tools' },
                h(
                  'select',
                  {
                    className: 'sw-input sw-input-sm sw-select',
                    value: taskId,
                    onChange: (event) => setTaskId(event.target.value),
                  },
                  h('option', { value: '' }, t('report.allTasks')),
                  tasks
                    .filter((task) => !isPickTaskEntry(task))
                    .map((task) => h('option', { value: task.id, key: task.id }, task.name)),
                ),
                props.onClose
                  ? h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: props.onClose, title: t('report.close') }, '✕')
                  : null,
              ),
            ),
            h(
              'div',
              { className: 'sw-sheet-body' },
              h(
                'div',
                { className: 'sw-sheet-list' },
                error ? h('div', { className: 'sw-empty' }, error) : null,
                runs.length
                  ? runs.map((item) =>
                      h(
                        'button',
                        {
                          className: 'sw-sheet-row',
                          key: item.id,
                          type: 'button',
                          'data-active': item.id === runId,
                          onClick: () => openRun(item.id),
                        },
                        h('span', { className: 'sw-sheet-row-time' }, fmtTime(item.at)),
                        h('b', { className: 'sw-sheet-row-title' }, item.title || item.taskName || item.id),
                        h(
                          'span',
                          { className: 'sw-sheet-row-sub' },
                          h('i', { className: 'sw-dot', 'data-status': item.status || 'ok' }),
                          `${statusText(item.status)} · ${item.taskName || ''}`,
                        ),
                        h('span', { className: 'sw-sheet-row-sum' }, item.summary || ''),
                      ),
                    )
                  : h('div', { className: 'sw-empty' }, t('report.empty')),
              ),
              h(
                'div',
                { className: 'sw-sheet-main' },
                h(
                  'div',
                  { className: 'sw-sheet-tabs' },
                  tabs.map(([id, label]) =>
                    h(
                      'button',
                      {
                        key: id,
                        type: 'button',
                        className: 'sw-tabbtn sw-sheet-tab',
                        'data-active': view === id,
                        onClick: () => setView(id),
                      },
                      label,
                    ),
                  ),
                ),
                view === 'report'
                  ? h(
                      'div',
                      { className: 'sw-report' },
                      h(
                        'div',
                        { className: 'sw-report-meta' },
                        h('b', null, run?.title || t('report.empty')),
                        h('span', null, run ? `${fmtTime(run.at)} · ${statusText(run.status)}` : ''),
                      ),
                      run
                        ? h('pre', { className: 'sw-run-pre' }, run.output || '')
                        : h('div', { className: 'sw-empty' }, t('report.pick')),
                    )
                  : view === 'review'
                    ? analysisView()
                    : statsView(),
              ),
            ),
            proposalView(),
          )
        }

        function CatalogPage(props) {
          // 输出模板的「适用任务」：空 = 通用
          const taskTypeList = () => props.types || []

          const kind = props.kind
          const items = props.items || []
          const ruleCatalog = props.ruleCatalog || []
          const sections = props.sectionCatalog || []
          const [editing, setEditing] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [note, setNote] = useState('')
          const [test, setTest] = useState(null)
          const [confirmId, setConfirmId] = useState('')
          const [genOpen, setGenOpen] = useState(false)
          const [genPrompt, setGenPrompt] = useState('')
          const [genBusy, setGenBusy] = useState(false)
          const [models, setModels] = useState({ providers: [], default: null })

          useEffect(() => {
            if (kind !== 'agents') return
            let alive = true
            api('/llm/models')
              .then((data) => {
                if (alive) setModels({ providers: data.providers || [], default: data.default || null })
              })
              .catch(() => {})
            return () => {
              alive = false
            }
          }, [kind])

          const spec = {
            rules: { title: t('catalog.rules'), save: '/rule-sets/save', del: '/rule-sets/delete', test: '/rule-sets/test' },
            agents: { title: t('catalog.agents'), save: '/agents/save', del: '/agents/delete', test: '/agents/test' },
            output: { title: t('catalog.outputs'), save: '/output-templates/save', del: '/output-templates/delete', test: '' },
          }[kind]

          const patch = (changes) => setEditing((current) => (current ? { ...current, ...changes } : current))

          const startNew = () => {
            if (kind === 'rules') {
              const first = ruleCatalog[0]
              setEditing({
                name: '',
                description: '',
                rules: [
                  {
                    kind: first?.id || 'price-jump',
                    name: first?.name || '价格异动',
                    params: {},
                    data: [...(first?.data || [])],
                    enabled: true,
                  },
                ],
              })
            } else if (kind === 'agents') {
              setEditing({
                name: '',
                description: '',
                provider: models.default?.provider || '',
                model: models.default?.model || '',
                temperature: 0.4,
                maxTokens: 1600,
                system: '',
                prompt: '现在是 {{date}} {{time}}。\n【指数】{{indices}}\n【涨跌家数】{{breadth}}\n【自选】{{stocks}}\n【信号】{{signals}}\n请逐只给出动作与理由。',
              })
            } else {
              setEditing({ name: '', description: '', format: 'markdown', sections: ['summary', 'market', 'stocks', 'signals', 'discipline'] })
            }
            setTest(null)
            setError('')
            setNote('')
          }

          const startEdit = (item) => {
            const copy = JSON.parse(JSON.stringify(item))
            if (copy.builtin) {
              copy.id = ''
              copy.builtin = false
              copy.name = `${copy.name} · ${t('catalog.custom')}`
            }
            setEditing(copy)
            setTest(null)
            setError('')
            setNote('')
          }

          const save = async () => {
            if (!editing || busy) return false
            setBusy(true)
            setError('')
            setNote('')
            try {
              if (!editing.name.trim()) throw new Error(t('catalog.nameRequired'))
              const body =
                kind === 'rules'
                  ? { ruleSet: editing }
                  : kind === 'agents'
                    ? { agent: editing }
                    : { template: editing }
              const data = await api(spec.save, body)
              const saved = data.ruleSet || data.agent || data.template
              if (saved) setEditing(JSON.parse(JSON.stringify(saved)))
              setNote(t('catalog.saved'))
              if (props.onReload) await props.onReload()
              return saved
            } catch (err) {
              setError(err.message)
              return null
            } finally {
              setBusy(false)
            }
          }

          const remove = async (id) => {
            setBusy(true)
            setError('')
            try {
              await api(spec.del, { id })
              setNote(t('catalog.deleted'))
              setConfirmId('')
              if (editing && editing.id === id) setEditing(null)
              if (props.onReload) await props.onReload()
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const runTest = async () => {
            if (kind === 'output') {
              if (!editing) return
              setBusy(true)
              setError('')
              try {
                const data = await api('/output-templates/preview', { template: editing })
                setTest({ preview: data.preview })
              } catch (err) {
                setError(err.message)
              } finally {
                setBusy(false)
              }
              return
            }
            const saved = await save()
            if (!saved || !saved.id) return
            setBusy(true)
            setError('')
            try {
              const data = await api(spec.test, { id: saved.id })
              setTest(data)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const generate = async () => {
            if (!genPrompt.trim()) return
            setGenBusy(true)
            setError('')
            try {
              const data = await api('/orchestrate/generate', { kind, prompt: genPrompt.trim() })
              setEditing(JSON.parse(JSON.stringify(data.draft)))
              setGenOpen(false)
              setGenPrompt('')
              setNote(t('catalog.aiDone'))
            } catch (err) {
              setError(err.message)
            } finally {
              setGenBusy(false)
            }
          }

          const kindOf = (id) => ruleCatalog.find((item) => item.id === id) || null

          const promptBlocksOf = (text) => {
            const map = props.collectDeps?.prompts || {}
            const set = new Set()
            for (const [variable, blocks] of Object.entries(map)) {
              if (!String(text || '').includes(variable)) continue
              for (const block of blocks) set.add(block)
            }
            return [...set]
          }
          const blockName = (id) => (props.collectBlocks || []).find((item) => item.id === id)?.name || id

          const patchRule = (index, changes) =>
            setEditing((current) => {
              if (!current) return current
              const rules = current.rules.slice()
              rules[index] = { ...rules[index], ...changes }
              return { ...current, rules }
            })

          const changeRuleKind = (index, nextKind) => {
            const meta = kindOf(nextKind)
            const params = {}
            for (const field of meta?.params || []) params[field.key] = field.default
            patchRule(index, { kind: nextKind, name: meta?.name || nextKind, params, data: [...(meta?.data || [])] })
          }

          const toggleData = (list, id, checked) => {
            const next = new Set(list || [])
            if (checked) next.add(id)
            else next.delete(id)
            return [...next]
          }

          const moveRule = (index, delta) =>
            setEditing((current) => {
              if (!current) return current
              const rules = current.rules.slice()
              const target = index + delta
              if (target < 0 || target >= rules.length) return current
              const [item] = rules.splice(index, 1)
              rules.splice(target, 0, item)
              return { ...current, rules }
            })

          const rulesEditor = () =>
            h(
              'div',
              {},
              ...(editing.rules || []).map((rule, index) => {
                const meta = kindOf(rule.kind)
                return h(
                  'div',
                  { className: 'sw-rule-row', key: `${rule.kind}-${index}`, title: meta?.description || rule.name || '' },
                  h('span', { className: 'sw-rule-order' }, index + 1),
                  h(
                    'select',
                    {
                      className: 'sw-input sw-select sw-rule-kind',
                      value: rule.kind,
                      onChange: (event) => changeRuleKind(index, event.target.value),
                    },
                    ...ruleCatalog.map((item) => h('option', { value: item.id, key: item.id }, item.name || item.label || item.id)),
                    !ruleCatalog.some((item) => item.id === rule.kind)
                      ? h('option', { value: rule.kind, key: `fallback-${rule.kind}` }, rule.name || rule.kind)
                      : null,
                  ),
                  ...((meta?.params || []).map((field) =>
                    h(
                      'label',
                      { className: 'sw-rule-field', key: field.key },
                      h('span', { className: 'sw-rule-field-label' }, field.label),
                      field.type === 'select'
                        ? h(
                            'select',
                            {
                              className: 'sw-input sw-input-sm',
                              value: rule.params?.[field.key] ?? field.default,
                              onChange: (event) => patchRule(index, { params: { ...rule.params, [field.key]: event.target.value } }),
                            },
                            ...(field.options || []).map((option) => h('option', { value: option.value, key: option.value }, option.label)),
                          )
                        : h('input', {
                            className: 'sw-input sw-input-sm sw-rule-value',
                            type: field.type === 'number' ? 'number' : 'text',
                            value: rule.params?.[field.key] ?? field.default,
                            title: field.label,
                            onChange: (event) =>
                              patchRule(index, {
                                params: { ...rule.params, [field.key]: field.type === 'number' ? Number(event.target.value) : event.target.value },
                              }),
                          }),
                    ),
                  )),
                  h(
                    'div',
                    { className: 'sw-rule-data' },
                    h('span', { className: 'sw-rule-field-label', title: t('catalog.ruleDataHint') }, t('catalog.ruleData')),
                    ...(props.collectBlocks || []).map((block) =>
                      h(
                        'label',
                        { className: 'sw-check sw-check-sm', key: block.id, title: block.description },
                        h('input', {
                          type: 'checkbox',
                          checked: (rule.data ?? meta?.data ?? []).includes(block.id),
                          onChange: (event) => patchRule(index, { data: toggleData(rule.data ?? meta?.data, block.id, event.target.checked) }),
                        }),
                        block.name,
                      ),
                    ),
                  ),
                  h(
                    'label',
                    { className: 'sw-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: rule.enabled !== false,
                      onChange: (event) => patchRule(index, { enabled: event.target.checked }),
                    }),
                    t('catalog.enabled'),
                  ),
                  h('button', { type: 'button', className: 'sw-btn sw-btn-sm sw-btn-ghost sw-icon-btn', title: t('catalog.up'), onClick: () => moveRule(index, -1) }, '↑'),
                  h('button', { type: 'button', className: 'sw-btn sw-btn-sm sw-btn-ghost sw-icon-btn', title: t('catalog.down'), onClick: () => moveRule(index, 1) }, '↓'),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sw-btn sw-btn-sm sw-btn-ghost sw-icon-btn',
                      title: t('catalog.remove'),
                      onClick: () => patch({ rules: editing.rules.filter((_, i) => i !== index) }),
                    },
                    '✕',
                  ),
                  meta?.description ? h('div', { className: 'sw-rule-desc' }, meta.description) : null,
                )
              }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'sw-btn',
                  onClick: () => {
                    const first = kindOf('price-jump') || ruleCatalog[0]
                    patch({
                      rules: [
                        ...(editing.rules || []),
                        { kind: first?.id || 'price-jump', name: first?.name || '价格异动', params: {}, data: [...(first?.data || [])], enabled: true },
                      ],
                    })
                  },
                },
                `+ ${t('catalog.addRule')}`,
              ),
            )

          const agentEditor = () => {
            const providers = models.providers || []
            const current = providers.find((item) => item.id === editing.provider)
            return h(
              'div',
              {},
              h(
                'div',
                { className: 'sw-settings-row' },
                h('span', { className: 'sw-settings-label' }, t('catalog.provider')),
                h(
                  'select',
                  {
                    className: 'sw-input sw-select',
                    value: editing.provider || '',
                    onChange: (event) => patch({ provider: event.target.value, model: '' }),
                  },
                  h('option', { value: '' }, t('task.providerPick')),
                  ...providers.map((item) => h('option', { value: item.id, key: item.id }, item.name)),
                ),
              ),
              h(
                'div',
                { className: 'sw-settings-row' },
                h('span', { className: 'sw-settings-label' }, t('catalog.model')),
                h(
                  'select',
                  {
                    className: 'sw-input sw-select',
                    value: editing.model || '',
                    onChange: (event) => patch({ model: event.target.value }),
                  },
                  h('option', { value: '' }, t('task.modelPick')),
                  ...(current?.models || []).map((item) => h('option', { value: item.id, key: item.id }, item.name)),
                ),
              ),
              h(
                'div',
                { className: 'sw-settings-row' },
                h('span', { className: 'sw-settings-label' }, t('catalog.temp')),
                h('input', {
                  className: 'sw-input sw-input-sm',
                  type: 'number',
                  step: '0.1',
                  min: '0',
                  max: '1.5',
                  value: editing.temperature,
                  onChange: (event) => patch({ temperature: Number(event.target.value) }),
                }),
                h('span', { className: 'sw-settings-label' }, t('catalog.maxTokens')),
                h('input', {
                  className: 'sw-input sw-input-sm',
                  type: 'number',
                  min: '200',
                  max: '8000',
                  value: editing.maxTokens,
                  onChange: (event) => patch({ maxTokens: Number(event.target.value) }),
                }),
              ),
              h(
                'div',
                { className: 'sw-settings-row sw-col' },
                h('span', { className: 'sw-settings-label' }, t('catalog.system')),
                h('textarea', {
                  className: 'sw-ta',
                  rows: 4,
                  value: editing.system || '',
                  onChange: (event) => patch({ system: event.target.value }),
                }),
              ),
              h(
                'div',
                { className: 'sw-settings-row sw-col' },
                h('span', { className: 'sw-settings-label' }, t('catalog.prompt')),
                h('textarea', {
                  className: 'sw-ta',
                  rows: 10,
                  value: editing.prompt || '',
                  onChange: (event) => patch({ prompt: event.target.value }),
                }),
                h(
                  'div',
                  { className: 'sw-var-list' },
                  ...(props.promptVariables || []).map((variable) =>
                    h(
                      'button',
                      {
                        key: variable,
                        type: 'button',
                        className: 'sw-var',
                        onClick: () => patch({ prompt: `${editing.prompt || ''}${editing.prompt ? ' ' : ''}${variable}` }),
                      },
                      variable,
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'sw-hint' },
                  `${t('catalog.promptData')}：${promptBlocksOf(`${editing.system || ''}\n${editing.prompt || ''}`).map(blockName).join('、') || '—'}`,
                ),
              ),
            )
          }

          const outputEditor = () =>
            h(
              'div',
              {},
              h(
                'div',
                { className: 'sw-settings-row' },
                h('span', { className: 'sw-settings-label' }, t('catalog.format')),
                h(
                  'select',
                  {
                    className: 'sw-input sw-select',
                    value: editing.format,
                    onChange: (event) => patch({ format: event.target.value }),
                  },
                  h('option', { value: 'markdown' }, 'Markdown'),
                  h('option', { value: 'html' }, 'HTML'),
                  h('option', { value: 'text' }, t('catalog.text')),
                ),
              ),
              kind === 'output' && taskTypeList().length
                ? h(
                    'div',
                    { className: 'sw-settings-row sw-col' },
                    h(
                      'span',
                      { className: 'sw-settings-label', title: t('catalog.taskTypesHint') },
                      t('catalog.taskTypes'),
                    ),
                    h(
                      'div',
                      { className: 'sw-chips' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: `sw-chip sw-chip-pick`,
                          'data-active': (editing.taskTypes || []).length ? 'false' : 'true',
                          onClick: () => patch({ taskTypes: [] }),
                        },
                        t('catalog.taskTypesAll'),
                      ),
                      ...taskTypeList().map((type) =>
                        h(
                          'button',
                          {
                            type: 'button',
                            key: type.id,
                            className: `sw-chip sw-chip-pick`,
                            'data-active': (editing.taskTypes || []).includes(type.id) ? 'true' : 'false',
                            onClick: () => {
                              const list = editing.taskTypes || []
                              patch({
                                taskTypes: list.includes(type.id)
                                  ? list.filter((id) => id !== type.id)
                                  : [...list, type.id],
                              })
                            },
                          },
                          type.label || type.id,
                        ),
                      ),
                    ),
                  )
                : null,
              h(
                'div',
                { className: 'sw-settings-row sw-col' },
                h('span', { className: 'sw-settings-label' }, t('catalog.sections')),
                h(
                  'div',
                  { className: 'sw-checks' },
                  ...sections.map((section) =>
                    h(
                      'label',
                      { className: 'sw-check', key: section.id },
                      h('input', {
                        type: 'checkbox',
                        checked: (editing.sections || []).includes(section.id),
                        onChange: (event) => {
                          const list = editing.sections || []
                          patch({ sections: event.target.checked ? [...list, section.id] : list.filter((id) => id !== section.id) })
                        },
                      }),
                      section.name,
                    ),
                  ),
                ),
              ),
            )

          const editor = () =>
            editing
              ? h(
                  'div',
                  { className: 'sw-catalog-editor' },
                  h(
                    'div',
                    { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('catalog.name')),
                    h('input', {
                      className: 'sw-input',
                      value: editing.name,
                      placeholder: t('catalog.name'),
                      onChange: (event) => patch({ name: event.target.value }),
                    }),
                  ),
                  h(
                    'div',
                    { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('catalog.desc')),
                    h('input', {
                      className: 'sw-input',
                      value: editing.description || '',
                      placeholder: t('catalog.desc'),
                      onChange: (event) => patch({ description: event.target.value }),
                    }),
                  ),
                  kind === 'rules' ? rulesEditor() : kind === 'agents' ? agentEditor() : outputEditor(),
                  error ? h('div', { className: 'sw-error' }, error) : null,
                  note ? h('div', { className: 'sw-note' }, note) : null,
                  h(
                    'div',
                    { className: 'sw-import-foot' },
                    h('button', { type: 'button', className: 'sw-btn primary', disabled: busy, onClick: save }, busy ? t('catalog.saving') : t('catalog.save')),
                    h('button', { type: 'button', className: 'sw-btn', disabled: busy, onClick: runTest }, kind === 'output' ? t('catalog.preview') : t('catalog.test')),
                    editing.id
                      ? h(
                          'button',
                          {
                            type: 'button',
                            className: 'sw-btn',
                            onClick: () => setConfirmId(confirmId === editing.id ? '' : editing.id),
                          },
                          t('catalog.delete'),
                        )
                      : null,
                    h('button', { type: 'button', className: 'sw-btn', onClick: () => setEditing(null) }, t('catalog.cancel')),
                  ),
                  confirmId && editing.id === confirmId
                    ? h(
                        'div',
                        { className: 'sw-error' },
                        t('catalog.confirmDelete'),
                        h('button', { type: 'button', className: 'sw-btn', onClick: () => remove(editing.id) }, t('catalog.confirm')),
                      )
                    : null,
                )
              : null

          const testView = () => {
            if (!test) return null
            if (test.preview) {
              return h(
                'div',
                { className: 'sw-card' },
                h('div', { className: 'sw-card-title' }, t('catalog.preview')),
                h('pre', { className: 'sw-run-pre' }, test.preview.output || ''),
              )
            }
            if (test.text) {
              return h('div', { className: 'sw-card' }, h('div', { className: 'sw-card-title' }, t('catalog.testResult')), h('pre', { className: 'sw-run-pre' }, test.text))
            }
            return h(
              'div',
              { className: 'sw-card' },
              h('div', { className: 'sw-card-title' }, t('catalog.testResult')),
              h(
                'div',
                { className: 'sw-hint' },
                `${t('catalog.stocks')} ${test.stocks ?? test.summary?.stocks ?? 0}`,
              ),
              ...(test.triggers || []).slice(0, 8).map((line, index) => h('div', { className: 'sw-hint', key: index }, `• ${line}`)),
              ...(test.signals || []).slice(0, 8).map((signal, index) => h('div', { className: 'sw-hint', key: `s${index}` }, `• ${signal.title}`)),
            )
          }

          return h(
            'div',
            { className: 'sw-catalog' },
            h(
              'div',
              { className: 'sw-catalog-head' },
              h('div', { className: 'sw-catalog-title' }, spec.title),
              h('button', { type: 'button', className: 'sw-btn', onClick: () => setGenOpen(!genOpen) }, t('catalog.aiGen')),
              h('button', { type: 'button', className: 'sw-btn primary', onClick: startNew }, `+ ${t('catalog.new')}`),
            ),
            genOpen
              ? h(
                  'div',
                  { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('catalog.aiGen')),
                  h('div', { className: 'sw-hint' }, t('catalog.aiHint')),
                  h('textarea', {
                    className: 'sw-ta',
                    rows: 3,
                    value: genPrompt,
                    placeholder: t('catalog.aiPlaceholder'),
                    onChange: (event) => setGenPrompt(event.target.value),
                  }),
                  h(
                    'div',
                    { className: 'sw-import-foot' },
                    h('button', { type: 'button', className: 'sw-btn primary', disabled: genBusy, onClick: generate }, genBusy ? t('catalog.generating') : t('catalog.generate')),
                    h('button', { type: 'button', className: 'sw-btn', onClick: () => setGenOpen(false) }, t('catalog.cancel')),
                  ),
                )
              : null,
            h(
              'div',
              { className: 'sw-catalog-body' },
              h(
                'div',
                { className: 'sw-catalog-list' },
                items.length
                  ? items.map((item) =>
                      h(
                        'button',
                        {
                          type: 'button',
                          key: item.id,
                          className: 'sw-catalog-item',
                          'data-active': editing && editing.id === item.id ? 'true' : 'false',
                          onClick: () => startEdit(item),
                        },
                        h('span', { className: 'sw-catalog-name' }, item.name),
                        item.builtin ? h('span', { className: 'sw-badge' }, t('catalog.builtin')) : null,
                        h('span', { className: 'sw-catalog-sub' }, item.description || item.id),
                      ),
                    )
                  : h('div', { className: 'sw-hint' }, t('catalog.empty')),
              ),
              h('div', { className: 'sw-catalog-main' }, editor(), testView()),
            ),
          )
        }

    function BacktestPanel(props) {
      const t = props.t
      const ruleSets = props.ruleSets || []
      const [strategies, setStrategies] = useState([])
      const [defaults, setDefaults] = useState(null)
      const [strategyId, setStrategyId] = useState('')
      const [params, setParams] = useState({})
      const [settings, setSettings] = useState(null)
      const [days, setDays] = useState(250)
      const [ruleSetId, setRuleSetId] = useState('')
      const [runs, setRuns] = useState([])
      const [bars, setBars] = useState(null)
      const [result, setResult] = useState(null)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      const strategy = strategies.find((item) => item.id === strategyId) || strategies[0] || null

      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            const [config, history, barStatus] = await Promise.all([
              api('/backtest/strategies'),
              api('/backtest/runs'),
              api('/bars/status'),
            ])
            if (!alive) return
            const list = config.strategies || []
            setStrategies(list)
            setDefaults(config.defaults || null)
            setSettings(config.defaults || null)
            setRuns(history.runs || [])
            setBars(barStatus || null)
            if (list.length) {
              setStrategyId(list[0].id)
              const init = {}
              for (const def of list[0].params || []) init[def.key] = def.default
              setParams(init)
            }
            if (ruleSets.length) setRuleSetId(ruleSets[0].id)
          } catch (err) {
            if (alive) setError(err.message || String(err))
          }
        })()
        return () => {
          alive = false
        }
      }, [])

      function pickStrategy(id) {
        setStrategyId(id)
        const next = strategies.find((item) => item.id === id)
        const init = {}
        for (const def of (next && next.params) || []) init[def.key] = def.default
        setParams(init)
      }

      function patchParam(key, value) {
        setParams((prev) => ({ ...prev, [key]: value }))
      }

      function patchSetting(key, value) {
        setSettings((prev) => ({ ...(prev || {}), [key]: value }))
      }

      async function syncBars() {
        setBusy('bars')
        setError('')
        setNotice('')
        try {
          const data = await api('/bars/sync', { force: true, limit: 520 })
          setBars(data.status || null)
          const results = data.results || []
          const ok = results.filter((item) => (item.bars || 0) > 0).length
          const totalBars = results.reduce((sum, item) => sum + (item.bars || 0), 0)
          setNotice(t('bt.syncDone') + '（' + ok + ' 只 · ' + totalBars + ' 根）')
        } catch (err) {
          setError(err.message || String(err))
        } finally {
          setBusy('')
        }
      }

      async function runBacktest() {
        if (!strategy) return
        setBusy('run')
        setError('')
        setNotice('')
        try {
          const data = await api('/backtest/run', {
            strategyId: strategy.id,
            params,
            settings,
            days: Number(days) || 250,
            ruleSetId,
          })
          setResult(data)
          const history = await api('/backtest/runs')
          setRuns(history.runs || [])
        } catch (err) {
          setError(err.message || String(err))
        } finally {
          setBusy('')
        }
      }

      async function openRun(id) {
        setBusy('load')
        setError('')
        try {
          const data = await api('/backtest/report?id=' + encodeURIComponent(id))
          setResult({ meta: data.meta, report: data.report })
        } catch (err) {
          setError(err.message || String(err))
        } finally {
          setBusy('')
        }
      }

      function fmtNum(value, digits) {
        const n = Number(value)
        if (!Number.isFinite(n)) return '—'
        return String(Number(n.toFixed(digits === undefined ? 2 : digits)))
      }

      function fmtPct(value) {
        const n = Number(value)
        if (!Number.isFinite(n)) return '—'
        return (n > 0 ? '+' : '') + n.toFixed(2) + '%'
      }

      function fmtAmount(value) {
        const n = Number(value)
        if (!Number.isFinite(n)) return '—'
        if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(2) + ' 亿'
        if (Math.abs(n) >= 1e4) return (n / 1e4).toFixed(2) + ' 万'
        return n.toFixed(2)
      }

      function metricCard(label, value, tone) {
        const cls = 'sw-bt-metric-value' + (tone === 'up' ? ' sw-up' : tone === 'down' ? ' sw-down' : '')
        return h(
          'div',
          { className: 'sw-bt-metric', key: label },
          h('span', { className: 'sw-bt-metric-label' }, label),
          h('span', { className: cls }, value),
        )
      }

      function metricCards(metrics) {
        if (!metrics) return null
        const band = (value) => {
          const n = Number(value)
          if (!Number.isFinite(n)) return ''
          return n > 0 ? 'up' : n < 0 ? 'down' : ''
        }
        return h(
          'div',
          { className: 'sw-bt-metrics' },
          metricCard(t('bt.totalReturn'), fmtPct(metrics.totalReturn), band(metrics.totalReturn)),
          metricCard(t('bt.annualizedReturn'), fmtPct(metrics.annualizedReturn), band(metrics.annualizedReturn)),
          metricCard(t('bt.benchmarkReturn'), fmtPct(metrics.benchmarkReturn), band(metrics.benchmarkReturn)),
          metricCard(t('bt.excessReturn'), fmtPct(metrics.excessReturn), band(metrics.excessReturn)),
          metricCard(t('bt.maxDrawdown'), fmtPct(metrics.maxDrawdown), 'down'),
          metricCard(t('bt.sharpe'), fmtNum(metrics.sharpe)),
          metricCard(t('bt.winRate'), fmtPct(metrics.winRate), band(metrics.winRate)),
          metricCard(t('bt.profitLossRatio'), fmtNum(metrics.profitLossRatio)),
          metricCard(t('bt.tradesCount'), String(metrics.trades == null ? 0 : metrics.trades)),
          metricCard(t('bt.avgPositions'), fmtNum(metrics.avgPositions)),
          metricCard(t('bt.exposure'), fmtPct(metrics.exposure)),
        )
      }

      function equityChart(report) {
        const points = (report && report.equity) || []
        if (points.length < 2) return null
        const width = 720
        const height = 180
        const pad = 8
        const base = Number(points[0].value) || 1
        const baseBench = Number(points[0].benchmark) || base
        const series = points.map((point) => [
          (Number(point.value) / base) * 100,
          Number(point.benchmark) > 0 ? (Number(point.benchmark) / baseBench) * 100 : 100,
        ])
        const all = series.flat()
        const min = Math.min(...all)
        const max = Math.max(...all)
        const span = max - min || 1
        const xAt = (i) => pad + (i / (points.length - 1)) * (width - pad * 2)
        const yAt = (v) => pad + (1 - (v - min) / span) * (height - pad * 2)
        const line = (idx) =>
          series.map((pair, i) => (i === 0 ? 'M' : 'L') + xAt(i).toFixed(1) + ',' + yAt(pair[idx]).toFixed(1)).join(' ')
        const last = series[series.length - 1]
        return h(
          'div',
          { className: 'sw-bt-card' },
          h('div', { className: 'sw-bt-title' }, t('bt.equity')),
          h(
            'div',
            { className: 'sw-bt-legend' },
            h('span', null, t('bt.strategyLine') + ' ' + fmtPct(last[0] - 100)),
            h('span', null, t('bt.benchmarkLine') + ' ' + fmtPct(last[1] - 100)),
          ),
          h(
            'svg',
            { className: 'sw-bt-chart', viewBox: '0 0 ' + width + ' ' + height, preserveAspectRatio: 'none', role: 'img' },
            h('path', { className: 'sw-bt-bench', d: line(1) }),
            h('path', { className: 'sw-bt-equity', d: line(0) }),
          ),
        )
      }

      function tradesTable(report) {
        const list =
          Array.isArray(report.trades) && report.trades.length
            ? report.trades.slice(-300).slice().reverse()
            : []
        return h(
          'div',
          { className: 'sw-bt-card' },
          h('div', { className: 'sw-bt-title' }, t('bt.trades')),
          list.length
            ? h(
                'div',
                { className: 'sw-bt-table-wrap' },
                h(
                  'table',
                  { className: 'sw-bt-table' },
                  h(
                    'thead',
                    null,
                    h(
                      'tr',
                      null,
                      ['date', 'code', 'side', 'price', 'shares', 'amount', 'fee', 'pnl'].map((key) =>
                        h('th', { key }, t('bt.col.' + key)),
                      ),
                    ),
                  ),
                  h(
                    'tbody',
                    null,
                    list.map((trade, index) =>
                      h(
                        'tr',
                        { key: trade.date + trade.code + trade.side + index },
                        h('td', null, trade.date),
                        h('td', null, trade.code + (trade.name ? ' ' + trade.name : '')),
                        h('td', null, trade.side === 'buy' ? t('bt.side.buy') : t('bt.side.sell')),
                        h('td', null, fmtNum(trade.price, 3)),
                        h('td', null, String(trade.shares)),
                        h('td', null, fmtAmount(trade.amount)),
                        h('td', null, fmtNum(trade.fee, 2)),
                        h('td', { className: toneOf(trade.pnl) }, trade.pnl == null ? '—' : fmtNum(trade.pnl, 2)),
                      ),
                    ),
                  ),
                ),
              )
            : h('div', { className: 'sw-empty' }, t('bt.tradesEmpty')),
        )
      }

      function numberInput(value, onChange, attrs) {
        return h('input', {
          className: 'sw-input',
          value: value === undefined || value === null ? '' : String(value),
          onChange: (event) => onChange(event.target.value === '' ? '' : Number(event.target.value)),
          ...attrs,
        })
      }

      const report = result && result.report ? result.report : null
      return h(
        'div',
        { className: 'sw-import sw-bt' },
        h(
          'div',
          { className: 'sw-bt-head' },
          h(
            'div',
            null,
            h('div', { className: 'sw-bt-title' }, t('bt.title')),
            h('div', { className: 'sw-bt-sub' }, t('bt.sub')),
          ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
            h(
              'span',
              { className: 'sw-bt-sub' },
              t('bt.barsStatus') + ' ' + (bars && Number.isFinite(Number(bars.count)) ? bars.count : '—'),
            ),
            h(
              'button',
              { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy === 'bars', onClick: syncBars },
              busy === 'bars' ? t('bt.syncing') : t('bt.sync'),
            ),
          ),
        ),
        notice ? h('div', { className: 'sw-notice' }, notice) : null,
        error ? h('div', { className: 'sw-error' }, error) : null,
        h(
          'div',
          { className: 'sw-bt-grid' },
          h(
            'div',
            { className: 'sw-bt-form' },
            h(
              'div',
              { className: 'sw-bt-card' },
              h('div', { className: 'sw-bt-title' }, t('bt.strategy')),
              h(
                'label',
                { className: 'sw-bt-field' },
                t('bt.strategy'),
                h(
                  'select',
                  {
                    className: 'sw-input',
                    value: strategyId,
                    onChange: (event) => pickStrategy(event.target.value),
                  },
                  strategies.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
                ),
              ),
              strategy && strategy.description ? h('div', { className: 'sw-bt-sub' }, strategy.description) : null,
              h(
                'div',
                { className: 'sw-bt-fields' },
                h(
                  'label',
                  { className: 'sw-bt-field' },
                  t('bt.days'),
                  h(
                    'select',
                    { className: 'sw-input', value: days, onChange: (event) => setDays(Number(event.target.value)) },
                    [60, 120, 250, 400].map((value) => h('option', { key: value, value }, String(value))),
                  ),
                ),
                strategy && strategy.id === 'rule-set'
                  ? h(
                      'label',
                      { className: 'sw-bt-field' },
                      t('bt.ruleSet'),
                      h(
                        'select',
                        { className: 'sw-input', value: ruleSetId, onChange: (event) => setRuleSetId(event.target.value) },
                        ruleSets.length
                          ? ruleSets.map((item) => h('option', { key: item.id, value: item.id }, item.name))
                          : h('option', { value: '' }, '—'),
                      ),
                    )
                  : null,
              ),
              strategy && (strategy.params || []).length
                ? h(
                    'div',
                    { className: 'sw-bt-fields' },
                    strategy.params.map((def) =>
                      h(
                        'label',
                        { className: 'sw-bt-field', key: def.key },
                        def.label,
                        numberInput(params[def.key], (value) => patchParam(def.key, value), {
                          type: 'number',
                          min: def.min,
                          max: def.max,
                          step: def.integer ? 1 : 0.5,
                        }),
                      ),
                    ),
                  )
                : null,
            ),
            settings
              ? h(
                  'div',
                  { className: 'sw-bt-card' },
                  h('div', { className: 'sw-bt-title' }, t('bt.cost')),
                  h(
                    'div',
                    { className: 'sw-bt-fields' },
                    [
                      ['initialCapital', 'bt.initialCapital', 1000],
                      ['maxPositions', 'bt.maxPositions', 1],
                      ['commissionPct', 'bt.commissionPct', 0.005],
                      ['minCommission', 'bt.minCommission', 1],
                      ['stampDutyPct', 'bt.stampDutyPct', 0.01],
                      ['slippagePct', 'bt.slippagePct', 0.01],
                      ['oosSplit', 'bt.oosSplit', 0.05],
                    ].map((item) =>
                      h(
                        'label',
                        { className: 'sw-bt-field', key: item[0] },
                        t(item[1]),
                        numberInput(
                          settings[item[0]],
                          (value) => patchSetting(item[0], value),
                          { type: 'number', min: 0, step: item[2] },
                        ),
                      ),
                    ),
                  ),
                )
              : null,
            h(
              'button',
              {
                className: 'sw-btn sw-btn-primary',
                type: 'button',
                disabled: Boolean(busy) || !strategy,
                onClick: runBacktest,
              },
              busy === 'run' ? t('bt.running') : t('bt.run'),
            ),
            h(
              'div',
              { className: 'sw-bt-card' },
              h('div', { className: 'sw-bt-title' }, t('bt.history')),
              runs.length
                ? runs.map((item) =>
                    h(
                      'button',
                      {
                        key: item.id,
                        type: 'button',
                        className: 'sw-bt-history-row',
                        onClick: () => openRun(item.id),
                      },
                      h(
                        'span',
                        null,
                        (item.strategyName || item.strategyId) + ' · ' +
                          (item.metrics && item.metrics.totalReturn != null
                            ? fmtPct(item.metrics.totalReturn)
                            : '—'),
                      ),
                      h('span', { className: 'sw-bt-sub' }, new Date(item.at).toLocaleString()),
                    ),
                  )
                : h('div', { className: 'sw-empty' }, t('bt.historyEmpty')),
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 } },
            report
              ? [
                  h(
                    'div',
                    { className: 'sw-bt-card', key: 'summary' },
                    h('div', { className: 'sw-bt-title' }, (report.strategy && report.strategy.name) || ''),
                    h(
                      'div',
                      { className: 'sw-bt-sub' },
                      t('bt.period') + ' ' + report.from + ' ~ ' + report.to + ' · ' + report.days + ' ' + t('bt.days') +
                        (report.benchmark && report.benchmark.name ? ' · ' + report.benchmark.name : ''),
                    ),
                    metricCards(report.metrics),
                  ),
                  report.oos
                    ? h(
                        'div',
                        { className: 'sw-bt-card', key: 'oos' },
                        h('div', { className: 'sw-bt-title' }, t('bt.oos') + ' · ' + t('bt.splitAt') + ' ' + report.oos.splitDate),
                        h('div', { className: 'sw-bt-sub' }, t('bt.oosIn')),
                        metricCards(report.oos.inSample),
                        h('div', { className: 'sw-bt-sub' }, t('bt.oosOut')),
                        metricCards(report.oos.outOfSample),
                      )
                    : null,
                  equityChart(report),
                  tradesTable(report),
                  (report.warnings || []).length
                    ? h(
                        'div',
                        { className: 'sw-bt-card', key: 'warn' },
                        h('div', { className: 'sw-bt-title' }, t('bt.warnings')),
                        report.warnings.map((line, index) =>
                          h('div', { className: 'sw-bt-warn', key: index }, line),
                        ),
                      )
                    : null,
                  h(
                    'div',
                    { className: 'sw-bt-card', key: 'model' },
                    h('div', { className: 'sw-bt-title' }, t('bt.model')),
                    h(
                      'div',
                      { className: 'sw-bt-warn' },
                      report.model ? report.model.fees || '' : '',
                    ),
                    h(
                      'div',
                      { className: 'sw-bt-warn' },
                      report.model
                        ? [report.model.signal, report.model.entry, report.model.t1, report.model.limit]
                            .filter(Boolean)
                            .join(' · ')
                        : '',
                    ),
                  ),
                ]
              : h('div', { className: 'sw-bt-card' }, h('div', { className: 'sw-empty' }, t('bt.empty'))),
          ),
        ),
      )
    }

    function QualityPanel(props) {
  const t = props.t
  const [section, setSection] = useState('backtest')
  const [ruleSetId, setRuleSetId] = useState((props.ruleSets && props.ruleSets[0] && props.ruleSets[0].id) || '')
  const [days, setDays] = useState(120)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [backtest, setBacktest] = useState(null)
  const [compare, setCompare] = useState(null)
  const [promptStats, setPromptStats] = useState(null)
  const [ledger, setLedger] = useState(null)
  const [cost, setCost] = useState(null)
  const [budget, setBudget] = useState('')
  const [notice, setNotice] = useState('')

  const ruleSets = props.ruleSets || []
  const activeRuleSet = ruleSets.find((item) => item.id === ruleSetId) || ruleSets[0] || null

  async function runBacktest(mode) {
    setBusy(mode)
    setError('')
    try {
      if (mode === 'compare') {
        const data = await api(
          '/backtest/compare?ruleSetId=' + encodeURIComponent(ruleSetId) + '&days=' + days,
        )
        setCompare(data)
        setBacktest(data.backtest || null)
      } else {
        const data = await api('/backtest?ruleSetId=' + encodeURIComponent(ruleSetId) + '&days=' + days)
        setBacktest(data)
      }
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  async function loadPrompts() {
    setBusy('prompt')
    setError('')
    try {
      const data = await api('/report/prompt-stats?days=180')
      setPromptStats(data)
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  function promptTarget(version) {
    const agents = (version.agents && version.agents.length ? version.agents : []) || []
    const pick = agents.find((item) => item.preferred) || agents[0]
    if (!pick) return null
    return { id: pick.id, name: pick.name }
  }

  async function keepVersion(version) {
    const target = promptTarget(version)
    if (!target) return
    setBusy('keep:' + version.version)
    setError('')
    try {
      await api('/report/keep-prompt', {
        kind: 'agent',
        id: target.id,
        version: version.version,
      })
      setNotice(t('quality.kept').replace('{name}', target.name) + ' ' + version.label)
      await loadPrompts()
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  async function rollbackVersion(version) {
    const target = promptTarget(version)
    if (!target) return
    if (!window.confirm(t('quality.rollbackConfirm').replace('{name}', target.name).replace('{version}', version.label))) return
    setBusy('rollback:' + version.version)
    setError('')
    try {
      await api('/report/rollback-prompt', {
        kind: 'agent',
        id: target.id,
        version: version.version,
      })
      setNotice(t('quality.rolledBack').replace('{version}', version.label))
      await loadPrompts()
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  async function loadLedger(span) {
    setBusy('ledger')
    setError('')
    try {
      const data = await api('/ledger?days=' + (span || 90))
      setLedger(data)
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  async function exportLedger() {
    setError('')
    try {
      const base = typeof location === 'object' ? location.origin : ''
      const response = await fetch(base + '/stock-watch/api/ledger/export?days=90&format=csv', {
        headers: { 'x-stock-watch': '1' },
      })
      if (!response.ok) throw new Error('导出失败：HTTP ' + response.status)
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'stock-watch-ledger.csv'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      setNotice(t('quality.exported'))
    } catch (err) {
      setError(err.message || String(err))
    }
  }

  async function loadCost() {
    setBusy('cost')
    setError('')
    try {
      const data = await api('/llm/usage')
      setCost(data)
      setBudget(String(data.budget || ''))
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  async function saveBudget() {
    setBusy('budget')
    setError('')
    try {
      const value = Number(budget)
      if (!Number.isFinite(value) || value < 0) throw new Error(t('quality.budgetInvalid'))
      const data = await api('/llm/budget', { monthlyBudget: value })
      setCost(data)
      setNotice(t('quality.budgetSaved'))
    } catch (err) {
      setError(err.message || String(err))
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    if (section === 'prompt' && !promptStats) loadPrompts()
    if (section === 'ledger' && !ledger) loadLedger(90)
    if (section === 'cost' && !cost) loadCost()
  }, [section])

  function pctText(value, digits) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
    const num = Number(value)
    return (num > 0 ? '+' : '') + num.toFixed(digits === undefined ? 2 : digits) + '%'
  }

  function toneOfValue(value) {
    const num = Number(value)
    if (!Number.isFinite(num) || num === 0) return 'flat'
    return num > 0 ? 'up' : 'down'
  }

  function windowRows(stats) {
    const byWindow = (stats && stats.byWindow) || {}
    return [1, 3, 5, 10].map((window) => {
      const row = byWindow[window] || {}
      return { window, ...row }
    })
  }

  function tableRow(key, cells) {
    return h('div', { className: 'sw-table-row', key }, cells.map((cell, index) => h('span', { key: index }, cell)))
  }

  function renderBacktest() {
    const result = backtest
    const live = compare && compare.live
    const sample = compare && compare.outOfSample
    return h(
      'div',
      { className: 'sw-quality-card' },
      h(
        'div',
        { className: 'sw-quality-head' },
        h('div', null, h('div', { className: 'sw-quality-title' }, t('quality.backtest')),
          h('div', { className: 'sw-quality-sub' }, t('quality.backtestHint'))),
      ),
      h(
        'div',
        { className: 'sw-quality-controls' },
        h(
          'select',
          {
            className: 'sw-select',
            value: ruleSetId,
            onChange: (event) => setRuleSetId(event.target.value),
          },
          ruleSets.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
        ),
        h(
          'select',
          {
            className: 'sw-select',
            value: days,
            onChange: (event) => setDays(Number(event.target.value)),
          },
          [60, 120, 250].map((value) => h('option', { key: value, value }, t('quality.days').replace('{n}', String(value)))),
        ),
        h(
          'button',
          { className: 'sw-btn sw-btn-primary sw-btn-sm', disabled: Boolean(busy), onClick: () => runBacktest('run') },
          busy === 'run' ? t('quality.running') : t('quality.runBacktest'),
        ),
        h(
          'button',
          { className: 'sw-btn sw-btn-sm', disabled: Boolean(busy), onClick: () => runBacktest('compare') },
          busy === 'compare' ? t('quality.running') : t('quality.compare'),
        ),
      ),
      !result
        ? h('div', { className: 'sw-empty' }, t('quality.backtestEmpty'))
        : h(
            'div',
            { className: 'sw-quality-body' },
            h(
              'div',
              { className: 'sw-quality-meta' },
              t('quality.meta')
                .replace('{ruleSet}', result.ruleSetName || '')
                .replace('{version}', result.ruleSetVersion || '')
                .replace('{days}', String(result.days || 0))
                .replace('{events}', String(result.stats?.events || 0)),
            ),
            h(
              'div',
              { className: 'sw-stat-grid' },
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.totalReturn')),
                h('div', { className: 'sw-stat-value', 'data-tone': toneOfValue(result.stats?.strategy?.totalReturn) },
                  pctText(result.stats?.strategy?.totalReturn))),
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.maxDrawdown')),
                h('div', { className: 'sw-stat-value', 'data-tone': 'down' }, pctText(result.stats?.strategy?.maxDrawdown))),
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.volatility')),
                h('div', { className: 'sw-stat-value' }, pctText(result.stats?.strategy?.volatility))),
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.trades')),
                h('div', { className: 'sw-stat-value' }, String(result.stats?.strategy?.trades || 0))),
            ),
            h('div', { className: 'sw-sub-title' }, t('quality.byWindow')),
            h(
              'div',
              { className: 'sw-table' },
              h('div', { className: 'sw-table-row sw-table-head' }, h('span', null, t('quality.window')),
                h('span', null, t('quality.judged')), h('span', null, t('quality.hitRate')),
                h('span', null, t('quality.avgExcess'))),
              windowRows(result.stats).map((row) =>
                tableRow('w' + row.window, [
                  'T+' + row.window,
                  String(row.judged || 0),
                  row.rate === null || row.rate === undefined ? '—' : row.rate + '%',
                  pctText(row.avgExcess),
                ])),
            ),
            result.coverage && result.coverage.skipped && result.coverage.skipped.length
              ? h('div', { className: 'sw-note' },
                  t('quality.coverage').replace(
                    '{list}',
                    result.coverage.skipped.map((item) => item.label || item.kind).join('、'),
                  ))
              : null,
            live
              ? h(
                  'div',
                  { className: 'sw-quality-live' },
                  h('div', { className: 'sw-sub-title' }, t('quality.live')),
                  h('div', { className: 'sw-quality-meta' },
                    t('quality.liveMeta')
                      .replace('{runs}', String(live.runs || 0))
                      .replace('{judged}', String(live.judged || 0))
                      .replace('{rate}', live.windows && live.windows[1] && live.windows[1].rate !== null
                        ? String(live.windows[1].rate)
                        : '—')),
                )
              : null,
            sample
              ? h('div', { className: 'sw-quality-meta' },
                  t('quality.sampleMeta')
                    .replace('{batches}', String(sample.batches || 0))
                    .replace('{rate}', sample.windows && sample.windows[5] && sample.windows[5].rate !== null
                      ? String(sample.windows[5].rate)
                      : '—'))
              : null,
          ),
    )
  }

  function renderPrompt() {
    const versions = (promptStats && promptStats.versions) || []
    return h(
      'div',
      { className: 'sw-quality-card' },
      h(
        'div',
        { className: 'sw-quality-head' },
        h('div', null, h('div', { className: 'sw-quality-title' }, t('quality.prompt')),
          h('div', { className: 'sw-quality-sub' }, t('quality.promptHint'))),
        h('button', { className: 'sw-btn sw-btn-sm', disabled: Boolean(busy), onClick: loadPrompts },
          busy === 'prompt' ? t('quality.loading') : t('quality.reload')),
      ),
      !promptStats
        ? h('div', { className: 'sw-empty' }, t('quality.promptEmpty'))
        : versions.length === 0
          ? h('div', { className: 'sw-empty' }, t('quality.promptNoVersions'))
          : h(
              'div',
              { className: 'sw-table' },
              h('div', { className: 'sw-table-row sw-table-head' },
                h('span', null, t('quality.version')),
                h('span', null, t('quality.score')),
                h('span', null, t('quality.hitRate')),
                h('span', null, t('quality.avgExcess')),
                h('span', null, t('quality.runs')),
                h('span', null, t('quality.source')),
                h('span', null, t('quality.actions'))),
              versions.map((version) =>
                h('div', { className: 'sw-table-row', key: version.version },
                  h('span', { className: 'sw-mono' }, version.label),
                  h('span', null, version.score === null || version.score === undefined ? '—' : String(version.score)),
                  h('span', null, version.hitRate === null ? '—' : version.hitRate + '%'),
                  h('span', { 'data-tone': toneOfValue(version.avgExcess) }, pctText(version.avgExcess)),
                  h('span', null, String(version.runs || 0)),
                  h('span', null, (version.sources || []).join('、') || '—'),
                  h('span', { className: 'sw-quality-actions' },
                    h('button', {
                      className: 'sw-btn sw-btn-sm',
                      disabled: Boolean(busy),
                      onClick: () => keepVersion(version),
                    }, t('quality.keep')),
                    h('button', {
                      className: 'sw-btn sw-btn-sm',
                      disabled: Boolean(busy),
                      onClick: () => rollbackVersion(version),
                    }, t('quality.rollback'))))),
            ),
    )
  }

  function renderLedger() {
    const months = (ledger && ledger.months) || []
    const weeks = (ledger && ledger.weeks) || []
    return h(
      'div',
      { className: 'sw-quality-card' },
      h(
        'div',
        { className: 'sw-quality-head' },
        h('div', null, h('div', { className: 'sw-quality-title' }, t('quality.ledger')),
          h('div', { className: 'sw-quality-sub' }, t('quality.ledgerHint'))),
        h('div', { className: 'sw-quality-actions' },
          h('button', { className: 'sw-btn sw-btn-sm', onClick: () => loadLedger(90), disabled: Boolean(busy) },
            busy === 'ledger' ? t('quality.loading') : t('quality.reload')),
          h('button', { className: 'sw-btn sw-btn-sm', onClick: exportLedger }, t('quality.export'))),
      ),
      !ledger
        ? h('div', { className: 'sw-empty' }, t('quality.ledgerEmpty'))
        : h(
            React.Fragment,
            null,
            h('div', { className: 'sw-sub-title' }, t('quality.byMonth')),
            h('div', { className: 'sw-table' },
              h('div', { className: 'sw-table-row sw-table-head' },
                h('span', null, t('quality.bucket')), h('span', null, t('quality.runs')),
                h('span', null, t('quality.decisions')), h('span', null, t('quality.trades')),
                h('span', null, t('quality.turnover')), h('span', null, t('quality.pickRate'))),
              months.map((row) => tableRow(row.key, [
                row.label,
                String(row.runs || 0),
                String(row.decisions || 0),
                String(row.trades || 0),
                row.turnover ? row.turnover.toFixed(0) : '0',
                row.pickHitRate === null ? '—' : row.pickHitRate + '%',
              ]))),
            weeks.length
              ? h(React.Fragment, null,
                  h('div', { className: 'sw-sub-title' }, t('quality.byWeek')),
                  h('div', { className: 'sw-table' },
                    h('div', { className: 'sw-table-row sw-table-head' },
                      h('span', null, t('quality.bucket')), h('span', null, t('quality.runs')),
                      h('span', null, t('quality.decisions')), h('span', null, t('quality.trades')),
                      h('span', null, t('quality.turnover')), h('span', null, t('quality.pickRate'))),
                    weeks.slice(0, 8).map((row) => tableRow('w' + row.key, [
                      row.label,
                      String(row.runs || 0),
                      String(row.decisions || 0),
                      String(row.trades || 0),
                      row.turnover ? row.turnover.toFixed(0) : '0',
                      row.pickHitRate === null ? '—' : row.pickHitRate + '%',
                    ]))))
              : null,
          ),
    )
  }

  function renderCost() {
    const usage = cost
    return h(
      'div',
      { className: 'sw-quality-card' },
      h(
        'div',
        { className: 'sw-quality-head' },
        h('div', null, h('div', { className: 'sw-quality-title' }, t('quality.cost')),
          h('div', { className: 'sw-quality-sub' }, t('quality.costHint'))),
        h('button', { className: 'sw-btn sw-btn-sm', disabled: Boolean(busy), onClick: loadCost },
          busy === 'cost' ? t('quality.loading') : t('quality.reload')),
      ),
      !usage
        ? h('div', { className: 'sw-empty' }, t('quality.costEmpty'))
        : h(
            React.Fragment,
            null,
            h('div', { className: 'sw-stat-grid' },
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.monthCalls')),
                h('div', { className: 'sw-stat-value' }, String(usage.calls || 0))),
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.monthTokens')),
                h('div', { className: 'sw-stat-value' }, ((usage.inputTokens || 0) + (usage.outputTokens || 0)).toLocaleString())),
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.monthCost')),
                h('div', { className: 'sw-stat-value', 'data-tone': usage.exceeded ? 'down' : 'flat' },
                  '¥' + (usage.cost || 0).toFixed(2))),
              h('div', { className: 'sw-stat-card' }, h('div', { className: 'sw-stat-label' }, t('quality.monthBudget')),
                h('div', { className: 'sw-stat-value' },
                  usage.budget ? '¥' + usage.budget.toFixed(2) : t('quality.noBudget'))),
            ),
            h('div', { className: 'sw-quality-controls' },
              h('span', { className: 'sw-settings-label' }, t('quality.budgetLabel')),
              h('input', {
                className: 'sw-input sw-input-sm',
                type: 'number',
                min: 0,
                value: budget,
                onChange: (event) => setBudget(event.target.value),
              }),
              h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', disabled: Boolean(busy), onClick: saveBudget },
                busy === 'budget' ? t('quality.saving') : t('quality.saveBudget')),
              usage.exceeded ? h('span', { className: 'sw-badge', 'data-tone': 'down' }, t('quality.overBudget')) : null,
            ),
            (usage.byModel || []).length
              ? h(React.Fragment, null,
                  h('div', { className: 'sw-sub-title' }, t('quality.byModel')),
                  h('div', { className: 'sw-table' },
                    h('div', { className: 'sw-table-row sw-table-head' },
                      h('span', null, t('quality.model')), h('span', null, t('quality.calls')),
                      h('span', null, t('quality.inputTokens')), h('span', null, t('quality.outputTokens')),
                      h('span', null, t('quality.cost'))),
                    usage.byModel.map((row) => tableRow(row.model + row.provider, [
                      (row.model || row.provider) + '',
                      String(row.calls || 0),
                      String(row.inputTokens || 0),
                      String(row.outputTokens || 0),
                      '¥' + (row.cost || 0).toFixed(2),
                    ]))))
              : h('div', { className: 'sw-empty' }, t('quality.costNoCalls')),
            (usage.recent || []).length
              ? h(React.Fragment, null,
                  h('div', { className: 'sw-sub-title' }, t('quality.recentCalls')),
                  h('div', { className: 'sw-table' },
                    usage.recent.slice(0, 8).map((entry) =>
                      h('div', { className: 'sw-table-row', key: entry.at },
                        h('span', null, new Date(entry.at).toLocaleTimeString()),
                        h('span', null, (entry.model || entry.provider || '') + ''),
                        h('span', null, entry.ok ? t('quality.callOk') : t('quality.callFailed')),
                        h('span', null, String((entry.inputTokens || 0) + (entry.outputTokens || 0))),
                        h('span', null, entry.cost === null ? '—' : '¥' + entry.cost.toFixed(3))))))
              : null,
          ),
    )
  }

  return h(
    'div',
    { className: 'sw-import sw-quality' },
    h(
      'div',
      { className: 'sw-tabs' },
      [
        ['backtest', 'quality.tab.backtest'],
        ['prompt', 'quality.tab.prompt'],
        ['ledger', 'quality.tab.ledger'],
        ['cost', 'quality.tab.cost'],
      ].map(([id, key]) =>
        h('button', {
          key: id,
          className: 'sw-tab',
          'data-active': section === id,
          onClick: () => setSection(id),
        }, t(key))),
    ),
    error ? h('div', { className: 'sw-note' }, error) : null,
    notice ? h('div', { className: 'sw-note' }, notice) : null,
    section === 'backtest' ? renderBacktest() : null,
    section === 'prompt' ? renderPrompt() : null,
    section === 'ledger' ? renderLedger() : null,
    section === 'cost' ? renderCost() : null,
  )
}

        /* ------------------------------------------------------------------ */
        /* Virtual traders                                                     */
        /* ------------------------------------------------------------------ */

        const numText = (value, digits = 2) => {
          const n = Number(value)
          return Number.isFinite(n) ? n.toFixed(digits) : '—'
        }
        const timeText = (ts) => (ts ? new Date(ts).toLocaleString() : t('trader.never'))

        function TraderPanel(props) {
          useLocaleTick()
          const traders = props.traders || []
          const idsKey = traders.map((item) => item.id).join(',')
          const [selectedId, setSelectedId] = useState('')
          const [detail, setDetail] = useState(null)
          const [detailBusy, setDetailBusy] = useState(false)
          const [busy, setBusy] = useState('')
          const [error, setError] = useState('')
          const [notice, setNotice] = useState('')
          const [editor, setEditor] = useState(null)
          const [models, setModels] = useState({ providers: [], default: null, available: true })
          const [modelsNote, setModelsNote] = useState('')
          const [section, setSection] = useState('overview')
          const [runId, setRunId] = useState('')
          const [confirmDelete, setConfirmDelete] = useState('')
          const [confirmReset, setConfirmReset] = useState('')
          const [orderDraft, setOrderDraft] = useState({ code: '', side: 'buy', trigger: 'lte', price: '', qty: '', reason: '' })
          const [orderError, setOrderError] = useState('')

          const selected = traders.find((item) => item.id === selectedId) || null
          const selectedSig = selected
            ? [selected.id, selected.updatedAt, selected.lastRunAt, selected.runCount, selected.tradeCount, selected.lastStatus].join('|')
            : ''

          const tx = (key, vars) => {
            let text = t(key)
            if (vars) for (const name of Object.keys(vars)) text = text.split(`{${name}}`).join(String(vars[name]))
            return text
          }
          const signed = (value, suffix = '%') => {
            const n = Number(value)
            if (!Number.isFinite(n)) return '—'
            return `${n > 0 ? '+' : ''}${n.toFixed(2)}${suffix}`
          }
          const msText = (ms) => {
            const n = Number(ms)
            if (!Number.isFinite(n)) return '—'
            return n >= 1000 ? `${(n / 1000).toFixed(1)}s` : `${Math.round(n)}ms`
          }
          const modelLabel = (trader) => {
            const provider = trader.provider || ''
            const model = trader.model || ''
            if (!provider && !model) return t('trader.noModel')
            return [provider, model].filter(Boolean).join(' / ')
          }
          const marketLabels = (list) => (Array.isArray(list) ? list : []).map((id) => t(`trader.market.${id}`)).join(' · ')
          const marketOptions = ['main', 'gem', 'star']
          const sideText = (side) => t(side === 'sell' ? 'trader.order.sell' : 'trader.order.buy')

          const flash = (text) => {
            setError('')
            setNotice(text)
            window.setTimeout(() => {
              setNotice((cur) => (cur === text ? '' : cur))
            }, 3500)
          }

          const loadDetail = useCallback(async () => {
            if (!selectedId) {
              setDetail(null)
              return
            }
            setDetailBusy(true)
            try {
              const data = await api(`/traders/detail?id=${encodeURIComponent(selectedId)}`)
              setDetail(data)
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setDetailBusy(false)
            }
          }, [selectedId])

          useEffect(() => {
            if (!traders.length) {
              setSelectedId('')
              return
            }
            if (!traders.some((item) => item.id === selectedId)) setSelectedId(traders[0].id)
          }, [idsKey, selectedId])

          useEffect(() => {
            loadDetail()
          }, [selectedId, selectedSig, loadDetail])

          const loadModels = useCallback(async (force) => {
            try {
              const data = await api(`/llm/models${force ? '?force=1' : ''}`)
              setModels({
                providers: Array.isArray(data && data.providers) ? data.providers : [],
                default: (data && data.default) || null,
                available: !data || data.available !== false,
              })
              setModelsNote(data && data.available === false ? data.error || t('trader.modelUnavailable') : '')
            } catch (err) {
              setModelsNote(err && err.message ? err.message : String(err))
            }
          }, [])

          useEffect(() => {
            loadModels(false)
          }, [loadModels])

          const syncParent = async (data, reload) => {
            if (data && props.onChanged) props.onChanged(data)
            if (reload && props.onReload) {
              try {
                await props.onReload()
              } catch (err) {
                /* the poll will pick up the authoritative state anyway */
              }
            }
          }

          const runNow = async () => {
            if (!selectedId || busy) return
            setBusy('run')
            setError('')
            setNotice(t('trader.runningBusy'))
            try {
              const data = await api('/traders/run', { id: selectedId })
              await syncParent(data, true)
              const run = (data && data.run) || null
              if (run) {
                setRunId(run.id)
                setSection('runs')
                if (run.ok === false) setError(run.error || t('trader.runFailed'))
                else setNotice(t('trader.runDone'))
              } else {
                setNotice(t('trader.runDone'))
              }
              await loadDetail()
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
              await syncParent(null, true)
              await loadDetail()
            } finally {
              setBusy('')
            }
          }

          const toggleTrader = async () => {
            if (!selectedId || busy) return
            setBusy('toggle')
            try {
              const data = await api('/traders/toggle', { id: selectedId, enabled: !(selected && selected.enabled !== false) })
              await syncParent(data, false)
              flash(t('trader.saved'))
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const doDelete = async () => {
            if (!confirmDelete) return
            setBusy('delete')
            try {
              const data = await api('/traders/delete', { id: confirmDelete })
              setConfirmDelete('')
              setDetail(null)
              setSelectedId('')
              await syncParent(data, false)
              flash(t('trader.deleted'))
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const doReset = async () => {
            if (!confirmReset) return
            setBusy('reset')
            try {
              const data = await api('/traders/reset', { id: confirmReset })
              setConfirmReset('')
              setRunId('')
              await syncParent(data, false)
              await loadDetail()
              flash(t('trader.resetDone'))
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const saveOrder = async () => {
            if (!selectedId || busy) return
            setOrderError('')
            const qty = Number(orderDraft.qty)
            const price = Number(orderDraft.price)
            if (!/^\d{6}$/.test(String(orderDraft.code || '').trim())) {
              setOrderError(t('trader.order.codeInvalid'))
              return
            }
            if (!(price > 0)) {
              setOrderError(t('trader.order.priceInvalid'))
              return
            }
            if (!(qty > 0) || qty % 100 !== 0) {
              setOrderError(t('trader.order.qtyInvalid'))
              return
            }
            setBusy('order')
            try {
              const data = await api('/traders/order/save', {
                traderId: selectedId,
                order: {
                  code: String(orderDraft.code || '').trim(),
                  side: orderDraft.side,
                  trigger: orderDraft.trigger,
                  price,
                  qty,
                  reason: String(orderDraft.reason || '').trim(),
                },
              })
              setOrderDraft({ code: '', side: 'buy', trigger: 'lte', price: '', qty: '', reason: '' })
              await syncParent(data, true)
              await loadDetail()
              flash(t('trader.saved'))
            } catch (err) {
              setOrderError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const cancelOrder = async (orderId) => {
            if (!selectedId || busy) return
            setBusy(`cancel:${orderId}`)
            try {
              const data = await api('/traders/order/cancel', { traderId: selectedId, orderId })
              await syncParent(data, true)
              await loadDetail()
              flash(t('trader.saved'))
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const openEditor = (trader) => {
            setError('')
            setNotice('')
            const base = trader || {}
            setEditor({
              id: base.id || '',
              name: base.name || '',
              enabled: base.enabled !== false,
              provider: base.provider || '',
              model: base.model || '',
              prompt: base.prompt || '',
              principles: base.principles || '',
              initialCapital: Number(base.initialCapital) || 100000,
              intervalMin: Number(base.intervalMin) || 15,
              markets: Array.isArray(base.markets) && base.markets.length ? base.markets.slice() : marketOptions.slice(),
              maxPositions: Number(base.maxPositions) || 3,
              positionPct: Number(base.positionPct) || 30,
              pickLimit: Number(base.pickLimit) || 8,
              existing: Boolean(base.id),
              lockedCapital: Boolean(base.id) && (Number(base.tradeCount) > 0 || (Array.isArray(base.positions) && base.positions.length > 0)),
            })
            if (models.available && !models.providers.length) loadModels(false)
          }

          const patchEditor = (patch) => setEditor((cur) => ({ ...cur, ...patch }))

          const saveEditor = async () => {
            if (!editor || busy) return
            if (!String(editor.name || '').trim()) {
              setError(t('trader.nameRequired'))
              return
            }
            setBusy('save')
            setError('')
            try {
              const trader = {
                id: editor.id || undefined,
                name: String(editor.name || '').trim(),
                enabled: editor.enabled !== false,
                provider: editor.provider || '',
                model: editor.model || '',
                prompt: editor.prompt || '',
                initialCapital: Number(editor.initialCapital) || 100000,
                intervalMin: Number(editor.intervalMin) || 15,
                markets: editor.markets,
                maxPositions: Number(editor.maxPositions) || 3,
                positionPct: Number(editor.positionPct) || 30,
                pickLimit: Number(editor.pickLimit) || 8,
              }
              if (editor.principles !== '' || editor.existing) trader.principles = editor.principles || ''
              if (!editor.existing && !trader.principles) delete trader.principles
              const data = await api('/traders/save', { trader })
              const saved = data && data.trader
              setEditor(null)
              if (saved && saved.id) {
                setSelectedId(saved.id)
                setSection('overview')
              }
              await syncParent(data, false)
              flash(t('trader.saved'))
              await loadDetail()
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const providerModels = () => {
            if (!editor) return []
            const preferred = editor.provider || (models.default && models.default.provider) || ''
            const provider = (models.providers || []).find((item) => item.id === preferred)
            if (!provider) return []
            return Array.isArray(provider.models) ? provider.models : []
          }

          const renderEditor = () => {
            if (!editor) return null
            const list = providerModels()
            const modelIds = list.map((item) => (typeof item === 'string' ? item : item.id))
            if (editor.model && !modelIds.includes(editor.model)) modelIds.push(editor.model)
            const currentProvider = editor.provider || (models.default && models.default.provider) || ''
            return h(
              ModalShell,
              { title: editor.existing ? t('trader.editorEdit') : t('trader.editorNew'), onClose: () => !busy && setEditor(null) },
              h(
                'div',
                { className: 'sw-trader-editor' },
                error ? h('div', { className: 'sw-inline-error' }, error) : null,
                h('div', { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('trader.name')),
                  h('input', {
                    className: 'sw-input',
                    value: editor.name,
                    placeholder: t('trader.namePh'),
                    maxLength: 40,
                    onChange: (event) => patchEditor({ name: event.target.value }),
                  }),
                  h('label', { className: 'sw-trader-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: editor.enabled !== false,
                      onChange: (event) => patchEditor({ enabled: event.target.checked }),
                    }),
                    t('trader.enabledField'),
                  ),
                ),
                h('div', { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('trader.model')),
                  modelsNote ? h('div', { className: 'sw-hint' }, modelsNote) : null,
                  h('div', { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('trader.provider')),
                    h('select', {
                      className: 'sw-input sw-select',
                      value: editor.provider || '',
                      onChange: (event) => {
                        const provider = event.target.value
                        const providerEntry = (models.providers || []).find((item) => item.id === provider)
                        const first = providerEntry && Array.isArray(providerEntry.models) && providerEntry.models[0]
                        const firstId = first ? (typeof first === 'string' ? first : first.id) : ''
                        patchEditor({ provider, model: provider ? firstId : '' })
                      },
                    },
                      h('option', { value: '' }, t('trader.noModel')),
                      ...(models.providers || []).map((item) => h('option', { value: item.id, key: item.id }, item.name || item.id)),
                    ),
                  ),
                  h('div', { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('trader.model')),
                    h('select', {
                      className: 'sw-input sw-select',
                      value: editor.model || '',
                      onChange: (event) => patchEditor({ model: event.target.value }),
                    },
                      h('option', { value: '' }, t('trader.modelDefault')),
                      ...modelIds.map((id) => h('option', { value: id, key: id }, id)),
                    ),
                    h('div', { className: 'sw-hint' }, currentProvider || '—'),
                  ),
                  h('div', { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('trader.prompt')),
                    h('textarea', {
                      className: 'sw-input sw-trader-textarea',
                      rows: 3,
                      value: editor.prompt,
                      placeholder: t('trader.promptPh'),
                      onChange: (event) => patchEditor({ prompt: event.target.value }),
                    }),
                  ),
                ),
                h('div', { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('trader.principles')),
                  h('textarea', {
                    className: 'sw-input sw-trader-textarea',
                    rows: 5,
                    value: editor.principles,
                    placeholder: t('trader.principlesDefaultPh'),
                    onChange: (event) => patchEditor({ principles: event.target.value }),
                  }),
                  h('div', { className: 'sw-hint' }, t('trader.principlesHint')),
                ),
                h('div', { className: 'sw-card' },
                  h('div', { className: 'sw-card-title' }, t('trader.initialCapital')),
                  h('input', {
                    className: 'sw-input',
                    type: 'number',
                    min: 10000,
                    step: 10000,
                    value: editor.initialCapital,
                    disabled: editor.lockedCapital,
                    onChange: (event) => patchEditor({ initialCapital: Number(event.target.value) || 0 }),
                  }),
                  editor.lockedCapital ? h('div', { className: 'sw-hint' }, t('trader.capitalLocked')) : null,
                  h('div', { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('trader.intervalMin')),
                    h('input', {
                      className: 'sw-input',
                      type: 'number',
                      min: 1,
                      max: 240,
                      value: editor.intervalMin,
                      onChange: (event) => patchEditor({ intervalMin: Number(event.target.value) || 1 }),
                    }),
                    h('div', { className: 'sw-hint' }, t('trader.intervalHint')),
                  ),
                  h('div', { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('trader.marketLabel')),
                    h('div', { className: 'sw-trader-market-row' },
                      ...marketOptions.map((id) => h('label', { className: 'sw-trader-check', key: id },
                        h('input', {
                          type: 'checkbox',
                          checked: editor.markets.includes(id),
                          onChange: (event) => {
                            const next = event.target.checked
                              ? [...editor.markets, id].filter((item, index, arr) => arr.indexOf(item) === index)
                              : editor.markets.filter((item) => item !== id)
                            patchEditor({ markets: next })
                          },
                        }),
                        t(`trader.market.${id}`),
                      )),
                    ),
                    h('div', { className: 'sw-hint' }, t('trader.marketsHint')),
                  ),
                  h('div', { className: 'sw-trader-num-row' },
                    h('div', { className: 'sw-settings-row' },
                      h('span', { className: 'sw-settings-label' }, t('trader.maxPositions')),
                      h('input', {
                        className: 'sw-input',
                        type: 'number',
                        min: 1,
                        max: 20,
                        value: editor.maxPositions,
                        onChange: (event) => patchEditor({ maxPositions: Number(event.target.value) || 1 }),
                      }),
                    ),
                    h('div', { className: 'sw-settings-row' },
                      h('span', { className: 'sw-settings-label' }, t('trader.positionPct')),
                      h('input', {
                        className: 'sw-input',
                        type: 'number',
                        min: 5,
                        max: 100,
                        value: editor.positionPct,
                        onChange: (event) => patchEditor({ positionPct: Number(event.target.value) || 5 }),
                      }),
                    ),
                    h('div', { className: 'sw-settings-row' },
                      h('span', { className: 'sw-settings-label' }, t('trader.pickLimit')),
                      h('input', {
                        className: 'sw-input',
                        type: 'number',
                        min: 2,
                        max: 20,
                        value: editor.pickLimit,
                        onChange: (event) => patchEditor({ pickLimit: Number(event.target.value) || 2 }),
                      }),
                    ),
                  ),
                ),
                h('div', { className: 'sw-trader-editor-actions' },
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => setEditor(null) }, t('trader.cancel')),
                  h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy === 'save', onClick: saveEditor }, busy === 'save' ? t('trader.saving') : t('trader.save')),
                ),
              ),
            )
          }

          const renderList = () =>
            h(
              'div',
              { className: 'sw-trader-side' },
              h(
                'div',
                { className: 'sw-trader-side-head' },
                h('div', { className: 'sw-trader-side-title' }, t('trader.title'), h('span', { className: 'sw-trader-count' }, String(traders.length))),
                h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', onClick: () => openEditor(null) }, `+ ${t('trader.new')}`),
              ),
              traders.length
                ? h(
                    'div',
                    { className: 'sw-trader-list' },
                    ...traders.map((trader) => {
                      const stats = trader.stats || {}
                      const active = trader.id === selectedId
                      return h(
                        'button',
                        {
                          key: trader.id,
                          type: 'button',
                          className: `sw-trader-card${active ? ' sw-trader-card-active' : ''}`,
                          onClick: () => {
                            setSelectedId(trader.id)
                            setRunId('')
                            setSection('overview')
                            setError('')
                            setNotice('')
                          },
                        },
                        h(
                          'div',
                          { className: 'sw-trader-card-top' },
                          h('span', { className: 'sw-trader-name' }, trader.name),
                          h('span', { className: `sw-pill ${trader.enabled !== false ? 'sw-pill-up' : ''}` }, trader.enabled !== false ? t('trader.enabled') : t('trader.paused')),
                        ),
                        h('div', { className: 'sw-trader-card-sub' }, `${modelLabel(trader)} · ${tx('trader.autoEvery', { n: trader.intervalMin })}`),
                        h('div', { className: 'sw-trader-card-sub' }, marketLabels(trader.markets)),
                        h(
                          'div',
                          { className: 'sw-trader-card-stats' },
                          h('span', { className: toneOf(stats.returnPct) }, signed(stats.returnPct)),
                          h('span', { className: 'sw-trader-card-muted' }, tx('trader.positionsCount', { n: Number(trader.positionCount || 0) })),
                          h('span', { className: 'sw-trader-card-muted' }, tx('trader.ordersCount', { n: Number(trader.openOrders ? trader.openOrders.length : 0) })),
                        ),
                      )
                    }),
                  )
                : h(
                    'div',
                    { className: 'sw-trader-empty' },
                    h('div', { className: 'sw-trader-empty-title' }, t('trader.empty')),
                    h('div', { className: 'sw-hint' }, t('trader.emptyHint')),
                  ),
            )

          const statCard = (label, value, cls) =>
            h('div', { className: 'sw-stat sw-trader-stat' },
              h('span', { className: 'sw-trader-stat-label' }, label),
              h('span', { className: `sw-trader-stat-value ${cls || ''}` }, value),
            )

          const renderOverview = (info) => {
            const stats = info.stats || {}
            const points = Array.isArray(info.equity) ? info.equity : []
            return h(
              'div',
              { className: 'sw-trader-section' },
              h(
                'div',
                { className: 'sw-trader-stats' },
                statCard(t('trader.stats.equity'), numText(stats.equity), toneOf(stats.returnPct)),
                statCard(t('trader.stats.return'), signed(stats.returnPct), toneOf(stats.returnPct)),
                statCard(t('trader.stats.realized'), signed(stats.realizedPnl, ''), toneOf(stats.realizedPnl)),
                statCard(t('trader.stats.unrealized'), signed(stats.unrealizedPnl, ''), toneOf(stats.unrealizedPnl)),
                statCard(t('trader.stats.winRate'), stats.winRate === null || stats.winRate === undefined ? '—' : `${stats.winRate}%`),
                statCard(t('trader.stats.drawdown'), `${numText(stats.maxDrawdownPct)}%`),
                statCard(t('trader.stats.trades'), String(Number(stats.tradeCount) || 0)),
                statCard(t('trader.stats.fees'), numText(stats.feesTotal)),
                statCard(t('trader.stats.cash'), numText(stats.cash)),
                statCard(t('trader.stats.positions'), `${Number(stats.positionCount) || 0}/${Number(info.maxPositions) || 0}`),
                statCard(t('trader.stats.orders'), String((info.orders || []).filter((order) => order.status === 'open').length)),
              ),
              h('div', { className: 'sw-card' },
                h('div', { className: 'sw-card-title' }, t('trader.equityChart')),
                h(TraderChart, { points, initial: Number(info.initialCapital) || 0 }),
              ),
              h('div', { className: 'sw-card' },
                h('div', { className: 'sw-card-title' }, t('trader.principlesCurrent')),
                h('pre', { className: 'sw-trader-pre' }, info.principles || '—'),
              ),
            )
          }

          const renderPositions = (info) => {
            const positions = Array.isArray(info.positions) ? info.positions : []
            if (!positions.length) return h('div', { className: 'sw-trader-sectionline' }, t('trader.positionsEmpty'))
            const today = info.dayBuys && info.dayBuys.date ? info.dayBuys.qty || {} : {}
            return h(
              'div',
              { className: 'sw-trader-table-wrap' },
              h('table', { className: 'sw-trader-table' },
                h('thead', {}, h('tr', {},
                  h('th', {}, t('trader.pos.name')),
                  h('th', {}, t('trader.pos.qty')),
                  h('th', {}, t('trader.pos.avgCost')),
                  h('th', {}, t('trader.pos.price')),
                  h('th', {}, t('trader.pos.value')),
                  h('th', {}, t('trader.pos.pnl')),
                )),
                h('tbody', {}, ...positions.map((position) => h('tr', { key: position.code },
                  h('td', {}, h('div', { className: 'sw-trader-cell-main' }, position.name || position.code), h('div', { className: 'sw-trader-cell-sub' }, position.code)),
                  h('td', {}, `${position.qty}${Number(today[position.code] || 0) > 0 ? ` ${t('trader.pos.today')}` : ''}`),
                  h('td', {}, numText(position.avgCost, 3)),
                  h('td', {}, numText(position.price, 3)),
                  h('td', {}, numText(position.marketValue)),
                  h('td', { className: toneOf(position.pnl) }, `${signed(position.pnl, '')} (${signed(position.pnlPct)})`),
                ))),
              ),
            )
          }

          const renderOrders = (info) => {
            const orders = Array.isArray(info.orders) ? info.orders : []
            return h(
              'div',
              { className: 'sw-trader-section' },
              h('div', { className: 'sw-hint' }, t('trader.ordersHint')),
              h('div', { className: 'sw-trader-order-form' },
                h('input', { className: 'sw-input sw-input-sm', value: orderDraft.code, placeholder: t('trader.order.code'), maxLength: 6, onChange: (event) => setOrderDraft((cur) => ({ ...cur, code: event.target.value })) }),
                h('select', { className: 'sw-input sw-input-sm sw-select', value: orderDraft.side, onChange: (event) => setOrderDraft((cur) => ({ ...cur, side: event.target.value })) },
                  h('option', { value: 'buy' }, t('trader.order.buy')),
                  h('option', { value: 'sell' }, t('trader.order.sell')),
                ),
                h('select', { className: 'sw-input sw-input-sm sw-select', value: orderDraft.trigger, onChange: (event) => setOrderDraft((cur) => ({ ...cur, trigger: event.target.value })) },
                  h('option', { value: 'lte' }, t('trader.order.lte')),
                  h('option', { value: 'gte' }, t('trader.order.gte')),
                ),
                h('input', { className: 'sw-input sw-input-sm', type: 'number', min: 0, step: 0.01, value: orderDraft.price, placeholder: t('trader.order.price'), onChange: (event) => setOrderDraft((cur) => ({ ...cur, price: event.target.value })) }),
                h('input', { className: 'sw-input sw-input-sm', type: 'number', min: 100, step: 100, value: orderDraft.qty, placeholder: t('trader.order.qty'), onChange: (event) => setOrderDraft((cur) => ({ ...cur, qty: event.target.value })) }),
                h('input', { className: 'sw-input sw-input-sm sw-trader-order-note', value: orderDraft.reason, placeholder: t('trader.order.reason'), onChange: (event) => setOrderDraft((cur) => ({ ...cur, reason: event.target.value })) }),
                h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: Boolean(busy), onClick: saveOrder }, t('trader.order.add')),
              ),
              orderError ? h('div', { className: 'sw-inline-error' }, orderError) : null,
              orders.length
                ? h('div', { className: 'sw-trader-table-wrap' },
                    h('table', { className: 'sw-trader-table' },
                      h('thead', {}, h('tr', {},
                        h('th', {}, t('trader.order.side')),
                        h('th', {}, t('trader.pos.name')),
                        h('th', {}, t('trader.order.trigger')),
                        h('th', {}, t('trader.order.price')),
                        h('th', {}, t('trader.order.qty')),
                        h('th', {}, t('trader.order.status.label')),
                        h('th', {}, ''),
                      )),
                      h('tbody', {}, ...orders.map((order) => h('tr', { key: order.id, className: order.status === 'open' ? '' : 'sw-trader-row-dim' },
                        h('td', { className: order.side === 'buy' ? 'sw-up' : 'sw-down' }, sideText(order.side)),
                        h('td', {}, h('div', { className: 'sw-trader-cell-main' }, order.name || order.code), h('div', { className: 'sw-trader-cell-sub' }, order.code)),
                        h('td', {}, order.trigger === 'gte' ? '≥' : '≤'),
                        h('td', {}, numText(order.price, 3)),
                        h('td', {}, String(order.qty)),
                        h('td', {}, t(`trader.order.status.${order.status || 'open'}`), order.error ? h('div', { className: 'sw-trader-cell-sub' }, order.error) : null),
                        h('td', {}, order.status === 'open'
                          ? h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => cancelOrder(order.id) }, t('trader.order.cancel'))
                          : null),
                      ))),
                    )
                  )
                : h('div', { className: 'sw-trader-sectionline' }, t('trader.ordersEmpty')),
            )
          }

          const renderTrades = (info) => {
            const trades = Array.isArray(info.trades) ? info.trades : []
            if (!trades.length) return h('div', { className: 'sw-trader-sectionline' }, t('trader.tradesEmpty'))
            return h(
              'div',
              { className: 'sw-trader-table-wrap' },
              h('table', { className: 'sw-trader-table' },
                h('thead', {}, h('tr', {},
                  h('th', {}, t('trader.trades.time')),
                  h('th', {}, t('trader.trades.side')),
                  h('th', {}, t('trader.pos.name')),
                  h('th', {}, t('trader.order.qty')),
                  h('th', {}, t('trader.trades.price')),
                  h('th', {}, t('trader.stats.fees')),
                  h('th', {}, t('trader.trades.pnl')),
                  h('th', {}, t('trader.trades.reason')),
                )),
                h('tbody', {}, ...trades.map((trade) => h('tr', { key: trade.id },
                  h('td', {}, timeText(trade.at)),
                  h('td', { className: trade.side === 'buy' ? 'sw-up' : 'sw-down' }, sideText(trade.side)),
                  h('td', {}, h('div', { className: 'sw-trader-cell-main' }, trade.name || trade.code), h('div', { className: 'sw-trader-cell-sub' }, trade.code)),
                  h('td', {}, String(trade.qty)),
                  h('td', {}, numText(trade.price, 3)),
                  h('td', {}, numText(trade.fee)),
                  h('td', { className: toneOf(trade.realizedPnl) }, trade.side === 'sell' ? signed(trade.realizedPnl, '') : '—'),
                  h('td', { className: 'sw-trader-reason' }, h('div', {}, trade.reason || '—'), h('div', { className: 'sw-trader-cell-sub' }, t(`trader.trades.source.${trade.source || 'llm'}`))),
                ))),
              ),
            )
          }

          const renderRuns = (info) => {
            const runs = Array.isArray(info.runs) ? info.runs : []
            if (!runs.length) return h('div', { className: 'sw-trader-sectionline' }, t('trader.runsEmpty'))
            const current = runs.find((run) => run.id === runId) || null
            return h(
              'div',
              { className: 'sw-trader-section' },
              h('div', { className: 'sw-trader-run-list' },
                ...runs.map((run) => {
                  const active = run.id === runId
                  return h(
                    'button',
                    {
                      key: run.id,
                      type: 'button',
                      className: `sw-trader-run-row${active ? ' sw-trader-run-row-active' : ''}`,
                      onClick: () => setRunId(active ? '' : run.id),
                    },
                    h('span', { className: `sw-pill ${run.ok === false ? 'sw-pill-down' : 'sw-pill-up'}` }, t(`trader.status.${run.ok === false ? 'error' : 'ok'}`)),
                    h('span', { className: 'sw-trader-run-time' }, timeText(run.at)),
                    h('span', { className: 'sw-trader-run-trigger' }, t(`trader.runs.trigger.${run.trigger === '手动触发' || run.trigger === 'manual' ? 'manual' : 'auto'}`)),
                    h('span', { className: 'sw-trader-run-ms' }, msText(run.ms)),
                    h('span', { className: 'sw-trader-run-summary' }, run.summary || run.error || '—'),
                  )
                }),
              ),
              current ? renderRunDetail(current) : null,
            )
          }

          const renderRunDetail = (run) => {
            const trades = Array.isArray(run.trades) ? run.trades : []
            const candidates = Array.isArray(run.candidates) ? run.candidates : []
            const rejected = Array.isArray(run.rejected) ? run.rejected : []
            const added = Array.isArray(run.ordersAdded) ? run.ordersAdded : []
            const warnings = Array.isArray(run.warnings) ? run.warnings : []
            return h(
              'div',
              { className: 'sw-trader-run-detail' },
              h('div', { className: 'sw-trader-run-meta' },
                h('span', {}, `${run.provider || ''}${run.provider && run.model ? ' / ' : ''}${run.model || ''}` || '—'),
                run.equityBefore !== null && run.equityBefore !== undefined
                  ? h('span', {}, `${t('trader.runs.equity')}：${numText(run.equityBefore)} → ${numText(run.equityAfter)}`)
                  : null,
              ),
              run.error ? h('div', { className: 'sw-inline-error' }, `${t('trader.runs.error')}：${run.error}`) : null,
              run.analysis ? h('div', { className: 'sw-trader-run-block' }, h('div', { className: 'sw-trader-run-label' }, t('trader.runs.analysis')), h('div', { className: 'sw-trader-run-text' }, run.analysis)) : null,
              trades.length
                ? h('div', { className: 'sw-trader-run-block' },
                    h('div', { className: 'sw-trader-run-label' }, t('trader.runs.trades')),
                    ...trades.map((trade) => h('div', { className: 'sw-trader-run-line', key: trade.id || `${trade.code}-${trade.side}` },
                      `${sideText(trade.side)} ${trade.name || ''}(${trade.code}) ${trade.qty} @ ${numText(trade.price, 3)} — ${trade.reason || '—'}`,
                    )),
                  )
                : null,
              rejected.length
                ? h('div', { className: 'sw-trader-run-block' },
                    h('div', { className: 'sw-trader-run-label' }, t('trader.runs.rejected')),
                    ...rejected.map((item, index) => h('div', { className: 'sw-trader-run-line sw-trader-run-warn', key: index },
                      `${sideText(item.side)} ${item.code} ${item.qty || ''} — ${item.reason || ''}`,
                    )),
                  )
                : null,
              added.length
                ? h('div', { className: 'sw-trader-run-block' },
                    h('div', { className: 'sw-trader-run-label' }, t('trader.runs.orders')),
                    ...added.map((order) => h('div', { className: 'sw-trader-run-line', key: order.id },
                      `${sideText(order.side)} ${order.name || order.code}(${order.code}) ${order.qty} ${order.trigger === 'gte' ? '≥' : '≤'} ${numText(order.price, 3)} — ${order.reason || '—'}`,
                    )),
                  )
                : null,
              candidates.length
                ? h('div', { className: 'sw-trader-run-block' },
                    h('div', { className: 'sw-trader-run-label' }, t('trader.runs.candidates')),
                    h('div', { className: 'sw-trader-chips' }, ...candidates.map((item) => h('span', { className: 'sw-trader-chip', key: item.code }, `${item.code} ${item.name || ''} ${signed(item.changePct)}`))),
                  )
                : null,
              warnings.length
                ? h('div', { className: 'sw-trader-run-block' },
                    h('div', { className: 'sw-trader-run-label' }, t('trader.runs.warnings')),
                    ...warnings.map((item, index) => h('div', { className: 'sw-trader-run-line sw-trader-run-warn', key: index }, String(item))),
                  )
                : null,
              run.output
                ? h('div', { className: 'sw-trader-run-block' }, h('div', { className: 'sw-trader-run-label' }, t('trader.runs.output')), h('pre', { className: 'sw-trader-pre' }, run.output))
                : null,
              run.prompt
                ? h('details', { className: 'sw-trader-run-block' }, h('summary', { className: 'sw-trader-run-label' }, t('trader.runs.prompt')), h('pre', { className: 'sw-trader-pre' }, run.prompt))
                : null,
            )
          }

          const renderPrinciples = (info) => {
            const history = Array.isArray(info.principlesHistory) ? info.principlesHistory : []
            return h(
              'div',
              { className: 'sw-trader-section' },
              h('div', { className: 'sw-card' },
                h('div', { className: 'sw-card-title' }, t('trader.principlesCurrent')),
                h('pre', { className: 'sw-trader-pre' }, info.principles || '—'),
              ),
              h('div', { className: 'sw-card' },
                h('div', { className: 'sw-card-title' }, t('trader.principlesHistory')),
                history.length
                  ? h('div', { className: 'sw-trader-principles-history' }, ...[...history].reverse().map((item, index) => h('div', { className: 'sw-trader-principle', key: `${item.at}-${index}` },
                    h('div', { className: 'sw-trader-cell-sub' }, `${timeText(item.at)} · ${item.reason || ''}`),
                    h('pre', { className: 'sw-trader-pre' }, item.text || ''),
                  )))
                  : h('div', { className: 'sw-hint' }, t('trader.principlesEmpty')),
              ),
            )
          }

          const renderDetail = () => {
            if (!selected) return h('div', { className: 'sw-trader-main sw-trader-main-empty' }, h('div', { className: 'sw-hint' }, t('trader.selectHint')))
            const info = detail || selected
            const sections = ['overview', 'positions', 'orders', 'trades', 'runs', 'principles']
            const enabled = selected.enabled !== false
            return h(
              'div',
              { className: 'sw-trader-main' },
              h(
                'div',
                { className: 'sw-trader-detail-head' },
                h(
                  'div',
                  { className: 'sw-trader-detail-titles' },
                  h('div', { className: 'sw-trader-detail-title' }, selected.name, h('span', { className: `sw-pill ${enabled ? 'sw-pill-up' : ''}` }, enabled ? t('trader.enabled') : t('trader.paused'))),
                  h('div', { className: 'sw-trader-detail-sub' }, `${modelLabel(selected)} · ${tx('trader.autoEvery', { n: selected.intervalMin })} · ${marketLabels(selected.markets)}`),
                  h('div', { className: 'sw-trader-detail-sub' }, `${t('trader.lastRunLabel')}：${timeText(selected.lastRunAt)} · ${enabled ? t('trader.noActive') : t('trader.paused')}`),
                ),
                h(
                  'div',
                  { className: 'sw-trader-detail-actions' },
                  h('button', { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: Boolean(busy), onClick: runNow }, busy === 'run' ? t('trader.running') : t('trader.run')),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => openEditor(selected) }, t('trader.edit')),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: toggleTrader }, enabled ? t('trader.disable') : t('trader.enable')),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => setConfirmReset(selected.id) }, t('trader.reset')),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => setConfirmDelete(selected.id) }, t('trader.delete')),
                ),
              ),
              error ? h('div', { className: 'sw-inline-error' }, error) : null,
              h(
                'div',
                { className: 'sw-trader-subtabs' },
                ...sections.map((id) => h('button', {
                  key: id,
                  type: 'button',
                  className: `sw-trader-subtab${section === id ? ' sw-trader-subtab-active' : ''}`,
                  onClick: () => setSection(id),
                }, t(`trader.section.${id}`))),
              ),
              info && info.stats
                ? (section === 'overview'
                    ? renderOverview(info)
                    : section === 'positions'
                      ? renderPositions(info)
                      : section === 'orders'
                        ? renderOrders(info)
                        : section === 'trades'
                          ? renderTrades(info)
                          : section === 'runs'
                            ? renderRuns(info)
                            : renderPrinciples(info))
                : h('div', { className: 'sw-trader-sectionline' }, detailBusy ? t('trader.loading') : '—'),
            )
          }

          return h(
            'div',
            { className: 'sw-trader' },
            notice ? h('div', { className: 'sw-toast', role: 'status' }, notice) : null,
            renderList(),
            renderDetail(),
            renderEditor(),
            confirmDelete
              ? h(ModalShell, { title: t('trader.delete'), onClose: () => !busy && setConfirmDelete('') },
                  h('div', { className: 'sw-trader-confirm' },
                    h('p', {}, tx('trader.confirmDelete', { name: (traders.find((item) => item.id === confirmDelete) || {}).name || '' })),
                    h('div', { className: 'sw-trader-editor-actions' },
                      h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => setConfirmDelete('') }, t('trader.cancel')),
                      h('button', { className: 'sw-btn sw-btn-sm sw-btn-danger', type: 'button', disabled: Boolean(busy), onClick: doDelete }, t('trader.delete')),
                    ),
                  ),
                )
              : null,
            confirmReset
              ? h(ModalShell, { title: t('trader.reset'), onClose: () => !busy && setConfirmReset('') },
                  h('div', { className: 'sw-trader-confirm' },
                    h('p', {}, t('trader.confirmReset')),
                    h('div', { className: 'sw-trader-editor-actions' },
                      h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: Boolean(busy), onClick: () => setConfirmReset('') }, t('trader.cancel')),
                      h('button', { className: 'sw-btn sw-btn-sm sw-btn-danger', type: 'button', disabled: Boolean(busy), onClick: doReset }, t('trader.confirm')),
                    ),
                  ),
                )
              : null,
          )
        }

        function TraderChart(props) {
          const points = Array.isArray(props.points) ? props.points : []
          const initial = Number(props.initial) || 0
          const W = 640
          const H = 150
          const P = 10
          const values = points.map((point) => Number(point.value)).filter((value) => Number.isFinite(value))
          if (!values.length) return h('div', { className: 'sw-hint sw-trader-chart-empty' }, t('trader.equityEmpty'))
          const baseValue = initial > 0 ? initial : values[0]
          const min = Math.min(...values, baseValue)
          const max = Math.max(...values, baseValue)
          const span = max - min || Math.max(Math.abs(max), 1) * 0.01 || 1
          const stepX = values.length > 1 ? (W - P * 2) / (values.length - 1) : 0
          const coords = values.map((value, index) => {
            const x = values.length > 1 ? P + index * stepX : W / 2
            const y = H - P - ((value - min) / span) * (H - P * 2)
            return { x, y, value }
          })
          const baseY = H - P - ((baseValue - min) / span) * (H - P * 2)
          const rising = values[values.length - 1] >= values[0]
          return h(
            'div',
            { className: 'sw-trader-chart-wrap' },
            h(
              'svg',
              { className: 'sw-trader-chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img' },
              h('line', { x1: P, y1: baseY.toFixed(1), x2: W - P, y2: baseY.toFixed(1), className: 'sw-trader-chart-base' }),
              coords.length > 1
                ? h('polyline', {
                    points: coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '),
                    className: `sw-trader-chart-line ${rising ? 'sw-trader-chart-up' : 'sw-trader-chart-down'}`,
                    fill: 'none',
                  })
                : null,
              h('circle', {
                cx: coords[coords.length - 1].x.toFixed(1),
                cy: coords[coords.length - 1].y.toFixed(1),
                r: 3,
                className: `sw-trader-chart-dot ${rising ? 'sw-trader-chart-up' : 'sw-trader-chart-down'}`,
              }),
            ),
            h('div', { className: 'sw-trader-chart-foot' },
              h('span', {}, points[0] ? timeText(points[0].at) : ''),
              h('span', {}, `${numText(Math.min(...values))} ~ ${numText(Math.max(...values))}`),
              h('span', {}, points[points.length - 1] ? timeText(points[points.length - 1].at) : ''),
            ),
          )
        }


    function TaskPanel(props) {
          // 模板带「适用任务」分类：空 = 通用，否则只在该任务类型下可选
          const templatesFor = (typeId) => {
            const all = props.outputTemplates || []
            const fits = all.filter((item) => {
              const list = Array.isArray(item.taskTypes) ? item.taskTypes : []
              return !list.length || list.includes(typeId)
            })
            return fits
          }

          const tasks = props.tasks || []
          const types = props.types || []
          const [draft, setDraft] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [result, setResult] = useState(null)
          const [confirmDelete, setConfirmDelete] = useState(null)
          const [sub, setSub] = useState('list')
          const [reportOpened, setReportOpened] = useState(false)
          const [reportFocus, setReportFocus] = useState('')
          const [reportTask, setReportTask] = useState('')
          const [reportSeq, setReportSeq] = useState(0)
          const openReportTab = (runId = '', focusTaskId = '') => {
            setReportFocus(runId || '')
            setReportTask(focusTaskId || '')
            setReportSeq((value) => value + 1)
            setReportOpened(true)
            setSub('report')
          }
          const [historyTaskId, setHistoryTaskId] = useState('')
          const [historyType, setHistoryType] = useState('')
          const [historyRuns, setHistoryRuns] = useState([])
          const [historyTotal, setHistoryTotal] = useState(0)
          const [historyBusy, setHistoryBusy] = useState(false)
          const [runDetail, setRunDetail] = useState(null)
          const [templates, setTemplates] = useState({ rules: [], prompts: [] })
          const [models, setModels] = useState({ providers: [], default: null, available: true })
          const [modelsNote, setModelsNote] = useState('')
          const [modelBusy, setModelBusy] = useState(false)
          const [saveTplOpen, setSaveTplOpen] = useState(false)
          const [tplName, setTplName] = useState('')
          const [tplNote, setTplNote] = useState('')

          const SCHEDULE_MODES = ['cron', 'interval', 'times']
          const DAY_SCOPES = ['all', 'weekday', 'trading']
          const DEFAULT_TIMES = '09:40,10:30,13:10,14:30,15:40'

          const CHANNEL_ORDER = ['dingtalk', 'wecom', 'feishu', 'bark', 'serverchan', 'pushplus', 'telegram', 'webhook']
          const pushSettings = props.push || {}
          const channelVerified = (id) => Boolean(id) && pushSettings.channels?.[id]?.verified === true
          const channelName = (id) => t(`push.channel.${id}`)
          const verifiedChannels = CHANNEL_ORDER.filter(channelVerified)
          const globalChannel = pushSettings.channel || ''
          const globalVerified = channelVerified(globalChannel)

          const statusLabel = (run) => t(`task.status.${run.status || (run.ok ? 'ok' : 'error')}`)
          const triggerLabel = (run) => {
            const trigger = String(run.trigger || '')
            if (trigger === '手动触发') return t('task.trigger.manual')
            if (trigger === '异动触发') return t('task.trigger.jump')
            if (trigger === 'quiet') return t('task.trigger.quiet')
            if (trigger.startsWith('关键时点')) return `${t('task.trigger.key')} ${trigger.slice(5)}`
            if (!trigger) return t('task.trigger.scheduled')
            return trigger
          }

          const typeOf = (id) => types.find((type) => type.id === id)
          const defaultsFor = (type) => {
            const params = {}
            for (const field of type?.params || []) if (field.default !== undefined) params[field.key] = field.default
            return params
          }
          const fmtTime = (ts) => (ts ? new Date(ts).toLocaleString() : t('task.never'))
          const splitTimes = (text) =>
            String(text || '')
              .split(/[\s,，;；]+/)
              .map((item) => item.trim())
              .filter((item) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(item))

          async function loadTemplates() {
            try {
              const data = await api('/templates')
              setTemplates({ rules: data.rules || [], prompts: data.prompts || [] })
            } catch (err) {
              /* templates are optional; the editor still works without them */
            }
          }

          async function loadModels(force) {
            setModelBusy(true)
            try {
              const data = await api(`/llm/models${force ? '?force=1' : ''}`)
              setModels({ providers: data.providers || [], default: data.default || null, available: data.available !== false })
              setModelsNote(data.available === false ? data.error || t('task.llmUnavailable') : '')
            } catch (err) {
              setModelsNote(err.message)
            } finally {
              setModelBusy(false)
            }
          }

          useEffect(() => {
            loadTemplates()
            loadModels(false)
          }, [])

          function scheduleOf(task) {
            const raw = task && task.schedule && typeof task.schedule === 'object' ? task.schedule : {}
            return {
              mode: SCHEDULE_MODES.includes(raw.mode) ? raw.mode : 'cron',
              cron: raw.cron || task?.cron || '0 9 * * 1-5',
              everyMin: Number(raw.everyMin) > 0 ? Number(raw.everyMin) : 10,
              from: raw.from || '09:00',
              to: raw.to || '16:00',
              times: Array.isArray(raw.times) && raw.times.length ? raw.times.slice() : splitTimes(DEFAULT_TIMES),
              days: DAY_SCOPES.includes(raw.days) ? raw.days : 'weekday',
            }
          }

          const COLLECT_DEFAULT = ['quotes', 'indices', 'breadth', 'market']
        const MULTI_PRESETS = {
          fast: { budgetTokens: 4000, timeoutMs: 45000 },
          balanced: { budgetTokens: 8000, timeoutMs: 90000 },
          deep: { budgetTokens: 16000, timeoutMs: 150000 },
        }
          const pipelineOf = (task) => {
            const raw = task && task.pipeline && typeof task.pipeline === 'object' ? task.pipeline : {}
            const analyze = raw.analyze || {}
            return {
              collect: {
                blocks: Array.isArray(raw.collect?.blocks) && raw.collect.blocks.length ? raw.collect.blocks.slice() : COLLECT_DEFAULT.slice(),
              },
              analyze: {
                mode: ['rule', 'agent', 'multi', 'both'].includes(analyze.mode) ? analyze.mode : 'rule',
                ruleSetId: analyze.ruleSetId || 'rs-intraday',
                agentId: analyze.agentId || 'agent-trader',
                multi: {
                  roles: Array.isArray(analyze.multi?.roles) && analyze.multi.roles.length ? analyze.multi.roles.slice() : ['technical', 'fundamental', 'sentiment', 'risk'],
                  budgetTokens: Number(analyze.multi?.budgetTokens) || 16000,
                  timeoutMs: Number(analyze.multi?.timeoutMs) || 150000,
                },
              },
              output: {
                templateId: raw.output?.templateId || 'ot-markdown',
                templates: {
                  panel: raw.output?.templates?.panel || '',
                  push: raw.output?.templates?.push || '',
                  file: raw.output?.templates?.file || '',
                  webhook: raw.output?.templates?.webhook || '',
                },
                html: raw.output?.html !== false,
              },
            }
          }

          const startNew = () => {
            const type = types.find((entry) => entry.id === 'flow') || types[0]
            if (!type) return
            setDraft({
              name: '',
              type: type.id,
              pipeline: pipelineOf(null),
              schedule: scheduleOf(null),
              timesText: DEFAULT_TIMES,
              params: defaultsFor(type),
              outputs: ['panel', 'push'],
              notifyChannel: '',
              provider: models.default?.provider || '',
              model: models.default?.model || '',
              promptTemplate: '',
              prompt: '',
              system: '',
              webhookUrl: '',
              enabled: true,
            })
            setResult(null)
            setError('')
            setTplNote('')
          }

          const startEdit = (task) => {
            const schedule = scheduleOf(task)
            setDraft({
              ...task,
              pipeline: pipelineOf(task),
              schedule,
              timesText: (schedule.times || []).join(','),
              params: { ...(task.params || {}) },
              outputs: (task.outputs || ['panel']).slice(),
              notifyChannel: task.notifyChannel || '',
              provider: task.provider || models.default?.provider || '',
              model: task.model || models.default?.model || '',
              promptTemplate: task.promptTemplate || '',
              prompt: task.prompt || '',
              system: task.system || '',
            })
            setResult(null)
            setError('')
            setTplNote('')
          }

          const patchDraft = (patch) => setDraft((current) => (current ? { ...current, ...patch } : current))
          const patchSchedule = (patch) =>
            setDraft((current) => (current ? { ...current, schedule: { ...current.schedule, ...patch } } : current))
          const patchParam = (key, value) =>
            setDraft((current) => (current ? { ...current, params: { ...current.params, [key]: value } } : current))
          const toggleOutput = (output, checked) =>
            setDraft((current) => {
              if (!current) return current
              const outputs = checked
                ? [...new Set([...(current.outputs || []), output])]
                : (current.outputs || []).filter((item) => item !== output)
              return { ...current, outputs }
            })

          const patchPipeline = (group, patch) =>
            setDraft((current) =>
              current ? { ...current, pipeline: { ...current.pipeline, [group]: { ...current.pipeline[group], ...patch } } } : current,
            )
          const toggleBlock = (id, checked) =>
            setDraft((current) => {
              if (!current) return current
              const blocks = checked
                ? [...new Set([...(current.pipeline.collect.blocks || []), id])]
                : (current.pipeline.collect.blocks || []).filter((item) => item !== id)
              return { ...current, pipeline: { ...current.pipeline, collect: { blocks } } }
            })

          const changeType = (id) => {
            const type = typeOf(id)
            if (!type) return
            patchDraft({ type: id, params: defaultsFor(type) })
          }

          const applyRuleTemplate = (id) => {
            const template = templates.rules.find((item) => item.id === id)
            if (!template) return
            const times = splitTimes(template.params?.times)
            setDraft((current) =>
              current
                ? {
                    ...current,
                    params: { ...current.params, ...(template.params || {}) },
                    timesText: times.length ? times.join(',') : current.timesText,
                    schedule: { ...current.schedule, times: times.length ? times : current.schedule.times },
                  }
                : current,
            )
          }

          const applyPromptTemplate = (id) => {
            const template = templates.prompts.find((item) => item.id === id)
            setDraft((current) =>
              current
                ? {
                    ...current,
                    promptTemplate: id,
                    prompt: template ? template.prompt : current.prompt,
                    system: template ? template.system : current.system,
                  }
                : current,
            )
            setSaveTplOpen(false)
            setTplNote('')
          }

          const savePromptTemplate = async () => {
            if (!draft) return
            if (!tplName.trim()) {
              setTplNote(t('task.tplNameRequired'))
              return
            }
            if (!draft.prompt.trim()) {
              setTplNote(t('task.promptRequired'))
              return
            }
            try {
              const next = await api('/templates/save', {
                key: 'prompts',
                template: {
                  name: tplName.trim(),
                  description: t('task.savedFromTask'),
                  system: draft.system,
                  prompt: draft.prompt,
                },
              })
              setTemplates({ rules: next.rules || [], prompts: next.prompts || [] })
              patchDraft({ promptTemplate: next.template?.id || draft.promptTemplate })
              setTplName('')
              setSaveTplOpen(false)
              setTplNote(t('task.tplSaved'))
            } catch (err) {
              setTplNote(err.message)
            }
          }

          const removeTemplate = async (id) => {
            try {
              const next = await api('/templates/delete', { key: 'prompts', id })
              setTemplates({ rules: next.rules || [], prompts: next.prompts || [] })
              if (draft?.promptTemplate === id) patchDraft({ promptTemplate: '' })
              setTplNote(t('task.tplDeleted'))
            } catch (err) {
              setTplNote(err.message)
            }
          }

          const save = async () => {
            if (!draft || busy) return
            setBusy(true)
            setError('')
            try {
              const times = splitTimes(draft.timesText)
              const schedule = { ...draft.schedule, times }
              if (schedule.mode === 'times' && times.length === 0) throw new Error(t('task.timesRequired'))
              if (schedule.mode === 'interval' && !(Number(schedule.everyMin) > 0)) throw new Error(t('task.everyRequired'))
              if (draft.notifyChannel && !channelVerified(draft.notifyChannel)) throw new Error(t('task.channelUnverified'))
              const payload = {
                ...draft,
                schedule,
                cron: schedule.cron,
                params: { ...draft.params },
              }
              if (payload.type === 'flow') payload.pipeline = draft.pipeline
              if (payload.type === 'intraday-watch' && schedule.mode === 'times') {
                payload.params.times = times.join(',')
              }
              delete payload.timesText
              const next = await api('/tasks/save', { task: payload })
              props.onChanged(next)
              setDraft(null)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const run = async (id) => {
            if (busy) return
            setBusy(true)
            setError('')
            setResult(null)
            try {
              const next = await api('/tasks/run', { id })
              props.onChanged(next)
              const outcome = next.taskResult
              if (outcome?.ok) setResult({ ...outcome.report, runId: outcome.run?.id })
              else setError(outcome?.error || t('task.runFail'))
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          // 选股类任务的产出在「选股 · 批次」里，不在盯盘报告中心
          const isPickRun = (run) =>
            Boolean(run) &&
            (run.type === 'pick-screen' ||
              run.type === 'pick-track' ||
              String(run.batchId || '') !== '' ||
              /^task-pick-/.test(String(run.taskId || '')))
          const isPickTask = (task) =>
            Boolean(task) &&
            (/^task-pick-/.test(String(task.id || '')) ||
              String(task.type || '') === 'pick-screen' ||
              String(task.type || '') === 'pick-track')

          const loadHistory = async () => {
            setHistoryBusy(true)
            setError('')
            try {
              const next = await api('/tasks/runs?limit=100')
              setHistoryRuns(next.runs || [])
              setHistoryTotal(Number(next.total) || (next.runs || []).length)
            } catch (err) {
              setError(err.message)
            } finally {
              setHistoryBusy(false)
            }
          }

          const openHistory = async (taskId = '') => {
            setSub('history')
            setHistoryTaskId(taskId)
            setHistoryType(taskId ? `task:${taskId}` : '')
            setRunDetail(null)
            await loadHistory()
          }

          const runTypeOf = (entry) => {
            if (!entry) return ''
            if (entry.type) return String(entry.type)
            const picked = tasks.find((task) => task.id === entry.taskId)
            return picked && picked.type ? String(picked.type) : ''
          }
          // 过滤值：'' = 全部；'task:<id>' = 某个任务
          const historyFiltered = !historyType
            ? historyRuns
            : historyRuns.filter((entry) => String(entry.taskId || '') === historyType.slice(5))

          const openRun = async (runId) => {
            try {
              const next = await api(`/tasks/run?id=${encodeURIComponent(runId)}`)
              if (next.run) setRunDetail(next.run)
            } catch (err) {
              setError(err.message)
            }
          }

          // 点运行记录的名字：选股类跳批次，其余跳到盯盘报告并选中这次运行
          const openRunById = (run) => {
            if (!run) return
            if (isPickRun(run) && props.onOpenPicks) {
              props.onOpenPicks(run.batchId || '')
              return
            }
            openReportTab(run.id || run.runId, run.taskId || '')
          }

          const toggleTask = async (task) => {
            try {
              const next = await api('/tasks/toggle', { id: task.id, enabled: !task.enabled })
              props.onChanged(next)
            } catch (err) {
              setError(err.message)
            }
          }

          const remove = async (id) => {
            setConfirmDelete(null)
            try {
              const next = await api('/tasks/delete', { id })
              props.onChanged(next)
            } catch (err) {
              setError(err.message)
            }
          }

          const renderField = (field) => {
            if (field.when && draft.params[field.when.key] !== field.when.equals) return null
            if (field.key === 'times' && draft.schedule.mode === 'times') return null
            const value = draft.params[field.key]
            if (field.type === 'boolean') {
              return h(
                'label',
                { className: 'sw-check', key: field.key },
                h('input', {
                  type: 'checkbox',
                  checked: value === true,
                  onChange: (event) => patchParam(field.key, event.target.checked),
                }),
                h('span', {}, field.label),
              )
            }
            if (field.type === 'multiselect') {
              const picked = Array.isArray(value) ? value : []
              return h(
                'div',
                { className: 'sw-settings-row', key: field.key },
                h('span', { className: 'sw-settings-label' }, field.label),
                h(
                  'div',
                  { className: 'sw-chips' },
                  ...(field.options || []).map((option) => {
                    const on = picked.includes(option.value)
                    return h(
                      'label',
                      {
                        key: option.value,
                        className: 'sw-chip sw-chip-pick',
                        'data-active': on ? 'true' : 'false',
                        style: { cursor: 'pointer' },
                      },
                      h('input', {
                        type: 'checkbox',
                        checked: on,
                        style: { marginRight: 2, verticalAlign: 'middle' },
                        onChange: () =>
                          patchParam(
                            field.key,
                            on ? picked.filter((item) => item !== option.value) : [...picked, option.value],
                          ),
                      }),
                      h('span', {}, option.label),
                    )
                  }),
                ),
                field.hint ? h('div', { className: 'sw-hint', style: { marginTop: 4 } }, field.hint) : null,
              )
            }
            if (field.type === 'select') {
              return h(
                'div',
                { className: 'sw-settings-row', key: field.key },
                h('span', { className: 'sw-settings-label' }, field.label),
                h(
                  'select',
                  {
                    className: 'sw-input sw-select',
                    value: value ?? '',
                    onChange: (event) => patchParam(field.key, event.target.value),
                  },
                  ...(field.options || []).map((option) =>
                    h('option', { value: option.value, key: option.value }, option.label),
                  ),
                ),
              )
            }
            return h(
              'div',
              { className: 'sw-settings-row', key: field.key },
              h('span', { className: 'sw-settings-label' }, field.label),
              h('input', {
                className: 'sw-input',
                type: field.type === 'number' ? 'number' : 'text',
                value: value ?? '',
                placeholder: field.placeholder || '',
                onChange: (event) =>
                  patchParam(field.key, field.type === 'number' ? Number(event.target.value) : event.target.value),
              }),
            )
          }


          const lbl = (text, hint) =>
            h(
              'span',
              { className: 'sw-settings-label', title: hint || undefined },
              text,
              hint ? h('span', { className: 'sw-label-q' }, 'ⓘ') : null,
            )

          const autoBlocks = () => {
            const deps = props.collectDeps || {}
            const promptMap = deps.prompts || {}
            const catalog = props.ruleCatalog || []
            const pipeline = draft.pipeline
            const mode = pipeline.analyze.mode
            const reasons = {}
            const add = (block, why) => {
              if (!block) return
              if (!reasons[block]) reasons[block] = []
              if (!reasons[block].includes(why)) reasons[block].push(why)
            }
            if (mode !== 'agent') {
              const ruleSet = (props.ruleSets || []).find((item) => item.id === pipeline.analyze.ruleSetId)
              for (const rule of ruleSet?.rules || []) {
                if (rule.enabled === false) continue
                const meta = catalog.find((item) => item.id === rule.kind)
                for (const block of rule.data ?? meta?.data ?? []) add(block, rule.name || rule.kind)
              }
            }
            if (mode !== 'rule') {
              const agent = (props.agents || []).find((item) => item.id === pipeline.analyze.agentId)
              const text = `${agent?.system || ''}\n${agent?.prompt || ''}`
              for (const [variable, list] of Object.entries(promptMap)) {
                if (!text.includes(variable)) continue
                for (const block of list) add(block, variable)
              }
            }
            for (const block of COLLECT_DEFAULT) add(block, t('task.baseData'))
            return reasons
          }

          const renderPipeline = () => {
            const ruleSets = props.ruleSets || []
            const agents = props.agents || []
            const outputTemplates = props.outputTemplates || []
            const blocks = props.collectBlocks || []
            const nameOf = Object.fromEntries(blocks.map((block) => [block.id, block.name]))
            const pipeline = draft.pipeline
            const mode = pipeline.analyze.mode
            const activeRuleSet = ruleSets.find((item) => item.id === pipeline.analyze.ruleSetId) || null
            const blockIds = pipeline.collect.blocks || []
            const auto = autoBlocks()
            const autoIds = Object.keys(auto)
            const added = autoIds.filter((id) => !blockIds.includes(id))
            return h(
              'div',
              { className: 'sw-card' },
              h('div', { className: 'sw-card-title', title: t('task.pipelineHint') }, t('task.pipeline')),
              h(
                'div',
                { className: 'sw-settings-row' },
                lbl(t('task.collect'), t('task.depsHint')),
                h(
                  'div',
                  { className: 'sw-checks' },
                  ...blocks.map((block) =>
                    h(
                      'label',
                      {
                        className: 'sw-check',
                        key: block.id,
                        title: auto[block.id] ? `${t('task.auto')}：${auto[block.id].join('、')}` : block.description,
                      },
                      h('input', {
                        type: 'checkbox',
                        checked: Boolean(auto[block.id]) || blockIds.includes(block.id),
                        disabled: Boolean(auto[block.id]),
                        onChange: (event) => toggleBlock(block.id, event.target.checked),
                      }),
                      block.name,
                      auto[block.id] ? h('span', { className: 'sw-auto-tag' }, t('task.auto')) : null,
                    ),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'sw-hint sw-deps-hint' },
                added.length
                  ? `${t('task.autoBlocks')}：${added.map((id) => nameOf[id] || id).join('、')}`
                  : t('task.depsHint'),
              ),
              h(
                'div',
                { className: 'sw-settings-row' },
                lbl(t('task.analyze'), t('task.analyzeHint')),
                seg(
                  ['rule', 'agent', 'both', 'multi'],
                  mode,
                  (next) => patchPipeline('analyze', { mode: next }),
                  (item) => t(`task.analyzeMode.${item}`),
                ),
              ),
              mode !== 'agent' && mode !== 'multi'
                ? h(
                    'div',
                    {},
                    h(
                      'div',
                      { className: 'sw-settings-row' },
                      h('span', { className: 'sw-settings-label' }, t('task.ruleSet')),
                      h(
                        'select',
                        {
                          className: 'sw-input sw-select',
                          value: pipeline.analyze.ruleSetId,
                          onChange: (event) => patchPipeline('analyze', { ruleSetId: event.target.value }),
                        },
                        ...ruleSets.map((item) =>
                          h('option', { value: item.id, key: item.id }, `${item.name}${item.builtin ? '' : ` · ${t('task.custom')}`}`),
                        ),
                      ),
                    ),
                    activeRuleSet
                      ? h(
                          'div',
                          { className: 'sw-hint sw-rule-set-hint' },
                          [activeRuleSet.description, (activeRuleSet.rules || []).map((item) => item.name || item.kind).join(' / ')]
                            .filter(Boolean)
                            .join(' · '),
                        )
                      : null,
                  )
                : null,
              mode === 'multi'
                ? h(
                    'div',
                    { className: 'sw-multi-box' },
                    h('div', { className: 'sw-settings-row' },
                      lbl(t('task.multiRoles'), t('task.multiRolesHint')),
                      h('div', { className: 'sw-checks' },
                        ...(props.multiRoles || []).map((role) => h('label', { className: 'sw-check', key: role.id, title: role.description },
                          h('input', {
                            type: 'checkbox',
                            checked: (pipeline.analyze.multi.roles || []).includes(role.id),
                            onChange: (event) => {
                              const list = (pipeline.analyze.multi.roles || []).slice()
                              const next = event.target.checked ? [...list, role.id] : list.filter((id) => id !== role.id)
                              patchPipeline('analyze', { multi: { ...pipeline.analyze.multi, roles: next } })
                            },
                          }), role.label))),
                    ),
                    h('div', { className: 'sw-settings-row sw-multi-depth' },
                      lbl(t('task.multiPreset'), t('task.multiPresetHint')),
                      h('div', { className: 'sw-multi-depth-control' },
                        seg(
                          ['fast', 'balanced', 'deep'],
                          Object.entries(MULTI_PRESETS).find(([, preset]) =>
                            preset.budgetTokens === pipeline.analyze.multi.budgetTokens && preset.timeoutMs === pipeline.analyze.multi.timeoutMs)?.[0] || 'custom',
                          (id) => patchPipeline('analyze', { multi: { ...pipeline.analyze.multi, ...MULTI_PRESETS[id] } }),
                          (id) => t(`task.multiPreset.${id}`),
                        ),
                        h('div', { className: 'sw-inline sw-multi-budget' },
                          h('input', { className: 'sw-input sw-input-sm', type: 'number', min: 800, max: 60000, step: 500,
                            value: pipeline.analyze.multi.budgetTokens,
                            onChange: (event) => patchPipeline('analyze', { multi: { ...pipeline.analyze.multi, budgetTokens: Number(event.target.value) || 16000 } }) }),
                          h('span', { className: 'sw-muted' }, t('task.tokens')),
                          h('input', { className: 'sw-input sw-input-sm', type: 'number', min: 8, max: 300, step: 5,
                            value: Math.round(pipeline.analyze.multi.timeoutMs / 1000),
                            onChange: (event) => patchPipeline('analyze', { multi: { ...pipeline.analyze.multi, timeoutMs: (Number(event.target.value) || 150) * 1000 } }) }),
                          h('span', { className: 'sw-muted' }, t('task.seconds')),
                        ),
                      ),
                    ),
                    h('div', { className: 'sw-hint' }, t('task.multiHint')),
                  )
                : null,
              mode === 'agent' || mode === 'both'
                ? h(
                    'div',
                    { className: 'sw-settings-row' },
                    h('span', { className: 'sw-settings-label' }, t('task.agent')),
                    h(
                      'select',
                      {
                        className: 'sw-input sw-select',
                        value: pipeline.analyze.agentId,
                        onChange: (event) => patchPipeline('analyze', { agentId: event.target.value }),
                      },
                      ...agents.map((item) =>
                        h('option', { value: item.id, key: item.id }, `${item.name}${item.builtin ? '' : ` · ${t('task.custom')}`}`),
                      ),
                    ),
                  )
                : null,
            )
          }

          const seg = (options, value, onPick, labelOf) =>
            h(
              'div',
              { className: 'sw-seg' },
              ...options.map((option) =>
                h(
                  'button',
                  {
                    key: option,
                    type: 'button',
                    className: 'sw-seg-btn',
                    'data-active': value === option ? 'true' : 'false',
                    onClick: () => onPick(option),
                  },
                  labelOf(option),
                ),
              ),
            )

          const llmType = draft && draft.type === 'llm-watch'
          const providerModels = draft ? (models.providers.find((item) => item.id === draft.provider)?.models || []) : []

          return h(
            'div',
            { className: 'sw-import' },
            error
              ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, error)
              : null,
            h(
              'div',
              { className: 'sw-pick-tabs' },
              ...[
                ['list', 'task.title'],
                ['rules', 'catalog.rules'],
                ['agents', 'tab.agents'],
                ['outputs', 'catalog.outputs'],
                ['report', 'report.title'],
                ['history', 'task.historyTitle'],
              ].map(([key, label]) =>
                h(
                  'button',
                  {
                    key,
                    type: 'button',
                    className: 'sw-pick-tab',
                    'data-active': sub === key ? 'true' : 'false',
                    onClick: () => {
                      if (key === 'report') setReportOpened(true)
                      if (key === 'history' && sub !== 'history') openHistory('')
                      setSub(key)
                    },
                  },
                  t(label),
                ),
              ),
            ),
            h(
              'div',
              { className: 'sw-report-slot', style: { display: sub === 'report' ? '' : 'none' } },
              reportOpened
                ? h(ReportSheet, {
                    inline: true,
                    runId: reportFocus,
                    focusRunId: reportFocus,
                    focusTaskId: reportTask,
                    focusSeq: reportSeq,
                    taskId: '',
                    onOpenPicks: props.onOpenPicks,
                  })
                : null,
            ),
            sub === 'rules' || sub === 'agents' || sub === 'outputs'
              ? h(CatalogPage, {
                  kind: sub === 'rules' ? 'rules' : sub === 'agents' ? 'agents' : 'output',
                  types: props.types || [],
                  items:
                    sub === 'rules'
                      ? props.ruleSets || []
                      : sub === 'agents'
                        ? props.agents || []
                        : props.outputTemplates || [],
                  ruleCatalog: props.ruleCatalog || [],
                  sectionCatalog: props.sectionCatalog || [],
                  promptVariables: props.promptVariables || [],
                  collectBlocks: props.collectBlocks || [],
                  collectDeps: props.collectDeps || {},
                  onReload: props.onReload,
                })
              : null,
            h(
              'div',
              {
                className: 'sw-task-body',
                style: { display: sub === 'list' || sub === 'history' ? '' : 'none' },
              },
              sub === 'list' && !draft
                ? h(
                    'div',
                    { className: 'sw-sheet-head' },
                    h(
                      'div',
                      { className: 'sw-sheet-title' },
                      h('b', {}, t('task.title')),
                      h('span', {}, t('task.hint')),
                    ),
                    h(
                      'div',
                      { className: 'sw-sheet-tools' },
                      h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: startNew }, t('task.new')),
                      props.onClose
                        ? h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: props.onClose }, '✕')
                        : null,
                    ),
                  )
                : null,
              sub === 'history'
                ? h(
                    'div',
                    { className: 'sw-sheet-head' },
                    h(
                      'div',
                      { className: 'sw-sheet-title' },
                      h('b', {}, t('task.historyTitle')),
                      h('span', {}, t('task.historyHint')),
                    ),
                    h(
                      'div',
                      { className: 'sw-sheet-tools' },
                      h(
                        'select',
                        {
                          className: 'sw-input sw-input-sm sw-select',
                          value: historyType,
                          onChange: (event) => {
                            setHistoryType(event.target.value)
                            setHistoryTaskId('')
                          },
                        },
                        h('option', { value: '' }, t('task.filterAll')),
                        ...tasks.map((task) =>
                          h('option', { key: task.id, value: `task:${task.id}` }, task.name || task.id),
                        ),
                      ),
                      h(
                        'span',
                        { className: 'sw-hint' },
                        `${historyFiltered.length} ${t('task.filterCount')} · ${t('task.filterTotal')} ${historyTotal}`,
                      ),
                      h(
                        'button',
                        {
                          className: 'sw-btn sw-btn-sm',
                          type: 'button',
                          disabled: historyBusy,
                          onClick: loadHistory,
                        },
                        historyBusy ? t('app.loading') : t('app.refresh'),
                      ),
                    ),
                  )
                : null,
              sub === 'history'
              ? h(
                  'div',
                  { className: 'sw-card sw-run-card' },
                  runDetail
                    ? h(
                        'div',
                        { className: 'sw-run-detail' },
                        h(
                          'div',
                          { className: 'sw-run-row', style: { cursor: 'default' } },
                          h(
                            'span',
                            { className: 'sw-run-status', 'data-status': runDetail.status || (runDetail.ok ? 'ok' : 'error') },
                            statusLabel(runDetail),
                          ),
                          h(
                            'div',
                            { className: 'sw-run-meta' },
                            h(
                              'button',
                              {
                                className: 'sw-run-title sw-run-link',
                                type: 'button',
                                title: t(isPickRun(runDetail) ? 'task.viewBatch' : 'task.viewReport'),
                                onClick: () => openRunById(runDetail),
                              },
                              runDetail.title || runDetail.taskName || t('task.runDetail'),
                            ),
                            h(
                              'div',
                              { className: 'sw-run-sub' },
                              `${fmtTime(runDetail.at)} · ${triggerLabel(runDetail)}${runDetail.ms ? ` · ${runDetail.ms}ms` : ''}${runDetail.summary ? ` · ${runDetail.summary}` : ''}`,
                            ),
                          ),
                          h(
                            'button',
                            { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: () => openRunById(runDetail) },
                            t(isPickRun(runDetail) ? 'task.viewBatch' : 'task.viewReport'),
                          ),
                          h(
                            'button',
                            { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: () => setRunDetail(null) },
                            t('task.back'),
                          ),
                        ),
                        h('div', { className: 'sw-settings-label', style: { marginTop: 10 } }, t('task.output')),
                        h('pre', { className: 'sw-run-pre' }, runDetail.output || runDetail.error || t('task.noReport')),
                      )
                    : historyBusy
                      ? h('div', { className: 'sw-hint' }, t('task.running'))
                      : historyRuns.length === 0 && !historyBusy
                        ? h('div', { className: 'sw-hint' }, t('task.historyEmpty'))
                        : historyFiltered.length === 0
                          ? h('div', { className: 'sw-empty' }, h('span', {}, t('task.filterEmpty')))
                          : historyFiltered.map((entry) =>
                            h(
                              'button',
                              { className: 'sw-run-row', type: 'button', key: entry.id, onClick: () => openRun(entry.id) },
                              h(
                                'span',
                                { className: 'sw-run-status', 'data-status': entry.status || (entry.ok ? 'ok' : 'error') },
                                statusLabel(entry),
                              ),
                              h(
                                'div',
                                { className: 'sw-run-meta' },
                                h(
                                  'span',
                                  {
                                    className: 'sw-run-title sw-run-link',
                                    role: 'link',
                                    title: t(isPickRun(entry) ? 'task.viewBatch' : 'task.viewReport'),
                                    onClick: (event) => {
                                      event.stopPropagation()
                                      openRunById(entry)
                                    },
                                  },
                                  `${entry.taskName || ''} · ${fmtTime(entry.at)}`,
                                ),
                                h(
                                  'div',
                                  { className: 'sw-run-sub' },
                                  `${triggerLabel(entry)}${entry.ms ? ` · ${entry.ms}ms` : ''}${entry.summary ? ` · ${entry.summary}` : ''}`,
                                ),
                              ),
                            ),
                          ),
                )
              : null,
            result
              ? h(
                  'div',
                  { className: 'sw-card' },
                  h(
                    'div',
                    { className: 'sw-card-title', style: { display: 'flex', justifyContent: 'space-between' } },
                    h('span', {}, result.title || t('task.result')),
                    result.runId
                      ? h(
                          'button',
                          {
                            className: 'sw-btn sw-btn-sm sw-btn-ghost',
                            type: 'button',
                            onClick: () => openRunById(result),
                          },
                          t(isPickRun(result) ? 'task.viewBatch' : 'report.open'),
                        )
                      : null,
                    h('button', { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: () => setResult(null) }, '✕'),
                  ),
                  h('div', { className: 'sw-hint', style: { marginBottom: 8 } }, result.summary || ''),
                  ...(result.sections || []).map((section, index) =>
                    h(
                      'div',
                      { key: index, style: { marginBottom: 10 } },
                      h('div', { className: 'sw-settings-label' }, section.heading),
                      ...(section.lines || []).map((line, lineIndex) =>
                        h('div', { className: 'sw-hint', key: lineIndex, style: { lineHeight: 1.6 } }, line),
                      ),
                    ),
                  ),
                  result.output && !(result.sections || []).length
                    ? h('pre', { className: 'sw-run-pre' }, result.output)
                    : null,
                )
              : null,
            sub === 'list'
              ? [
                  draft
                    ? h(
                        'div',
                        { className: 'sw-modal sw-task-overlay', role: 'dialog', 'aria-modal': 'true' },
                  h(
                    'div',
                    { className: 'sw-modal-card sw-task-modal' },
                    h(
                      'div',
                      { className: 'sw-modal-head' },
                      h(
                        'div',
                        { className: 'sw-modal-titles' },
                        h('strong', {}, draft.id ? t('task.editTitle') : t('task.newTitle')),
                        h('span', { className: 'sw-modal-sub' }, t('task.modalHint')),
                      ),
                      h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => setDraft(null) }, '✕'),
                    ),
                    h(
                      'div',
                      { className: 'sw-modal-body sw-task-body' },
                      h(
                        'div',
                        { className: 'sw-card' },
                        h('div', { className: 'sw-card-title' }, t('task.base')),
                    h(
                      'div',
                      { className: 'sw-settings-row' },
                      lbl(t('task.name'), t('task.nameHint')),
                      h('input', {
                        className: 'sw-input',
                        value: draft.name,
                        placeholder: t('task.name'),
                        onChange: (event) => patchDraft({ name: event.target.value }),
                      }),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'sw-card' },
                    h('div', { className: 'sw-card-title' }, t('task.schedule')),
                    h(
                      'div',
                      { className: 'sw-settings-row' },
                      lbl(t('task.scheduleMode')),
                      seg(SCHEDULE_MODES, draft.schedule.mode, (mode) => patchSchedule({ mode }), (mode) => t(`task.mode.${mode}`)),
                    ),
                    h(
                      'div',
                      { className: 'sw-settings-row' },
                      lbl(t('task.dayScope'), t('task.dayScopeHint')),
                      h(
                        'select',
                        {
                          className: 'sw-input sw-select',
                          value: draft.schedule.days,
                          onChange: (event) => patchSchedule({ days: event.target.value }),
                        },
                        ...DAY_SCOPES.map((scope) => h('option', { value: scope, key: scope }, t(`task.days.${scope}`))),
                      ),
                    ),
                    draft.schedule.mode === 'cron'
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          lbl(t('task.cron'), t('task.cronHint')),
                          h('input', {
                            className: 'sw-input sw-mono',
                            value: draft.schedule.cron,
                            placeholder: '*/30 9-11,13-14 * * 1-5',
                            onChange: (event) => patchSchedule({ cron: event.target.value }),
                          }),
                        )
                      : null,
                    draft.schedule.mode === 'interval'
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          lbl(t('task.interval'), t('task.intervalHint')),
                          h(
                            'div',
                            { className: 'sw-sched-line' },
                            h('input', {
                              className: 'sw-input sw-input-sm',
                              type: 'time',
                              value: draft.schedule.from,
                              onChange: (event) => patchSchedule({ from: event.target.value }),
                            }),
                            h('span', { className: 'sw-hint' }, '→'),
                            h('input', {
                              className: 'sw-input sw-input-sm',
                              type: 'time',
                              value: draft.schedule.to,
                              onChange: (event) => patchSchedule({ to: event.target.value }),
                            }),
                            h('span', { className: 'sw-hint' }, t('task.every')),
                            h('input', {
                              className: 'sw-input sw-input-sm',
                              type: 'number',
                              min: 1,
                              max: 720,
                              value: draft.schedule.everyMin,
                              onChange: (event) => patchSchedule({ everyMin: Number(event.target.value) || 1 }),
                            }),
                            h('span', { className: 'sw-hint' }, t('task.minutes')),
                          ),
                        )
                      : null,
                    draft.schedule.mode === 'times'
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          lbl(t('task.times'), t('task.timesHint')),
                          h('input', {
                            className: 'sw-input sw-mono',
                            value: draft.timesText,
                            placeholder: DEFAULT_TIMES,
                            onChange: (event) => patchDraft({ timesText: event.target.value }),
                          }),
                        )
                      : null,
                  ),
                  h(
                    'div',
                    { className: 'sw-card' },
                    h('div', { className: 'sw-card-title' }, t('task.type')),
                    h(
                      'div',
                      { className: 'sw-settings-row' },
                      lbl(t('task.type'), typeOf(draft.type)?.description || ''),
                      h(
                        'select',
                        {
                          className: 'sw-input sw-select',
                          value: draft.type,
                          onChange: (event) => changeType(event.target.value),
                        },
                        ...types.map((type) => h('option', { value: type.id, key: type.id }, type.label)),
                      ),
                    ),
                    !llmType && draft.type !== 'flow'
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          lbl(t('task.ruleTemplate'), t('task.ruleTemplateHint')),
                          h(
                            'select',
                            {
                              className: 'sw-input sw-select',
                              value: '',
                              onChange: (event) => {
                                if (event.target.value) applyRuleTemplate(event.target.value)
                              },
                            },
                            h('option', { value: '' }, t('task.ruleTemplatePick')),
                            ...templates.rules.map((template) =>
                              h(
                                'option',
                                { value: template.id, key: template.id },
                                `${template.name}${template.builtin ? '' : ` · ${t('task.custom')}`}`,
                              ),
                            ),
                          ),
                        )
                      : null,
                    draft.type !== 'flow' && (typeOf(draft.type)?.params || []).length
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          h('span', { className: 'sw-settings-label' }, t('task.params')),
                          ...(typeOf(draft.type)?.params || []).map(renderField),
                        )
                      : null,
                  ),
                  draft.type === 'flow' ? renderPipeline() : null,
                  llmType
                    ? h(
                        'div',
                        { className: 'sw-card' },
                        h('div', { className: 'sw-card-title' }, t('task.llm')),
                        modelsNote
                          ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-warn-primary)' } }, modelsNote)
                          : null,
                        h(
                          'div',
                          { className: 'sw-settings-row' },
                          h('span', { className: 'sw-settings-label' }, t('task.provider')),
                          models.providers.length
                            ? h(
                                'select',
                                {
                                  className: 'sw-input sw-select',
                                  value: draft.provider,
                                  onChange: (event) => {
                                    const provider = event.target.value
                                    const next = models.providers.find((item) => item.id === provider)
                                    patchDraft({ provider, model: next?.models?.[0]?.id || '' })
                                  },
                                },
                                h('option', { value: '' }, t('task.providerPick')),
                                ...models.providers.map((provider) =>
                                  h('option', { value: provider.id, key: provider.id }, provider.name),
                                ),
                              )
                            : h('input', {
                                className: 'sw-input',
                                value: draft.provider,
                                placeholder: 'provider id',
                                onChange: (event) => patchDraft({ provider: event.target.value }),
                              }),
                          h(
                            'button',
                            { className: 'sw-btn sw-btn-sm', type: 'button', disabled: modelBusy, onClick: () => loadModels(true) },
                            modelBusy ? t('task.loading') : '↻',
                          ),
                        ),
                        h(
                          'div',
                          { className: 'sw-settings-row' },
                          h('span', { className: 'sw-settings-label' }, t('task.model')),
                          providerModels.length
                            ? h(
                                'select',
                                {
                                  className: 'sw-input sw-select',
                                  value: draft.model,
                                  onChange: (event) => patchDraft({ model: event.target.value }),
                                },
                                h('option', { value: '' }, t('task.modelPick')),
                                ...providerModels.map((model) => h('option', { value: model.id, key: model.id }, model.name)),
                              )
                            : h('input', {
                                className: 'sw-input',
                                value: draft.model,
                                placeholder: 'model id',
                                onChange: (event) => patchDraft({ model: event.target.value }),
                              }),
                        ),
                        h(
                          'div',
                          { className: 'sw-settings-row' },
                          h('span', { className: 'sw-settings-label' }, t('task.promptTemplate')),
                          h(
                            'select',
                            {
                              className: 'sw-input sw-select',
                              value: draft.promptTemplate,
                              onChange: (event) => applyPromptTemplate(event.target.value),
                            },
                            h('option', { value: '' }, t('task.promptCustom')),
                            ...templates.prompts.map((template) =>
                              h(
                                'option',
                                { value: template.id, key: template.id },
                                `${template.name}${template.builtin ? '' : ` · ${t('task.custom')}`}`,
                              ),
                            ),
                          ),
                          draft.promptTemplate && draft.promptTemplate.startsWith('user-')
                            ? h(
                                'button',
                                { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => removeTemplate(draft.promptTemplate) },
                                t('task.tplDelete'),
                              )
                            : null,
                        ),
                        h('div', { className: 'sw-settings-label' }, t('task.system')),
                        h('textarea', {
                          className: 'sw-input sw-ta',
                          rows: 3,
                          value: draft.system,
                          placeholder: t('task.systemHint'),
                          onChange: (event) => patchDraft({ system: event.target.value }),
                        }),
                        h('div', { className: 'sw-settings-label', title: t('task.promptVars') }, t('task.prompt')),
                        h('textarea', {
                          className: 'sw-input sw-ta',
                          rows: 9,
                          value: draft.prompt,
                          placeholder: t('task.promptHint'),
                          onChange: (event) => patchDraft({ prompt: event.target.value }),
                        }),
                        saveTplOpen
                          ? h(
                              'div',
                              { className: 'sw-sched-line' },
                              h('input', {
                                className: 'sw-input sw-input-sm',
                                value: tplName,
                                placeholder: t('task.tplName'),
                                onChange: (event) => setTplName(event.target.value),
                              }),
                              h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: savePromptTemplate }, t('app.save')),
                              h(
                                'button',
                                { className: 'sw-btn sw-btn-sm sw-btn-ghost', type: 'button', onClick: () => setSaveTplOpen(false) },
                                t('app.cancel'),
                              ),
                            )
                          : h(
                              'button',
                              { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => setSaveTplOpen(true) },
                              t('task.tplSave'),
                            ),
                        tplNote ? h('span', { className: 'sw-hint' }, tplNote) : null,
                      )
                    : null,
                  h(
                    'div',
                    { className: 'sw-card' },
                    h('div', { className: 'sw-card-title', title: t('task.outputTemplateHint') }, t('task.outputs')),
                    ...['panel', 'push', 'file', 'webhook'].map((output) =>
                      h(
                        'div',
                        { className: 'sw-output-line', key: output },
                        h(
                          'label',
                          { className: 'sw-check' },
                          h('input', {
                            type: 'checkbox',
                            checked: (draft.outputs || []).includes(output),
                            onChange: (event) => toggleOutput(output, event.target.checked),
                          }),
                          h('span', {}, t(`task.output.${output}`)),
                        ),
                        draft.type === 'flow' && (draft.outputs || []).includes(output)
                          ? h(
                              'select',
                              {
                                className: 'sw-input sw-select',
                                style: { maxWidth: 260 },
                                title: t('task.outputTemplateHint'),
                                value: draft.pipeline.output.templates[output] || '',
                                onChange: (event) =>
                                  patchPipeline('output', {
                                    templates: { ...draft.pipeline.output.templates, [output]: event.target.value },
                                  }),
                              },
                              h(
                                'option',
                                { value: '' },
                                `${t('task.templateFollow')} · ${
                                  (props.outputTemplates || []).find((item) => item.id === draft.pipeline.output.templateId)?.name ||
                                  t('task.outputTemplate')
                                }`,
                              ),
                              ...templatesFor(draft.type).map((item) =>
                                h(
                                  'option',
                                  { value: item.id, key: item.id },
                                  `${item.name}${item.builtin ? '' : ` · ${t('task.custom')}`}`,
                                ),
                              ),
                            )
                          : null,
                      ),
                    ),
                    draft.type === 'flow'
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          lbl(t('task.outputTemplate'), t('task.outputTemplateHint')),
                          h(
                            'select',
                            {
                              className: 'sw-input sw-select',
                              value: draft.pipeline.output.templateId,
                              onChange: (event) => patchPipeline('output', { templateId: event.target.value }),
                            },
                            ...templatesFor('flow').map((item) =>
                              h(
                                'option',
                                { value: item.id, key: item.id },
                                `${item.name}${item.builtin ? '' : ` · ${t('task.custom')}`}`,
                              ),
                            ),
                          ),
                          h(
                            'label',
                            { className: 'sw-check' },
                            h('input', {
                              type: 'checkbox',
                              checked: draft.pipeline.output.html !== false,
                              onChange: (event) => patchPipeline('output', { html: event.target.checked }),
                            }),
                            t('task.htmlOutput'),
                          ),
                        )
                      : null,
                    (draft.outputs || []).includes('push')
                      ? h(
                          'div',
                          { className: 'sw-settings-row' },
                          h(
                            'span',
                            { className: 'sw-settings-label', title: t('task.notifyHint') },
                            t('task.notifyChannel'),
                            h('span', { className: 'sw-label-q' }, 'ⓘ'),
                          ),
                          h(
                            'select',
                            {
                              className: 'sw-input sw-select',
                              value: draft.notifyChannel || '',
                              onChange: (event) => patchDraft({ notifyChannel: event.target.value }),
                            },
                            h(
                              'option',
                              { value: '' },
                              globalVerified
                                ? `${t('task.notifyFollow')} · ${channelName(globalChannel)}`
                                : `${t('task.notifyFollow')} · ${globalChannel ? channelName(globalChannel) : ''}（${t('task.globalUnverified')}）`,
                            ),
                            ...verifiedChannels.map((channel) =>
                              h('option', { value: channel, key: channel }, channelName(channel)),
                            ),
                            draft.notifyChannel && !channelVerified(draft.notifyChannel)
                              ? h(
                                  'option',
                                  { value: draft.notifyChannel, key: 'legacy' },
                                  `${channelName(draft.notifyChannel)} · ${t('push.notTested')}`,
                                )
                              : null,
                          ),
                          verifiedChannels.length ? null : h('span', { className: 'sw-hint' }, t('push.needTest')),
                        )
                      : null,
                    (draft.outputs || []).includes('webhook')
                      ? h('input', {
                          className: 'sw-input',
                          value: draft.webhookUrl || '',
                          placeholder: t('task.webhookUrl'),
                          onChange: (event) => patchDraft({ webhookUrl: event.target.value }),
                        })
                      : null,
                  ),
                    ),
                    h(
                      'div',
                      { className: 'sw-import-foot' },
                      h('button', { className: 'sw-btn sw-btn-primary', type: 'button', disabled: busy, onClick: save }, t('app.save')),
                      h('button', { className: 'sw-btn', type: 'button', onClick: () => setDraft(null) }, t('app.cancel')),
                    ),
                  ),
                )
                : null,
              tasks.length === 0
                ? h('div', { className: 'sw-empty' }, h('span', {}, t('task.noTasks')))
                : tasks.map((task) => {
                    const latest = (props.runs || []).find((entry) => entry.taskId === task.id)
                    const pickTask = isPickTask(task) || isPickRun(latest)
                    return h(
                      'div',
                      { className: 'sw-task', key: task.id },
                      h(
                        'div',
                        { className: 'sw-task-main' },
                        h(
                          'button',
                          {
                            className: 'sw-task-name sw-run-link',
                            type: 'button',
                            title: pickTask ? t('task.viewBatch') : t('task.viewReport'),
                            onClick: () =>
                              pickTask
                                ? props.onOpenPicks && props.onOpenPicks(latest?.batchId || '')
                                : openRunById(latest),
                          },
                          task.name,
                        ),
                        h(
                          'div',
                          { className: 'sw-hint' },
                          `${typeOf(task.type)?.label || task.type} · ${task.scheduleText || task.cron} · ${t('task.next')} ${fmtTime(task.nextRunAt)}`,
                        ),
                        h(
                          'div',
                          { className: 'sw-hint' },
                          task.lastStatus === 'error'
                            ? `${t('task.runFail')}：${task.lastError || ''}`
                            : task.lastRunAt
                              ? `${t('task.runOk')} · ${fmtTime(task.lastRunAt)}${task.lastSummary ? ` · ${task.lastSummary}` : ''}`
                              : '',
                        ),
                      ),
                      h(
                        'div',
                        { className: 'sw-task-actions' },
                        h(
                          'button',
                          { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: () => run(task.id) },
                          busy ? t('task.running') : t('task.run'),
                        ),
                        h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => startEdit(task) }, t('task.edit')),
                        h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => openHistory(task.id) }, t('task.history')),
                        h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => toggleTask(task) }, task.enabled ? t('task.enabled') : t('task.disabled')),
                        h(
                          'button',
                          {
                            className: 'sw-btn sw-btn-sm',
                            type: 'button',
                            onClick: () => (confirmDelete === task.id ? remove(task.id) : setConfirmDelete(task.id)),
                          },
                          confirmDelete === task.id ? t('task.confirmDelete') : t('task.delete'),
                        ),
                        pickTask
                          ? h(
                              'button',
                              {
                                className: 'sw-btn sw-btn-sm sw-btn-ghost',
                                type: 'button',
                                onClick: () => props.onOpenPicks && props.onOpenPicks(latest?.batchId || ''),
                              },
                              t('task.viewBatch'),
                            )
                          : h(
                              'button',
                              {
                                className: 'sw-btn sw-btn-sm sw-btn-ghost',
                                type: 'button',
                                onClick: () => (latest ? openRunById(latest) : openReportTab('', task.id)),
                              },
                              t('task.viewReport'),
                            ),
                      ),
                    )
                  }),
                ].filter(Boolean)
              : null,
            ),
          )
        }

        function EastmoneyPanel(props) {
          const account = (props.settings && props.settings.eastmoney) || {}
          const [cookie, setCookie] = useState('')
          const [linked, setLinked] = useState(account.linked === true)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [data, setData] = useState(null)
          const [tab, setTab] = useState('self')
          const [checked, setChecked] = useState({})
          const [importing, setImporting] = useState(false)
          const [notice, setNotice] = useState('')
          const [browserOpen, setBrowserOpen] = useState(false)
          const [waiting, setWaiting] = useState(false)
          const [browserMsg, setBrowserMsg] = useState('')
          const pollRef = useRef(null)
          const positionCount = data && Array.isArray(data.positions) ? data.positions.length : 0

          const stopPolling = () => {
            if (pollRef.current) {
              clearInterval(pollRef.current)
              pollRef.current = null
            }
            setWaiting(false)
          }

          useEffect(
            () => () => {
              if (pollRef.current) clearInterval(pollRef.current)
            },
            [],
          )

          const startBrowser = async () => {
            if (busy || waiting) return
            setBusy(true)
            setError('')
            setNotice('')
            setBrowserMsg('')
            try {
              await api('/eastmoney/browser/open', {})
              setBrowserOpen(true)
              setWaiting(true)
              if (pollRef.current) clearInterval(pollRef.current)
              pollRef.current = setInterval(async () => {
                try {
                  const res = await api('/eastmoney/browser/sync', {})
                  if (res && res.loggedIn) {
                    stopPolling()
                    setData({ self: res.self || [], positions: res.positions || [], counts: res.counts, warning: res.warning })
                    setLinked(true)
                    const map = {}
                    for (const item of res.self || []) map[item.code] = true
                    setChecked(map)
                    if (props.onImported) props.onImported(res)
                    setBrowserMsg(t('em.browserReady'))
                  } else if (res && res.message) {
                    setBrowserMsg(res.message)
                  }
                } catch (err) {
                  /* wait for the user to finish signing in */
                }
              }, 3000)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const closeBrowser = async () => {
            stopPolling()
            try {
              await api('/eastmoney/browser/close', {})
            } catch (err) {
              /* ignore */
            }
            setBrowserOpen(false)
            setBrowserMsg('')
          }

          const load = async (force) => {
            setBusy(true)
            setError('')
            try {
              const next = await api(`/eastmoney/lists${force ? '?force=1' : ''}`)
              setData(next)
              const map = {}
              for (const item of next.self || []) map[item.code] = true
              setChecked(map)
              setLinked(true)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          useEffect(() => {
            if (account.linked) load(false)
          }, [])

          useEffect(() => {
            if (tab === 'positions' && positionCount === 0) setTab('self')
          }, [tab, positionCount])

          const link = async () => {
            if (busy) return
            if (!cookie.trim()) {
              setError(t('em.cookieRequired'))
              return
            }
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const next = await api('/eastmoney/link', { cookie })
              if (props.onImported) props.onImported(next)
              const accountData = next.eastmoney || {}
              setData(accountData)
              setLinked(true)
              setCookie('')
              const map = {}
              for (const item of accountData.self || []) map[item.code] = true
              setChecked(map)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const unlink = async () => {
            setBusy(true)
            setError('')
            try {
              const next = await api('/eastmoney/unlink', {})
              if (props.onImported) props.onImported(next)
              setLinked(false)
              setData(null)
              setChecked({})
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const rows = data ? (tab === 'positions' ? data.positions || [] : data.self || []) : []
          const codes = Object.keys(checked).filter((code) => checked[code])
          const allOn = rows.length > 0 && rows.every((item) => checked[item.code])

          const toggleAll = () => {
            const map = { ...checked }
            for (const item of rows) map[item.code] = !allOn
            setChecked(map)
          }

          const addSelected = async () => {
            if (importing) return
            if (!codes.length) {
              setError(t('em.noneSelected'))
              return
            }
            setImporting(true)
            setError('')
            try {
              const next = await api('/eastmoney/import', { codes })
              if (props.onImported) props.onImported(next)
              const result = next.eastmoneyImport || {}
              setNotice(
                `${t('em.added')} ${(result.added || []).length}` +
                  ((result.skipped || []).length ? ` · ${t('em.skipped')} ${result.skipped.length}` : '') +
                  ((result.failed || []).length ? ` · ${t('em.failed')} ${result.failed.length}` : ''),
              )
              if ((result.added || []).length) setChecked({})
            } catch (err) {
              setError(err.message)
            } finally {
              setImporting(false)
            }
          }

          return h(
            'div',
            { className: 'sw-em' },
            linked
              ? h(
                  'div',
                  { className: 'sw-em-bar' },
                  h('span', { className: 'sw-em-badge' }, t('em.linked')),
                  account.linkedAt
                    ? h('span', { className: 'sw-hint' }, t('em.linkedAt').replace('{time}', new Date(account.linkedAt).toLocaleString()))
                    : null,
                  h('span', { style: { marginLeft: 'auto' } }),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: () => load(true) }, busy ? t('app.loading') : t('em.reload')),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: unlink }, t('em.unlink')),
                )
              : h(
                  'div',
                  { className: 'sw-em-link' },
                  h(
                    'div',
                    { className: 'sw-em-actions' },
                    h(
                      'button',
                      { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy || waiting, onClick: startBrowser },
                      waiting ? t('em.waiting') : t('em.browserLogin'),
                    ),
                    browserOpen
                      ? h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: closeBrowser }, t('em.closeBrowser'))
                      : null,
                  ),
                  h('div', { className: 'sw-hint' }, t('em.browserHint')),
                  browserMsg ? h('div', { className: 'sw-hint' }, browserMsg) : null,
                  h('div', { className: 'sw-em-divider' }, t('em.orCookie')),
                  h('div', { className: 'sw-hint' }, t('em.hint')),
                  h('textarea', {
                    className: 'sw-textarea sw-em-cookie',
                    value: cookie,
                    placeholder: t('em.cookiePlaceholder'),
                    onChange: (event) => setCookie(event.target.value),
                  }),
                  h(
                    'div',
                    { className: 'sw-import-foot' },
                    h('button', { className: 'sw-btn sw-btn-sm', type: 'button', disabled: busy, onClick: link }, busy ? t('app.loading') : t('em.link')),
                    h('span', { className: 'sw-hint' }, t('em.cookieHint')),
                  ),
                ),
            error ? h('div', { className: 'sw-hint', style: { color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
            data && data.warning && !(positionCount === 0 && data.warning.includes('持仓'))
              ? h('div', { className: 'sw-hint' }, data.warning)
              : null,
            linked && data
              ? h(
                  'div',
                  { className: 'sw-em-body' },
                  h(
                    'div',
                    { className: 'sw-tabs' },
                    ...(positionCount > 0 ? ['self', 'positions'] : ['self']).map((id) =>
                      h(
                        'button',
                        {
                          key: id,
                          type: 'button',
                          className: 'sw-tab',
                          'data-active': tab === id ? 'true' : 'false',
                          onClick: () => setTab(id),
                        },
                        `${id === 'self' ? t('em.self') : t('em.positions')} ${(id === 'self' ? data.self || [] : data.positions || []).length}`,
                      ),
                    ),
                    h(
                      'button',
                      { className: 'sw-btn sw-btn-sm', type: 'button', style: { marginLeft: 'auto' }, onClick: toggleAll },
                      allOn ? t('em.unselectAll') : t('em.selectAll'),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'sw-em-list' },
                    rows.length
                      ? rows.map((item) =>
                          h(
                            'label',
                            { className: 'sw-em-row', key: item.code },
                            h('input', {
                              type: 'checkbox',
                              checked: checked[item.code] === true,
                              onChange: (event) => setChecked({ ...checked, [item.code]: event.target.checked }),
                            }),
                            h('span', { className: 'sw-em-name' }, item.name),
                            h('span', { className: 'sw-em-code' }, item.code),
                            item.shares ? h('span', { className: 'sw-em-meta' }, t('em.shares').replace('{n}', String(item.shares))) : null,
                            item.cost ? h('span', { className: 'sw-em-meta' }, t('em.cost').replace('{p}', String(item.cost))) : null,
                          ),
                        )
                      : h('div', { className: 'sw-hint' }, tab === 'positions' ? t('em.emptyPositions') : t('em.emptySelf')),
                  ),
                  h(
                    'div',
                    { className: 'sw-import-foot' },
                    h('span', { className: 'sw-hint' }, t('em.selected').replace('{n}', String(codes.length))),
                    h('button', { className: 'sw-btn sw-btn-primary sw-btn-sm', type: 'button', disabled: importing || !codes.length, onClick: addSelected }, importing ? t('app.saving') : t('em.addSelected')),
                    notice ? h('span', { className: 'sw-hint' }, notice) : null,
                  ),
                )
              : null,
          )
        }

        function ImportPanel(props) {
          const [mode, setMode] = useState('text')
          const [text, setText] = useState('')
          const [jsonText, setJsonText] = useState('')
          const [image, setImage] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [preview, setPreview] = useState(null)
          const [selected, setSelected] = useState({})
          const [selectedTrash, setSelectedTrash] = useState({})
          const [clearConfirm, setClearConfirm] = useState(false)
          const [exporting, setExporting] = useState(false)
          const imageRef = useRef(null)
          const jsonRef = useRef(null)

          const reset = () => {
            setPreview(null)
            setSelected({})
            setSelectedTrash({})
            setClearConfirm(false)
            setError('')
          }

          const readFile = (file, asDataUrl) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result)
              reader.onerror = () => reject(reader.error || new Error('读取文件失败'))
              if (asDataUrl) reader.readAsDataURL(file)
              else reader.readAsText(file, 'utf-8')
            })

          const chooseImage = async (file) => {
            if (!file) return
            if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
              setError('仅支持 PNG / JPEG / WebP')
              return
            }
            try {
              const dataUrl = await readFile(file, true)
              setImage({ dataUrl, name: file.name })
              reset()
            } catch (err) {
              setError(err.message)
            }
          }

          const chooseJson = async (file) => {
            if (!file) return
            try {
              setJsonText(await readFile(file, false))
              reset()
            } catch (err) {
              setError(err.message)
            }
          }

          const parse = async () => {
            if (busy) return
            setBusy(true)
            setError('')
            setPreview(null)
            try {
              let body
              if (mode === 'text') body = { text }
              else if (mode === 'json') body = { json: jsonText }
              else {
                if (!image) throw new Error(t('import.imageHint'))
                body = { image: image.dataUrl, imageName: image.name }
              }
              const next = await api('/import/preview', body)
              setPreview(next)
              const map = {}
              for (const item of next.items) if (item.status === 'new') map[item.code] = true
              setSelected(map)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const apply = async () => {
            if (!preview || busy) return
            setBusy(true)
            setError('')
            try {
              const result = await api('/import/apply', { token: preview.token, codes: Object.keys(selected) })
              props.onDone(result)
            } catch (err) {
              setError(err.message)
              setBusy(false)
            }
          }

          const exportJson = async () => {
            if (exporting) return
            setExporting(true)
            setError('')
            try {
              const response = await fetch('/stock-watch/api/export', { headers: { 'x-stock-watch': '1' } })
              const payload = await response.json()
              if (!response.ok || payload.ok !== true) throw new Error(payload.error || '导出失败')
              const blob = new Blob([JSON.stringify(payload.data, null, 2)], { type: 'application/json' })
              const url = URL.createObjectURL(blob)
              const link = document.createElement('a')
              link.href = url
              link.download = `自选股列表-${new Date().toISOString().slice(0, 10)}.json`
              link.click()
              URL.revokeObjectURL(url)
            } catch (err) {
              setError(err.message)
            } finally {
              setExporting(false)
            }
          }

          const toggle = (code) => {
            setSelected((current) => {
              const next = { ...current }
              if (next[code]) delete next[code]
              else next[code] = true
              return next
            })
          }

          const toggleTrash = (code) => {
            setSelectedTrash((current) => {
              const next = { ...current }
              if (next[code]) delete next[code]
              else next[code] = true
              return next
            })
          }

          const restoreTrash = async () => {
            const codes = Object.keys(selectedTrash)
            if (!codes.length || busy) return
            setBusy(true)
            setError('')
            try {
              const result = await api('/trash/restore', { codes })
              setSelectedTrash({})
              props.onRestored(result)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const clearTrash = async () => {
            if (busy) return
            if (!clearConfirm) {
              setClearConfirm(true)
              setTimeout(() => setClearConfirm(false), 3000)
              return
            }
            setBusy(true)
            setError('')
            try {
              const result = await api('/trash/clear', {})
              setClearConfirm(false)
              props.onRestored(result)
            } catch (err) {
              setError(err.message)
            } finally {
              setBusy(false)
            }
          }

          const summary = preview
            ? `${t('import.summary.new')} ${preview.summary.new} · ${t('import.summary.exists')} ${preview.summary.exists} · ${t('import.summary.duplicate')} ${preview.summary.duplicate} · ${t('import.summary.invalid')} ${preview.summary.invalid}`
            : ''
          const selectedCount = Object.keys(selected).length

          return h(
            'div',
            { className: 'sw-import' },
            h(
              'div',
              { className: 'sw-import-head' },
              h('span', { className: 'sw-import-title' }, t('import.title')),
              h(
                'div',
                    { className: 'sw-tabs' },
                    ...['text', 'image', 'json', 'em', 'trash'].map((tab) =>
                  h(
                    'button',
                    {
                      key: tab,
                      type: 'button',
                      className: 'sw-tab',
                      'data-active': mode === tab ? 'true' : 'false',
                      onClick: () => {
                        setMode(tab)
                        reset()
                      },
                    },
                    tab === 'trash' ? `${t('import.tab.trash')} ${(props.trash || []).length}` : t(`import.tab.${tab}`),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'sw-import-tools' },
                h(
                  'button',
                  {
                    className: 'sw-btn sw-btn-sm',
                    type: 'button',
                    disabled: exporting,
                    onClick: exportJson,
                  },
                  t('import.export'),
                ),
                props.onClose
                  ? h('button', { className: 'sw-btn sw-btn-sm sw-icon-btn', type: 'button', onClick: props.onClose }, '✕')
                  : null,
              ),
            ),
            mode === 'text'
              ? h(
                  'div',
                  { className: 'sw-quick' },
                  h('span', { className: 'sw-settings-label' }, t('import.quickAdd')),
                  h(AddBox, { onAdd: props.onQuickAdd, onClose: () => {} }),
                )
              : null,
            mode === 'text'
              ? h('textarea', {
                  className: 'sw-textarea',
                  value: text,
                  placeholder: t('import.textPlaceholder'),
                  onChange: (event) => setText(event.target.value),
                })
              : null,
            mode === 'image'
              ? h(
                  'div',
                  {
                    className: 'sw-drop',
                    'data-active': image ? 'true' : 'false',
                    onClick: () => imageRef.current && imageRef.current.click(),
                    onDragOver: (event) => event.preventDefault(),
                    onDrop: (event) => {
                      event.preventDefault()
                      chooseImage(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0])
                    },
                  },
                  h('input', {
                    ref: imageRef,
                    type: 'file',
                    accept: 'image/png,image/jpeg,image/webp',
                    style: { display: 'none' },
                    onChange: (event) => chooseImage(event.target.files && event.target.files[0]),
                  }),
                  image
                    ? h('img', {
                        src: image.dataUrl,
                        alt: image.name,
                        style: { maxWidth: '100%', maxHeight: 200, borderRadius: 8 },
                      })
                    : null,
                  h('span', {}, image ? image.name : t('import.imageHint')),
                  h(
                    'span',
                    {
                      className: 'sw-note',
                      'data-tone': props.vision && props.vision.available ? 'muted' : 'warn',
                    },
                    props.vision && props.vision.available ? t('import.visionOk') : t('import.visionMissing'),
                  ),
                )
              : null,
            mode === 'json'
              ? h(
                  'div',
                  { className: 'sw-import-stack' },
                  h(
                    'div',
                    { className: 'sw-import-foot' },
                    h(
                      'button',
                      { className: 'sw-btn sw-btn-sm', type: 'button', onClick: () => jsonRef.current && jsonRef.current.click() },
                      t('import.chooseFile'),
                    ),
                    h('input', {
                      ref: jsonRef,
                      type: 'file',
                      accept: 'application/json,.json',
                      style: { display: 'none' },
                      onChange: (event) => chooseJson(event.target.files && event.target.files[0]),
                    }),
                    h('span', { className: 'sw-hint' }, t('import.jsonHint')),
                  ),
                  h('textarea', {
                    className: 'sw-textarea',
                    value: jsonText,
                    placeholder: '{ "watchlist": { "600519": "贵州茅台" } }',
                    onChange: (event) => setJsonText(event.target.value),
                  }),
                )
              : null,
            mode === 'em'
              ? h(EastmoneyPanel, { settings: props.settings, onImported: props.onImported })
              : null,
            mode === 'trash'
              ? h(
                  'div',
                  { className: 'sw-import-list' },
                  (props.trash || []).length === 0
                    ? h('div', { className: 'sw-empty' }, t('trash.empty'))
                    : (props.trash || []).map((item) =>
                        h(
                          'label',
                          { className: 'sw-import-row', key: item.code },
                          h('input', {
                            type: 'checkbox',
                            checked: selectedTrash[item.code] === true,
                            onChange: () => toggleTrash(item.code),
                          }),
                          h('span', { className: 'sw-preview-name' }, item.name || item.code),
                          h('span', { className: 'sw-preview-code' }, item.code),
                          item.kind ? h('span', { className: 'sw-chip-tag' }, kindLabel(item.kind, t)) : null,
                          h(
                            'span',
                            { className: 'sw-import-time' },
                            `${t('trash.deletedAt')} ${new Date(item.deletedAt).toLocaleString()}`,
                          ),
                        ),
                      ),
                )
              : mode === 'em'
                ? null
                : h(
                  'div',
                  { className: 'sw-import-foot' },
                  h(
                    'button',
                    { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy, onClick: parse },
                    busy ? t('import.parsing') : t('import.parse'),
                  ),
                  preview ? h('span', { className: 'sw-note' }, summary) : null,
                  error ? h('span', { className: 'sw-note', 'data-tone': 'error' }, error) : null,
                ),
            mode !== 'trash' && preview
              ? h(
                  'div',
                  { className: 'sw-import-list' },
                  preview.items.length === 0
                    ? h('div', { className: 'sw-empty' }, t('import.empty'))
                    : preview.items.map((item) =>
                        h(
                          'label',
                          { className: 'sw-import-row', key: `${item.code || item.raw}-${item.status}` },
                          item.status === 'new'
                            ? h('input', {
                                type: 'checkbox',
                                checked: selected[item.code] === true,
                                onChange: () => toggle(item.code),
                              })
                            : h('span', { style: { width: 14 } }),
                          h('span', { className: 'sw-preview-name' }, item.name || item.raw),
                          h('span', { className: 'sw-preview-code' }, item.code || '—'),
                          item.kind ? h('span', { className: 'sw-chip-tag' }, kindLabel(item.kind, t)) : null,
                          h(
                            'span',
                            {
                              className:
                                item.status === 'new'
                                  ? 'sw-pill sw-pill-up'
                                  : item.status === 'invalid'
                                    ? 'sw-pill sw-pill-warn'
                                    : 'sw-pill sw-pill-quiet',
                            },
                            t(`import.status.${item.status}`),
                          ),
                        ),
                      ),
                )
              : null,
            mode !== 'trash' && preview
              ? h(
                  'div',
                  { className: 'sw-import-foot' },
                  h(
                    'button',
                    { className: 'sw-btn sw-btn-sm sw-btn-primary', type: 'button', disabled: busy || selectedCount === 0, onClick: apply },
                    busy ? t('import.applying') : `${t('import.apply')} (${selectedCount})`,
                  ),
                  h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: props.onClose }, t('app.cancel')),
                )
              : null,
            mode === 'trash'
              ? h(
                  'div',
                  { className: 'sw-import-foot' },
                  h(
                    'button',
                    {
                      className: 'sw-btn sw-btn-sm sw-btn-primary',
                      type: 'button',
                      disabled: busy || Object.keys(selectedTrash).length === 0,
                      onClick: restoreTrash,
                    },
                    busy
                      ? t('trash.restoring')
                      : `${t('trash.restore')} (${Object.keys(selectedTrash).length})`,
                  ),
                  (props.trash || []).length > 0
                    ? h(
                        'button',
                        { className: 'sw-btn sw-btn-sm', type: 'button', onClick: clearTrash },
                        clearConfirm ? t('trash.clearConfirm') : t('trash.clear'),
                      )
                    : null,
                  error ? h('span', { className: 'sw-note', 'data-tone': 'error' }, error) : null,
                )
              : null,
          )
        }

        function RadarPage() {
          useLocaleTick()
          const [data, setData] = useState(null)
          const [loadError, setLoadError] = useState('')
          const [selected, setSelected] = useState(null)
          const [tab, setTab] = useState('watchlist')
          const [importOpen, setImportOpen] = useState(false)
          const [watchOpen, setWatchOpen] = useState(true)
          const [holdOpen, setHoldOpen] = useState(true)
          const [sortMode, setSortMode] = useState(() => {
            try {
              const saved = window.localStorage.getItem('sw.sortMode')
              if (saved === 'score' || saved === 'change' || saved === 'price') return saved
            } catch (error) {}
            return 'default'
          })
          const [detailOrder, setDetailOrder] = useState(() => loadDetailOrder())
          const [detailHidden, setDetailHidden] = useState([])
          useEffect(() => {
            try {
              window.localStorage.setItem('sw.detailLayout', JSON.stringify(detailOrder))
            } catch (error) {}
          }, [detailOrder])
          useEffect(() => {
            try {
              window.localStorage.setItem('sw.sortMode', sortMode)
            } catch (error) {}
          }, [sortMode])
          const [riskOpen, setRiskOpen] = useState(false)
          const [upgrade, setUpgrade] = useState(null)
          const [demoting, setDemoting] = useState(null)
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [undo, setUndo] = useState(null)
          const undoTimer = useRef(null)
          const scanningRef = useRef(false)
          const aliveRef = useRef(true)

          const applyData = useCallback((next) => {
            scanningRef.current = Boolean(next && next.scanning)
            setData(next)
          }, [])

          const goTab = (next) => {
            setTab(next)
            setImportOpen(false)
          }

          const load = useCallback(async () => {
            try {
              const next = await api('/state')
              if (!aliveRef.current) return
              applyData(next)
              setLoadError('')
            } catch (error) {
              if (!aliveRef.current) return
              setLoadError(error && error.message ? error.message : String(error))
            }
          }, [applyData])

          useEffect(() => {
            aliveRef.current = true
            let timer = null
            const tick = async () => {
              await load()
              if (!aliveRef.current) return
              timer = setTimeout(tick, scanningRef.current ? 2500 : 20000)
            }
            tick()
            return () => {
              aliveRef.current = false
              if (timer) clearTimeout(timer)
            }
          }, [load])

          useEffect(() => {
            if (!notice) return undefined
            const timer = setTimeout(() => setNotice(''), 4000)
            return () => clearTimeout(timer)
          }, [notice])

          const stocks = (data && data.stocks) || []
          const alerts = (data && data.alerts) || []
          const market = data ? data.market : null
          const settings = (data && data.settings) || {}

          // Server-side layout wins: localStorage dies when the GUI port changes.
          useEffect(() => {
            const savedHidden = normalizeDetailHidden(settings.detailHidden)
            const savedOrder = settings.detailLayout
            if (Array.isArray(savedHidden) && savedHidden.length >= 0) {
              setDetailHidden((current) =>
                current.join('|') === savedHidden.join('|') ? current : savedHidden,
              )
            }
            if (!Array.isArray(savedOrder) || savedOrder.length === 0) return
            const next = normalizeDetailOrder(savedOrder, savedHidden)
            setDetailOrder((current) =>
              current.join('|') === next.join('|') ? current : next,
            )
          }, [settings.detailLayout, settings.detailHidden])

          const layoutSaved = useRef('')
          useEffect(() => {
            const key = `${detailOrder.join('|')}//${detailHidden.join('|')}`
            if (!layoutSaved.current) {
              layoutSaved.current = key
              return
            }
            if (layoutSaved.current === key) return
            layoutSaved.current = key
            const timer = setTimeout(() => {
              api('/settings', { detailLayout: detailOrder, detailHidden }).then(applyData).catch(() => {})
            }, 500)
            return () => clearTimeout(timer)
          }, [detailOrder, detailHidden])

          useEffect(() => {
            if (stocks.length === 0) {
              if (selected !== null) setSelected(null)
              return
            }
            if (!selected || !stocks.some((stock) => stock.code === selected)) {
              setSelected(stocks[0].code)
            }
          }, [stocks, selected])

          const current = useMemo(() => stocks.find((stock) => stock.code === selected) || null, [stocks, selected])

          const [quotesBusy, setQuotesBusy] = useState(false)
          const [newsBusy, setNewsBusy] = useState(false)
          const autoNewsRef = useRef({})

          const refreshQuotesNow = async () => {
            if (quotesBusy) return
            setQuotesBusy(true)
            try {
              const next = await api('/quotes/refresh', {})
              applyData(next)
              setNotice(t('notice.quotesRefreshed'))
            } catch (error) {
              setNotice(error && error.message ? error.message : String(error))
            } finally {
              setQuotesBusy(false)
            }
          }

          const refreshNews = async (code = null, silent = false) => {
            if (newsBusy) return
            setNewsBusy(true)
            try {
              const next = await api('/news/refresh', code ? { code } : {})
              applyData(next)
              if (!silent) setNotice(code ? t('notice.newsRefreshedOne') : t('notice.newsRefreshed'))
            } catch (error) {
              if (!silent) setNotice(error && error.message ? error.message : String(error))
            } finally {
              setNewsBusy(false)
            }
          }

          useEffect(() => {
            if (!current) return
            const at = current.newsAt || 0
            if (Date.now() - at < 3 * 3600_000) return
            const last = autoNewsRef.current[current.code] || 0
            if (Date.now() - last < 10 * 60_000) return
            autoNewsRef.current[current.code] = Date.now()
            refreshNews(current.code, true)
          }, [current && current.code, current && current.newsAt])

          const addStock = async (query) => {
            const next = await api('/add', { query })
            applyData(next)
            setNotice(t('notice.added'))
            if (next && next.added) setSelected(next.added.code)
          }

          const removeStock = async (code) => {
            const target = stocks.find((stock) => stock.code === code)
            try {
              const next = await api('/remove', { code })
              applyData(next)
              setUndo({ code, name: (target && displayName(target.name)) || code })
              if (undoTimer.current) clearTimeout(undoTimer.current)
              undoTimer.current = setTimeout(() => setUndo(null), 5000)
              setNotice('')
            } catch (error) {
              setNotice(error && error.message ? error.message : String(error))
            }
          }

          const undoRemove = async () => {
            if (!undo) return
            try {
              const next = await api('/trash/restore', { codes: [undo.code] })
              applyData(next)
              setUndo(null)
              if (undoTimer.current) clearTimeout(undoTimer.current)
              setNotice(t('notice.undone'))
            } catch (error) {
              setNotice(error && error.message ? error.message : String(error))
            }
          }

          const saveSettings = async (patch) => {
            const next = await api('/settings', patch)
            applyData(next)
          }

          const saveSources = async (patch) => {
            const next = await api('/sources', patch)
            applyData(next)
          }

          const testSource = async (id) => {
            const result = await api('/sources/test', { id })
            await load()
            return result
          }

          const savePush = async (patch) => {
            const next = await api('/push', patch)
            applyData(next)
            return next
          }

          const testPushNow = async (channel) => {
            const next = await api('/push/test', channel ? { channel } : {})
            applyData(next)
            return next.result
          }

          const loading = data === null && !loadError
          const subtitle = `${stocks.length}${t('app.countSuffix')} · ${
            settings.autoScan === false
              ? t('app.manualOnly')
              : `${t('app.autoScan')} ${t('app.scanPairs')
                  .replace('{hold}', String(settings.holdScanEveryMin || 60))
                  .replace('{watch}', String(settings.watchScanEveryMin || 240))}`
          }`
          const quoteStamp = data ? data.lastQuoteAt || data.lastScanAt : null
          const quoteTime = quoteStamp ? new Date(quoteStamp).toLocaleTimeString() : '—'
          const autoLabel =
            settings.autoQuotes === false
              ? t('market.autoOff')
              : t('market.autoEvery').replace('{min}', String(Number(settings.autoQuoteMin) || 10))
          const quoteTitle = `${t('market.refreshQuotes')} · ${t('market.auto')} · ${autoLabel} · ${t('market.lastRefresh')} ${quoteTime}`

          const demoteStock = async (stock) => {
            if (!stock || !stock.holding) return
            if (demoting !== stock.code) {
              setDemoting(stock.code)
              setTimeout(() => setDemoting((value) => (value === stock.code ? null : value)), 3000)
              return
            }
            setDemoting(null)
            try {
              const next = await api('/portfolio/position/remove', { code: stock.code })
              applyData(next)
              setNotice(t('hold.demoted'))
            } catch (err) {
              setNotice(err.message)
            }
          }

          const renderRow = (stock) => {
            const quote = stock.quote || {}
            const advice = stock.advice
            const active = stock.code === selected
            return h(
              'div',
              {
                className: 'sw-row',
                key: stock.code,
                'data-active': active ? 'true' : 'false',
                role: 'button',
                tabIndex: 0,
                onClick: () => setSelected(stock.code),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setSelected(stock.code)
                  }
                },
              },
              h(
                'div',
                { className: 'sw-row-top' },
                h('span', { className: 'sw-row-name', title: displayName(stock.name) || stock.code }, displayName(stock.name) || stock.code),
                h(
                  'span',
                  { className: 'sw-row-hover' },
                  stock.holding
                    ? h(
                        'button',
                        {
                          className: 'sw-btn sw-btn-sm sw-row-icon' + (demoting === stock.code ? ' sw-row-icon-danger' : ''),
                          type: 'button',
                          title: demoting === stock.code ? t('hold.demoteConfirm') : t('hold.demoteHint'),
                          'aria-label': t('hold.demote'),
                          onClick: (event) => {
                            event.stopPropagation()
                            demoteStock(stock)
                          },
                        },
                        '↓',
                      )
                    : [
                        h(
                          'button',
                          {
                            className: 'sw-btn sw-btn-sm sw-row-icon',
                            key: 'up',
                            type: 'button',
                            title: t('hold.upgradeHint'),
                            'aria-label': t('hold.upgrade'),
                            onClick: (event) => {
                              event.stopPropagation()
                              setUpgrade(stock)
                            },
                          },
                          '↑',
                        ),
                        h(
                          'button',
                          {
                            className: 'sw-btn sw-btn-sm sw-row-icon sw-row-icon-danger',
                            key: 'remove',
                            type: 'button',
                            title: t('app.remove'),
                            'aria-label': t('app.remove'),
                            onClick: (event) => {
                              event.stopPropagation()
                              removeStock(stock.code)
                            },
                          },
                          '✕',
                        ),
                      ],
                ),
                h(
                  'span',
                  { className: 'sw-row-num-inline' },
                  h('span', { className: 'sw-row-price' }, fmt(quote.price)),
                  quoteIsLate(stock) ? h('span', { className: 'sw-late-badge' }, t('detail.lateQuote')) : null,
                  h('span', { className: `sw-row-pct ${toneOf(quote.changePct)}` }, pct(quote.changePct)),
                ),
              ),
              h(
                'div',
                { className: 'sw-row-bottom' },
                h(
                  'span',
                  { className: 'sw-row-code-line' },
                  h('span', { className: 'sw-row-code' }, stock.code),
                  stock.kind && stock.kind !== 'astock'
                    ? h(Pill, { className: 'sw-pill-quiet' }, kindLabel(stock.kind, t))
                    : null,
                ),
                advice
                  ? (() => {
                      const rating = ratingOf(advice, t)
                      if (!rating) {
                        return h('span', { className: 'sw-row-advice-text' }, '—')
                      }
                      return h(
                        'span',
                        {
                          className: 'sw-row-advice',
                          title: [rating.title, advice.summary].filter(Boolean).join(' · ') || undefined,
                        },
                        h('span', { className: 'sw-rating', 'data-band': rating.band }, rating.label),
                      )
                    })()
                  : h('span', { className: 'sw-row-advice-text' }, '—'),
              ),
            )
          }

          const sortStocks = (list) => {
            const value = (stock) => {
              if (sortMode === 'score') {
                const score = stock.advice && Number.isFinite(Number(stock.advice.score)) ? Number(stock.advice.score) : -Infinity
                return score
              }
              if (sortMode === 'change') {
                const change = stock.quote && Number.isFinite(Number(stock.quote.changePct)) ? Number(stock.quote.changePct) : -Infinity
                return change
              }
              if (sortMode === 'price') {
                const price = stock.quote && Number.isFinite(Number(stock.quote.price)) ? Number(stock.quote.price) : -Infinity
                return price
              }
              return 0
            }
            if (sortMode === 'default') return list
            return list
              .map((stock, index) => ({ stock, index, value: value(stock) }))
              .sort((a, b) => (b.value - a.value) || (a.index - b.index))
              .map((item) => item.stock)
          }
          const heldStocks = sortStocks(stocks.filter((stock) => stock.holding))
          const watchStocks = sortStocks(stocks.filter((stock) => !stock.holding))
          const heldSummary = (data && data.portfolio && data.portfolio.summary) || {}
          const riskButton = h(
            'button',
            {
              className: 'sw-btn sw-btn-sm sw-btn-ghost sw-section-risk',
              type: 'button',
              onClick: (event) => {
                event.stopPropagation()
                setRiskOpen(true)
              },
              title: t('hold.riskTitle'),
            },
            t('hold.risk'),
          )
          const sectionHead = (options) =>
            h(
              'div',
              {
                className: 'sw-section-head' + (options.hold ? ' sw-section-hold' : ''),
                role: 'button',
                tabIndex: 0,
                onClick: options.toggle,
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') options.toggle()
                },
              },
              h('span', { className: 'sw-section-caret', 'data-open': options.open ? 'true' : 'false' }, '▸'),
              h('span', { className: 'sw-section-title' }, options.label),
              h('span', { className: 'sw-section-count' }, String(options.count)),
              options.extra || null,
            )
          const sections = h(
            'div',
            { className: 'sw-sections' },
            sectionHead({
              hold: true,
              label: t('hold.section'),
              count: heldStocks.length,
              open: holdOpen,
              toggle: () => setHoldOpen((value) => !value),
              extra: h(
                'span',
                { className: 'sw-section-pnl-wrap' },
                heldSummary.pnl !== undefined && heldStocks.length
                  ? h('span', { className: `sw-section-pnl ${toneOf(heldSummary.pnlPct)}` }, `${money(heldSummary.pnl)} (${pct(heldSummary.pnlPct)})`)
                  : null,
                riskButton,
              ),
            }),
            holdOpen ? heldStocks.map((stock) => renderRow(stock)) : null,
            sectionHead({
              label: t('hold.watchSection'),
              count: watchStocks.length,
              open: watchOpen,
              toggle: () => setWatchOpen((value) => !value),
            }),
            watchOpen ? watchStocks.map((stock) => renderRow(stock)) : null,
          )

          const TABS = [
            { id: 'watchlist', label: 'tab.watchlist' },
            { id: 'tasks', label: 'tab.tasks' },
            { id: 'anomaly', label: 'tab.anomaly' },
            { id: 'picks', label: 'tab.picks' },
            { id: 'backtest', label: 'tab.backtest' },
            { id: 'traders', label: 'tab.traders' },
            { id: 'quality', label: 'tab.quality' },
            { id: 'settings', label: 'tab.settings' },
          ]

          return h(
            'div',
            { className: 'sw-root' },
            h('style', {}, CSS),
            undo
              ? h(
                  'div',
                  { className: 'sw-toast sw-toast-undo', role: 'status' },
                  h('span', { className: 'sw-toast-text' }, t('notice.removed').replace('{name}', undo.name)),
                  h('button', { className: 'sw-btn sw-btn-sm sw-toast-action', type: 'button', onClick: undoRemove }, t('app.undo')),
                )
              : notice
                ? h('div', { className: 'sw-toast', role: 'status' }, notice)
                : null,
            h(
              'div',
              { className: 'sw-head' },
              h(
                'span',
                { className: 'sw-mark' },
                h(SidebarIcon, { size: 18 }),
              ),
              h(
                'div',
                { className: 'sw-titles' },
                h('span', { className: 'sw-title' }, t('app.title')),
                h('span', { className: 'sw-sub' }, subtitle),
              ),
            ),
            h(
              'div',
              { className: 'sw-tabbar', role: 'tablist' },
              ...TABS.map((entry) =>
                h(
                  'button',
                  {
                    key: entry.id,
                    className: 'sw-tabbtn',
                    type: 'button',
                    role: 'tab',
                    'aria-selected': tab === entry.id,
                    'data-active': tab === entry.id ? 'true' : 'false',
                    onClick: () => goTab(entry.id),
                  },
                  h('span', {}, t(entry.label)),
                  entry.id === 'anomaly' && alerts.length
                    ? h('span', { className: 'sw-tab-badge' }, alerts.length > 99 ? '99+' : String(alerts.length))
                    : null,
                ),
              ),
            ),
            tab === 'watchlist'
              ? h(
                  'div',
                  { className: 'sw-tab-body' },
                  h(MarketStrip, { market }),
            h(
              'div',
              { className: 'sw-body' },
              h(
                'div',
                { className: 'sw-col sw-col-left' },
                h(
                  'div',
                  { className: 'sw-list-head' },
                  h(
                    'div',
                    { className: 'sw-list-title-wrap' },
                    h('span', { className: 'sw-list-title' }, `${t('list.title')} · ${stocks.length}`),
                    h(
                      'select',
                      {
                        className: 'sw-sort',
                        title: t('list.sort'),
                        'aria-label': t('list.sort'),
                        value: sortMode,
                        onChange: (event) => setSortMode(event.target.value),
                      },
                      ['default', 'score', 'change', 'price'].map((id) =>
                        h('option', { key: id, value: id }, t('list.sort.' + id)),
                      ),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'sw-list-actions' },
                    h(
                      'button',
                      {
                        className: 'sw-btn sw-btn-sm sw-btn-ghost sw-icon-btn',
                        type: 'button',
                        disabled: quotesBusy,
                        title: quoteTitle,
                        'aria-label': t('market.refreshQuotes'),
                        onClick: refreshQuotesNow,
                      },
                      h(IconTrend),
                    ),
                    h(
                      'button',
                      {
                        className: 'sw-btn sw-btn-sm sw-btn-ghost sw-icon-btn',
                        type: 'button',
                        disabled: newsBusy,
                        title: t('market.refreshNews'),
                        'aria-label': t('market.refreshNews'),
                        onClick: () => refreshNews(null),
                      },
                      h(IconNews),
                    ),
                    h(
                      'button',
                      {
                        className: 'sw-btn sw-btn-sm sw-icon-btn sw-list-add',
                        type: 'button',
                        title: t('import.title'),
                        'aria-label': t('import.title'),
                        onClick: () => setImportOpen(true),
                      },
                      h(IconPlus),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'sw-col-scroll' },
                  loadError
                    ? h(
                        'div',
                        { style: { padding: 14 } },
                        h(
                          'div',
                          { className: 'sw-error' },
                          h('span', {}, `${t('error.load')}：${loadError}`),
                          h('button', { className: 'sw-btn sw-btn-sm', type: 'button', onClick: load }, t('error.retry')),
                        ),
                      )
                    : null,
                  stocks.length === 0
                    ? loading
                      ? h('div', { style: { padding: 14, display: 'flex', flexDirection: 'column', gap: 8 } }, ...[0, 1, 2].map((index) => h('div', { className: 'sw-skel', key: index })))
                      : h(
                          'div',
                          { className: 'sw-empty' },
                          h('span', { style: { fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, t('empty.title')),
                          h('span', {}, t('empty.desc')),
                          h('button', { className: 'sw-btn', type: 'button', onClick: () => setImportOpen(true) }, t('import.title')),
                        )
                    : sections,
                ),
                riskOpen ? h(RiskDialog, { onClose: () => setRiskOpen(false) }) : null,
          upgrade
            ? h(UpgradeDialog, {
                stock: upgrade,
                onClose: () => setUpgrade(null),
                onChanged: (next) => {
                  applyData(next)
                  const code = upgrade.code
                  setUpgrade(null)
                  setSelected(code)
                },
                onDone: (message) => setNotice(message),
              })
            : null,
              ),
              h(
                'div',
                { className: 'sw-col' },
                importOpen
                  ? h(ImportPanel, {
                      vision: data?.vision,
                      trash: data?.trash || [],
                      settings: data?.settings,
                      onImported: (next) => applyData(next),
                      onQuickAdd: addStock,
                      onRestored: (result) => {
                        applyData(result)
                        setNotice(
                          result.restore
                            ? `${t('notice.restored')} ${result.restore.restored.length}`
                            : t('trash.cleared'),
                        )
                      },
                      onClose: () => setImportOpen(false),
                      onDone: (result) => {
                        applyData(result)
                        setImportOpen(false)
                        setNotice(`${t('import.done')} ${result.import?.added?.length || 0}`)
                      },
                    })
                  : h(Detail, {
                      stock: current,
                      loading,
                      labels: data?.sources?.labels,
                      newsBusy,
                      onRefreshNews: () => refreshNews(selected),
                      onChanged: applyData,
                      order: detailOrder,
                      hidden: detailHidden,
                    }),
              ),
            ),
                )
              : h(
                  'div',
                  { className: 'sw-tab-body' },
                  tab === 'tasks'
                    ? h(TaskPanel, {
                        tasks: data?.tasks || [],
                        types: data?.taskTypes || [],
                        ruleSets: data?.ruleSets || [],
                        agents: data?.agents || [],
                        outputTemplates: data?.outputTemplates || [],
                        collectBlocks: data?.collectBlocks || [],
                        collectDeps: data?.collectDeps || {},
                        multiRoles: data?.multiRoles || [],
                        ruleCatalog: data?.ruleCatalog || [],
                        sectionCatalog: data?.sectionCatalog || [],
                        promptVariables: data?.promptVariables || [],
                        runs: data?.taskRuns || [],
                        push: settings.push || {},
                        onChanged: applyData,
                        onReload: load,
                        // 选股任务的产出不在盯盘报告中心，直接跳到「选股 · 批次」
                        onOpenPicks: (batchId) => {
                          pickStudio.patch({ sub: 'batches', focusBatchId: batchId || '' })
                          setTab('picks')
                        },
                      })
                  : tab === 'traders'
                  ? h(TraderPanel, {
                      traders: data?.traders || [],
                      onChanged: applyData,
                      onReload: load,
                    })

                                          : tab === 'anomaly'
                      ? h(AnomalyPanel, { settings: settings.anomaly, alerts, onChanged: applyData })
                      : tab === 'backtest'
                      ? h(BacktestPanel, { t, ruleSets: data?.ruleSets || [] })
                      : tab === 'quality'
                      ? h(QualityPanel, { t, ruleSets: data?.ruleSets || [] })
                      : tab === 'picks'
                      ? h(PickPanel, { data, settings: settings.picks, onChanged: applyData, onAddStock: addStock })
                      : h(SettingsPage, {
                            settings,
                            sources: data ? data.sources : null,
                            pushLog: data ? data.pushLog : [],
                            vision: data ? data.vision : null,
                            onSave: saveSettings,
                            onSaveSources: saveSources,
                            onTest: testSource,
                            onSavePush: savePush,
                            onTestPush: testPushNow,
                            onRestored: load,
                            detailOrder,
                            detailHidden,
                            onDetailOrder: setDetailOrder,
                            onHiddenOrder: setDetailHidden,
                          }),
                ),
          )
        }

        /* ------------------------------------------------------------------ */
        /* Pick module                                                         */
        /* ------------------------------------------------------------------ */

        function pickMoment(ts) {
          const date = new Date(Number(ts) || Date.now())
          return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
        }

        function pickPercent(value, digits = 2) {
          const n = Number(value)
          if (!Number.isFinite(n)) return '--'
          return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`
        }

        function pickDayLabel(value) {
          const text = String(value || '')
          const match = text.match(/^\d{4}-(\d{2})-(\d{2})/)
          return match ? `${match[1]}-${match[2]}` : text
        }

        function pickNumber(value, digits = 0, suffix = '') {
          // Number(null) === 0、Number('') === 0，直接转换会把「没有数据」显示成 0。
          if (value === null || value === undefined || value === '') return '--'
          const n = Number(value)
          if (!Number.isFinite(n)) return '--'
          return `${n.toFixed(digits)}${suffix}`
        }

        function pickGradeTone(grade) {
          if (grade === 'A' || grade === 'B') return 'good'
          if (grade === 'D') return 'bad'
          return 'flat'
        }

        // Close series for one member, from the entry snapshot to the latest
        // tracked day. Used by the return column's hover chart.
        function pickSeries(batch, member) {
          const daily = batch && Array.isArray(batch.daily) ? batch.daily : []
          const points = []
          for (const point of daily) {
            const price = point && point.closes ? Number(point.closes[member.code]) : NaN
            if (Number.isFinite(price) && price > 0) points.push({ d: point.d, p: price })
          }
          if (!points.length && Number.isFinite(member.entryPrice) && member.entryPrice > 0) {
            points.push({ d: batch.tradeDate, p: member.entryPrice })
          }
          return points
        }

        function PickSpark({ series, entry }) {
          const list = Array.isArray(series) ? series.filter((point) => Number.isFinite(point.p)) : []
          if (list.length < 2) return null
          const width = 196
          const height = 52
          const pad = 4
          const values = list.map((point) => point.p)
          if (Number.isFinite(entry)) values.push(entry)
          const min = Math.min(...values)
          const max = Math.max(...values)
          const span = max - min || Math.max(1, Math.abs(max) * 0.01)
          const stepX = (width - pad * 2) / (list.length - 1)
          const xOf = (index) => pad + index * stepX
          const yOf = (value) => height - pad - ((value - min) / span) * (height - pad * 2)
          const path = list.map((point, index) => `${index ? 'L' : 'M'}${xOf(index).toFixed(1)},${yOf(point.p).toFixed(1)}`).join(' ')
          const last = list[list.length - 1].p
          const base = Number.isFinite(entry) ? entry : list[0].p
          const tone = last >= base ? 'var(--sw-up)' : 'var(--sw-down)'
          return h(
            'svg',
            { width, height, viewBox: `0 0 ${width} ${height}` },
            Number.isFinite(entry)
              ? h('line', {
                  x1: pad,
                  y1: yOf(entry).toFixed(1),
                  x2: width - pad,
                  y2: yOf(entry).toFixed(1),
                  stroke: 'var(--dsw-alias-border-l2)',
                  'stroke-dasharray': '3 3',
                })
              : null,
            h('path', { d: path, fill: 'none', stroke: tone, 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
            h('circle', { cx: xOf(list.length - 1).toFixed(1), cy: yOf(last).toFixed(1), r: 2.5, fill: tone }),
          )
        }

        function PickMetric(props) {
          return h('div', { className: 'sw-metric' }, h('em', {}, props.label), h('b', { className: props.tone || '' }, props.value))
        }

        const PICK_SUB_TABS = [
          { id: 'screen', label: 'pick.sub.screen' },
          { id: 'batches', label: 'pick.sub.batches' },
          { id: 'rules', label: 'pick.sub.rules' },
          { id: 'score', label: 'pick.sub.score' },
        ]

        // 手工筛选的中间结果放在模块级：切到别的页签再回来，按钮状态、
        // 已勾选的票和筛选结果都还在（组件重新挂载后从 store 同步）。
        // 批次的手工评分同样按批次号留在本机，切换批次/页签/刷新页面后仍能看到「最近一次手工计算」。
        const MANUAL_SCORES_KEY = 'stock-watch.pick-manual-scores'
        const loadManualScores = () => {
          try {
            const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MANUAL_SCORES_KEY) : null
            const parsed = raw ? JSON.parse(raw) : null
            return parsed && typeof parsed === 'object' ? parsed : {}
          } catch {
            return {}
          }
        }
        const saveManualScores = (map) => {
          try {
            if (typeof localStorage === 'undefined') return
            const entries = Object.entries(map || {})
            while (entries.length > 50) entries.shift()
            localStorage.setItem(MANUAL_SCORES_KEY, JSON.stringify(Object.fromEntries(entries)))
          } catch {
            // 隐私模式或配额满了就只保留内存态
          }
        }
        const pickStudio = {
          pending: false,
          preview: null,
          choice: [],
          elapsed: 0,
          error: '',
          conflicts: [],
          // 任务页「查看批次」跳转时带过来的目标子页与批次号
          sub: '',
          focusBatchId: '',
          manualScores: loadManualScores(),
          listeners: new Set(),
          notify() {
            for (const fn of [...pickStudio.listeners]) fn()
          },
          patch(next) {
            Object.assign(pickStudio, next)
            pickStudio.notify()
          },
          subscribe(fn) {
            pickStudio.listeners.add(fn)
            return () => pickStudio.listeners.delete(fn)
          },
        }

        async function startPickScreen(params) {
          if (pickStudio.pending) return
          pickStudio.patch({ pending: true, error: '', preview: null, choice: [], elapsed: 0, conflicts: [] })
          const startedAt = Date.now()
          try {
            // 先让后端判一次规则冲突：会冲突的组合按定义选不出票，没必要等几十秒空跑
            const check = await api('/picks/check', params).catch(() => null)
            const conflicts = (check && check.conflicts) || []
            const blocked = conflicts.filter((item) => item.level === 'error')
            if (blocked.length) {
              pickStudio.patch({ pending: false, conflicts, error: blocked.map((item) => item.text).join('\n') })
              return
            }
            const value = await api('/picks/screen', params)
            const list = (value && value.candidates) || []
            pickStudio.patch({
              pending: false,
              conflicts,
              preview: { ...value, candidates: list },
              choice: list.filter((item) => item.keep).map((item) => item.code),
              elapsed: Number(value && value.elapsedMs) || Date.now() - startedAt,
            })
          } catch (err) {
            pickStudio.patch({
              pending: false,
              error: err && err.message ? err.message : String(err),
            })
          }
        }

        function draftFromRule(rule) {
          const filter = rule.filter || {}
          const range = (value) => (Array.isArray(value) && value.length === 2 ? [value[0], value[1]] : [null, null])
          return {
            version: Number(rule.version) || 1,
            name: rule.name || '',
            desc: rule.desc || '',
            holdDays: Array.isArray(rule.holdDays) ? [rule.holdDays[0], rule.holdDays[1]] : [3, 5],
            window: Number(rule.window) || 5,
            needMa20: rule.needMa20 === true,
            invert: Array.isArray(rule.invert) ? rule.invert.slice() : [],
            weight: {
              trend: Math.round(Number((rule.weight && rule.weight.trend) || 0) * 100),
              volume: Math.round(Number((rule.weight && rule.weight.volume) || 0) * 100),
              capital: Math.round(Number((rule.weight && rule.weight.capital) || 0) * 100),
            },
            filter: {
              change: range(filter.change),
              turnover: range(filter.turnover),
              volRatio: range(filter.volRatio),
              chg60: range(filter.chg60),
              mainPct: range(filter.mainPct),
              amplitude: range(filter.amplitude),
              amount: Number.isFinite(filter.amount) ? Number((filter.amount / 1e8).toFixed(2)) : null,
              pbMax: Number.isFinite(filter.pbMax) ? filter.pbMax : null,
              sectorTop: Number.isFinite(filter.sectorTop) ? filter.sectorTop : null,
              // 存的是 0~1，UI 用百分数，便于和「热度」的说法对齐
              sectorHeatMin: Number.isFinite(filter.sectorHeatMin) ? Math.round(filter.sectorHeatMin * 100) : null,
              resonanceMin: Number.isFinite(filter.resonanceMin) ? filter.resonanceMin : null,
              net3Positive: filter.net3Positive === true,
              needProfit: filter.needProfit === true,
              conceptTop: filter.conceptTop === true,
            },
          }
        }

        function PickPanel({ data, settings, onChanged, onAddStock }) {
          const watched = new Set(((data && data.stocks) || []).map((item) => item.code))
          const [scoreBusy, setScoreBusy] = useState(false)
          const scoreTone = (score) => {
            if (!Number.isFinite(Number(score))) return undefined
            const value = Number(score)
            if (value > 0) return { color: 'var(--sw-up)' }
            if (value < 0) return { color: 'var(--sw-down)' }
            return undefined
          }
          const computeScores = async (members) => {
            const codes = (members || []).map((member) => member.code).filter(Boolean)
            if (codes.length === 0 || scoreBusy) return
            setScoreBusy(true)
            try {
              const result = await api('/score', { codes })
              const next = {}
              for (const row of result.rows || []) next[row.code] = row
              const at = Number.isFinite(result.at) ? result.at : Date.now()
              pickStudio.manualScores = { ...pickStudio.manualScores, [activeId]: { at, rows: next } }
              saveManualScores(pickStudio.manualScores)
              pickStudio.notify()
            } catch (error) {
              setError(error.message)
            } finally {
              setScoreBusy(false)
            }
          }
          const rules = (data && (data.pickRules || data.pickPresets)) || []
          // 筛选页只展示启用的规则；停用的规则保留在「规则」页里，历史批次仍带版本号
          const presets = rules.filter((item) => item.enabled !== false)
          const markets = (data && data.pickMarkets) || []
          const defaults = (data && data.pickDefaults) || {}
          const cfg = settings || {}
          const [sub, setSub] = useState(() => pickStudio.sub || 'screen')
          const [picked, setPicked] = useState(() => {
            const known = new Set(presets.map((item) => item.id))
            // 未初始化过（undefined）才默认全选；用户清空过（[]）要保持清空
            if (!Array.isArray(cfg.presetIds)) return presets.map((item) => item.id)
            return cfg.presetIds.filter((id) => known.has(id))
          })
          const [marketIds, setMarketIds] = useState(() => {
            const known = new Set(markets.map((item) => item.id))
            if (!Array.isArray(cfg.markets)) return markets.map((item) => item.id)
            return cfg.markets.filter((id) => known.has(id))
          })
          const [limit, setLimit] = useState(Number(cfg.limit) || defaults.limit || 8)
          const [conceptOnly, setConceptOnly] = useState(cfg.conceptOnly === true)
          const [excludeBearish, setExcludeBearish] = useState(cfg.excludeBearish !== false)
          const [autoRun, setAutoRun] = useState(() => {
            // 任务存在时以任务开关为准，配置里的 auto 只是镜像
            const task = data.pickTask && data.pickTask.screen
            if (task) return task.enabled !== false
            return cfg.auto !== false
          })
          const [busy, setBusy] = useState('')
          const [error, setError] = useState('')
          const [notice, setNotice] = useState('')
          // 手工刷新的结果就近显示在按钮右侧，不占用页面底部的通用提示位
          const [refreshNote, setRefreshNote] = useState('')
          const [refreshFailed, setRefreshFailed] = useState(false)
          const [items, setItems] = useState([])
          const [activeId, setActiveId] = useState('')
          const [detail, setDetail] = useState(null)
          const [perf, setPerf] = useState(null)
          const [expanded, setExpanded] = useState('')
          const [confirmId, setConfirmId] = useState('')
          const [reportOpen, setReportOpen] = useState(true)
          const [studioTick, setStudioTick] = useState(0)

          // 每个批次保留本机最近一次手工计算结果（切批次/页签/刷新页面后仍可对照历史分）
          const manualEntry = activeId && pickStudio.manualScores ? pickStudio.manualScores[activeId] : null
          const scores = (manualEntry && manualEntry.rows) || {}
          const scoreAt = (manualEntry && manualEntry.at) || 0

          useEffect(() => pickStudio.subscribe(() => setStudioTick((value) => value + 1)), [])

          const preview = pickStudio.preview
          const choice = pickStudio.choice
          const screenRunning = pickStudio.pending

          // 从任务页「查看批次」跳过来：切到批次子页并选中那一批
          useEffect(() => {
            if (pickStudio.sub) setSub(pickStudio.sub)
          }, [studioTick])

          const refreshList = useCallback(async () => {
            const value = await api('/picks/overview')
            const list = value.items || []
            setItems(list)
            setActiveId((current) => {
              const focus = pickStudio.focusBatchId
              if (focus && list.some((item) => item.id === focus)) {
                pickStudio.focusBatchId = ''
                return focus
              }
              if (current && list.some((item) => item.id === current)) return current
              return value.latestId || (list[0] && list[0].id) || ''
            })
          }, [])

          useEffect(() => {
            refreshList().catch((err) => setError(err && err.message ? err.message : String(err)))
          }, [])

          useEffect(() => {
            if (!activeId) {
              setDetail(null)
              return undefined
            }
            let alive = true
            api(`/picks/batches/${activeId}`)
              .then((value) => {
                if (alive) setDetail(value)
              })
              .catch((err) => {
                if (alive) setError(err && err.message ? err.message : String(err))
              })
            return () => {
              alive = false
            }
          }, [activeId])

          useEffect(() => {
            if (sub !== 'score') return undefined
            let alive = true
            api('/picks/perf')
              .then((value) => {
                if (alive) setPerf(value)
              })
              .catch((err) => {
                if (alive) setError(err && err.message ? err.message : String(err))
              })
            return () => {
              alive = false
            }
          }, [sub])

          const saveCfg = (patch) => {
            api('/picks/settings', patch).catch(() => {})
          }

          const togglePreset = (id) => {
            setPicked((current) => {
              const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
              saveCfg({ presetIds: next })
              return next
            })
          }

          const toggleMarket = (id) => {
            setMarketIds((current) => {
              const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
              saveCfg({ markets: next })
              return next
            })
          }

          const runScreen = async () => {
            if (pickStudio.pending) return
            if (!picked.length) {
              setError(t('pick.noPreset'))
              return
            }
            if (!marketIds.length) {
              setError(t('pick.noMarket'))
              return
            }
            setError('')
            setNotice('')
            await startPickScreen({
              presetIds: picked,
              markets: marketIds,
              limit,
              conceptOnly,
              excludeBearish,
            })
          }

          const toggleChoice = (code) => {
            const current = pickStudio.choice
            pickStudio.patch({
              choice: current.includes(code)
                ? current.filter((item) => item !== code)
                : [...current, code],
            })
          }

          const confirmPreview = async () => {
            if (!preview || busy) return
            if (!choice.length) {
              setError(t('pick.noPreset'))
              return
            }
            setBusy('confirm')
            setError('')
            setNotice('')
            try {
              const value = await api('/picks/confirm', { token: preview.token, codes: choice })
              pickStudio.patch({ preview: null, choice: [], elapsed: 0 })
              setDetail({ batch: value.batch, summary: value.summary })
              setActiveId(value.batch.id)
              setSub('batches')
              setNotice(`${(value.batch.members || []).length} ${t('pick.members')}`)
              await refreshList()
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const refreshBatch = async () => {
            if (!activeId || busy) return
            setBusy('refresh')
            setError('')
            setRefreshNote('')
            setRefreshFailed(false)
            try {
              const res = await api(`/picks/batches/${activeId}/track`, {})
              const first = res && res.result && Array.isArray(res.result.batches) ? res.result.batches[0] : null
              if (first && first.skipped) {
                const text =
                  first.skipped === 'already-tracked'
                    ? t('pick.refreshAlready')
                    : first.skipped === 'closed'
                      ? t('pick.refreshClosed')
                      : t('pick.refreshNoBar')
                setRefreshNote(text)
              } else if (first) {
                const extra = Number(first.appended) > 1 ? ` · 补记 ${first.appended} 天` : ''
                setRefreshNote(`${t('pick.refreshed')}${extra} · T+${first.days == null ? '' : first.days}`)
              }
              setDetail(await api(`/picks/batches/${activeId}`))
              await refreshList()
            } catch (err) {
              setRefreshNote(err && err.message ? err.message : String(err))
              setRefreshFailed(true)
            } finally {
              setBusy('')
            }
          }

          const removeBatch = async (id) => {
            const target = id || activeId
            if (!target) return
            if (confirmId !== target) {
              setConfirmId(target)
              return
            }
            setBusy('delete')
            try {
              await api(`/picks/batches/${target}/delete`, {})
              setConfirmId('')
              if (!id || activeId === target) {
                setDetail(null)
                setActiveId('')
              }
              await refreshList()
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy('')
            }
          }

          const [ruleSel, setRuleSel] = useState('')
          const [ruleDraft, setRuleDraft] = useState(null)
          const [ruleBusy, setRuleBusy] = useState('')
          const [ruleNotice, setRuleNotice] = useState('')
          const [ruleConfirm, setRuleConfirm] = useState(false)

          useEffect(() => {
            if (sub !== 'rules') return
            if (!rules.length) {
              setRuleSel('')
              return
            }
            if (!rules.some((item) => item.id === ruleSel)) setRuleSel(rules[0].id)
          }, [sub, rules, ruleSel])

          useEffect(() => {
            if (sub !== 'rules') return
            const current = rules.find((item) => item.id === ruleSel)
            setRuleDraft(current ? draftFromRule(current) : null)
          }, [sub, ruleSel, rules])

          const activeRule = rules.find((item) => item.id === ruleSel) || null
          const historyList = (activeRule && activeRule.history) || []

          const applyRules = (list) => {
            onChanged({ ...data, pickRules: list, pickPresets: list })
          }

          const pickRule = (rule) => {
            setRuleSel(rule.id)
            setRuleNotice('')
            setRuleConfirm(false)
          }

          const patchRule = (patch) => setRuleDraft((current) => (current ? { ...current, ...patch } : current))

          const patchFilter = (key, value) =>
            setRuleDraft((current) => (current ? { ...current, filter: { ...current.filter, [key]: value } } : current))

          const patchRange = (key, index, raw) =>
            setRuleDraft((current) => {
              if (!current) return current
              const parsed = Number(raw)
              const range = [...current.filter[key]]
              range[index] = raw === '' || !Number.isFinite(parsed) ? null : parsed
              return { ...current, filter: { ...current.filter, [key]: range } }
            })

          const patchWeight = (key, raw) =>
            setRuleDraft((current) => {
              if (!current) return current
              const next = Math.max(0, Math.min(100, Math.round(Number(raw) || 0)))
              return { ...current, weight: { ...current.weight, [key]: next } }
            })

          const toggleInvert = (key) =>
            setRuleDraft((current) => {
              if (!current) return current
              const list = current.invert.includes(key)
                ? current.invert.filter((item) => item !== key)
                : [...current.invert, key]
              return { ...current, invert: list }
            })

          const saveRule = async () => {
            if (!ruleDraft || !ruleSel || ruleBusy) return
            setRuleBusy('save')
            setRuleNotice('')
            setError('')
            try {
              const payload = {
                name: ruleDraft.name,
                desc: ruleDraft.desc,
                holdDays: ruleDraft.holdDays,
                window: ruleDraft.window,
                needMa20: ruleDraft.needMa20,
                invert: ruleDraft.invert,
                weight: {
                  trend: ruleDraft.weight.trend / 100,
                  volume: ruleDraft.weight.volume / 100,
                  capital: ruleDraft.weight.capital / 100,
                },
                filter: {
                  ...ruleDraft.filter,
                  amount: Number.isFinite(ruleDraft.filter.amount) ? ruleDraft.filter.amount * 1e8 : null,
                  sectorHeatMin: Number.isFinite(ruleDraft.filter.sectorHeatMin)
                    ? ruleDraft.filter.sectorHeatMin / 100
                    : null,
                },
              }
              const value = await api(`/picks/rules/${ruleSel}`, payload)
              applyRules(value.rules)
              setRuleNotice(
                value.rule && value.rule.version !== ruleDraft.version
                  ? `${t('pick.ruleSaved')} v${value.rule.version}`
                  : t('pick.ruleSame'),
              )
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setRuleBusy('')
            }
          }

          const toggleRuleEnabled = async (rule) => {
            if (ruleBusy) return
            setRuleBusy(rule.id)
            setRuleNotice('')
            try {
              const value = await api(`/picks/rules/${rule.id}`, { toggle: true, enabled: rule.enabled === false })
              applyRules(value.rules)
              setRuleNotice(rule.enabled === false ? t('pick.ruleEnabled') : t('pick.ruleDisabled'))
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setRuleBusy('')
            }
          }

          const createNewRule = async () => {
            if (ruleBusy) return
            setRuleBusy('new')
            setRuleNotice('')
            try {
              const value = await api('/picks/rules', { name: t('pick.newRule'), filter: { change: [0, 5] } })
              applyRules(value.rules)
              if (value.rule) setRuleSel(value.rule.id)
              setRuleNotice(`${t('pick.ruleSaved')} v1`)
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setRuleBusy('')
            }
          }

          const deleteRule = async () => {
            if (ruleBusy || !ruleSel) return
            if (!ruleConfirm) {
              setRuleConfirm(true)
              return
            }
            setRuleBusy('delete')
            setRuleNotice('')
            try {
              const value = await api(`/picks/rules/${ruleSel}/delete`, {})
              applyRules(value.rules)
              setRuleSel('')
              setRuleConfirm(false)
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setRuleBusy('')
            }
          }

          const restoreRule = async (version) => {
            if (ruleBusy || !ruleSel) return
            setRuleBusy('restore')
            setRuleNotice('')
            try {
              const value = await api(`/picks/rules/${ruleSel}/restore`, { version })
              applyRules(value.rules)
              setRuleNotice(`${t('pick.ruleRestored')} v${value.rule.version}`)
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setRuleBusy('')
            }
          }

          const ruleField = (label, node) =>
            h(
              'label',
              { className: 'sw-rule-field' },
              h('span', { className: 'sw-rule-key' }, label),
              node,
            )

          const ruleRange = (label, key, unit) =>
            h(
              'label',
              { className: 'sw-rule-field' },
              h('span', { className: 'sw-rule-key' }, label),
              h(
                'span',
                { className: 'sw-rule-range' },
                h('input', {
                  type: 'number',
                  step: 'any',
                  value: ruleDraft.filter[key][0] === null ? '' : ruleDraft.filter[key][0],
                  placeholder: t('pick.ruleMin'),
                  onChange: (event) => patchRange(key, 0, event.target.value),
                }),
                h('span', { className: 'sw-rule-tilde' }, '~'),
                h('input', {
                  type: 'number',
                  step: 'any',
                  value: ruleDraft.filter[key][1] === null ? '' : ruleDraft.filter[key][1],
                  placeholder: t('pick.ruleMax'),
                  onChange: (event) => patchRange(key, 1, event.target.value),
                }),
                unit ? h('span', { className: 'sw-rule-unit' }, unit) : null,
              ),
            )

          const ruleCheck = (label, checked, onChange) =>
            h(
              'label',
              { className: 'sw-rule-check-item' },
              h('input', { type: 'checkbox', checked, onChange: (event) => onChange(event.target.checked) }),
              h('span', {}, label),
            )

          const ruleEditor = ruleDraft
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.ruleCurrent')),
                  h('em', { className: 'sw-rule-ver' }, `v${ruleDraft.version}`),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sw-btn sw-btn-sm sw-btn-ghost',
                      style: ruleConfirm
                        ? { color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)', marginLeft: 'auto' }
                        : { color: 'var(--dsw-alias-label-tertiary)', marginLeft: 'auto' },
                      disabled: Boolean(ruleBusy),
                      onClick: deleteRule,
                    },
                    ruleConfirm ? t('pick.ruleDeleteConfirm') : t('pick.ruleDelete'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sw-btn sw-btn-sm sw-btn-primary',
                      disabled: Boolean(ruleBusy),
                      onClick: saveRule,
                    },
                    ruleBusy === 'save' ? t('pick.running') : t('pick.ruleSave'),
                  ),
                ),
                h(
                  'div',
                  { className: 'sw-rule-grid' },
                  ruleField(
                    t('pick.ruleName'),
                    h('input', {
                      type: 'text',
                      value: ruleDraft.name,
                      maxLength: 24,
                      onChange: (event) => patchRule({ name: event.target.value }),
                    }),
                  ),
                  ruleField(
                    t('pick.ruleDesc'),
                    h('input', {
                      type: 'text',
                      value: ruleDraft.desc,
                      maxLength: 60,
                      onChange: (event) => patchRule({ desc: event.target.value }),
                    }),
                  ),
                  ruleField(
                    t('pick.ruleDays'),
                    h(
                      'span',
                      { className: 'sw-rule-range' },
                      h('input', {
                        type: 'number',
                        min: '1',
                        max: '30',
                        value: ruleDraft.holdDays[0],
                        onChange: (event) =>
                          patchRule({ holdDays: [Number(event.target.value) || 1, ruleDraft.holdDays[1]] }),
                      }),
                      h('span', { className: 'sw-rule-tilde' }, '~'),
                      h('input', {
                        type: 'number',
                        min: '1',
                        max: '30',
                        value: ruleDraft.holdDays[1],
                        onChange: (event) =>
                          patchRule({ holdDays: [ruleDraft.holdDays[0], Number(event.target.value) || 1] }),
                      }),
                      h('span', { className: 'sw-rule-unit' }, '日'),
                    ),
                  ),
                  ruleField(
                    t('pick.ruleWindow'),
                    h('input', {
                      type: 'number',
                      min: '1',
                      max: '30',
                      value: ruleDraft.window,
                      onChange: (event) => patchRule({ window: Number(event.target.value) || 5 }),
                    }),
                  ),
                  ruleField(
                    t('pick.ruleAmount'),
                    h(
                      'span',
                      { className: 'sw-rule-range' },
                      h('input', {
                        type: 'number',
                        step: 'any',
                        value: ruleDraft.filter.amount === null ? '' : ruleDraft.filter.amount,
                        placeholder: '0',
                        onChange: (event) => {
                          const parsed = Number(event.target.value)
                          patchFilter('amount', event.target.value === '' || !Number.isFinite(parsed) ? null : parsed)
                        },
                      }),
                      h('span', { className: 'sw-rule-unit' }, '亿'),
                    ),
                  ),
                  ruleField(
                    t('pick.rulePb'),
                    h('input', {
                      type: 'number',
                      step: 'any',
                      value: ruleDraft.filter.pbMax === null ? '' : ruleDraft.filter.pbMax,
                      placeholder: '∞',
                      onChange: (event) => {
                        const parsed = Number(event.target.value)
                        patchFilter('pbMax', event.target.value === '' || !Number.isFinite(parsed) ? null : parsed)
                      },
                    }),
                  ),
                  ruleField(
                    t('pick.ruleSectorTop'),
                    h('input', {
                      type: 'number',
                      min: '0',
                      max: '10',
                      value: ruleDraft.filter.sectorTop === null ? '' : ruleDraft.filter.sectorTop,
                      placeholder: '关闭',
                      onChange: (event) => {
                        const parsed = Number(event.target.value)
                        patchFilter(
                          'sectorTop',
                          event.target.value === '' || !Number.isFinite(parsed) ? null : Math.round(parsed),
                        )
                      },
                    }),
                  ),
                  ruleField(
                    t('pick.ruleSectorHeat'),
                    h(
                      'span',
                      { className: 'sw-rule-range' },
                      h('input', {
                        type: 'number',
                        min: '0',
                        max: '100',
                        value: ruleDraft.filter.sectorHeatMin === null ? '' : ruleDraft.filter.sectorHeatMin,
                        placeholder: '60',
                        onChange: (event) => {
                          const parsed = Number(event.target.value)
                          patchFilter(
                            'sectorHeatMin',
                            event.target.value === '' || !Number.isFinite(parsed) ? null : Math.round(parsed),
                          )
                        },
                      }),
                      h('span', { className: 'sw-rule-unit' }, '%'),
                    ),
                  ),
                  ruleField(
                    t('pick.ruleResonance'),
                    h('input', {
                      type: 'number',
                      min: '0',
                      max: '4',
                      value: ruleDraft.filter.resonanceMin === null ? '' : ruleDraft.filter.resonanceMin,
                      placeholder: '关闭',
                      onChange: (event) => {
                        const parsed = Number(event.target.value)
                        patchFilter(
                          'resonanceMin',
                          event.target.value === '' || !Number.isFinite(parsed) ? null : Math.round(parsed),
                        )
                      },
                    }),
                  ),
                ),
                h('div', { className: 'sw-rule-section' }, t('pick.ruleGates')),
                h(
                  'div',
                  { className: 'sw-rule-grid' },
                  ruleRange('涨幅', 'change', '%'),
                  ruleRange('换手率', 'turnover', '%'),
                  ruleRange('量比', 'volRatio', ''),
                  ruleRange('60 日涨幅', 'chg60', '%'),
                  ruleRange('主力净占比', 'mainPct', '%'),
                  ruleRange(t('pick.ruleAmplitude'), 'amplitude', '%'),
                ),
                h(
                  'div',
                  { className: 'sw-rule-checks' },
                  ruleCheck(t('pick.ruleMa20'), ruleDraft.needMa20, (value) => patchRule({ needMa20: value })),
                  ruleCheck(t('pick.ruleNet3'), ruleDraft.filter.net3Positive, (value) => patchFilter('net3Positive', value)),
                  ruleCheck(t('pick.ruleProfit'), ruleDraft.filter.needProfit, (value) => patchFilter('needProfit', value)),
                  ruleCheck(t('pick.ruleConcept'), ruleDraft.filter.conceptTop, (value) => patchFilter('conceptTop', value)),
                ),
                h('div', { className: 'sw-rule-section' }, t('pick.ruleWeights')),
                h(
                  'div',
                  { className: 'sw-rule-grid sw-rule-grid-tight' },
                  ruleField(
                    t('pick.trend'),
                    h('input', {
                      type: 'number',
                      min: '0',
                      max: '100',
                      value: ruleDraft.weight.trend,
                      onChange: (event) => patchWeight('trend', event.target.value),
                    }),
                  ),
                  ruleField(
                    t('pick.volume'),
                    h('input', {
                      type: 'number',
                      min: '0',
                      max: '100',
                      value: ruleDraft.weight.volume,
                      onChange: (event) => patchWeight('volume', event.target.value),
                    }),
                  ),
                  ruleField(
                    t('pick.capital'),
                    h('input', {
                      type: 'number',
                      min: '0',
                      max: '100',
                      value: ruleDraft.weight.capital,
                      onChange: (event) => patchWeight('capital', event.target.value),
                    }),
                  ),
                ),
                h(
                  'div',
                  { className: 'sw-rule-checks' },
                  h('span', { className: 'sw-rule-key' }, t('pick.ruleInvert')),
                  ruleCheck(t('pick.trend'), ruleDraft.invert.includes('trend'), () => toggleInvert('trend')),
                  ruleCheck(t('pick.volume'), ruleDraft.invert.includes('volume'), () => toggleInvert('volume')),
                  ruleCheck(t('pick.capital'), ruleDraft.invert.includes('capital'), () => toggleInvert('capital')),
                ),
                ruleNotice ? h('div', { className: 'sw-hint' }, ruleNotice) : null,
                h('div', { className: 'sw-rule-section' }, t('pick.ruleHistory')),
                historyList.length
                  ? h(
                      'div',
                      { className: 'sw-rule-hist' },
                      ...historyList.map((entry) =>
                        h(
                          'div',
                          { key: entry.version, className: 'sw-rule-hist-row' },
                          h('em', { className: 'sw-rule-ver' }, `v${entry.version}`),
                          h('span', { className: 'sw-rule-hist-when' }, pickMoment(entry.at)),
                          h('span', { className: 'sw-rule-hist-note' }, entry.note || entry.name || ''),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'sw-rule-restore',
                              disabled: Boolean(ruleBusy),
                              onClick: () => restoreRule(entry.version),
                            },
                            t('pick.ruleRestore'),
                          ),
                        ),
                      ),
                    )
                  : h('div', { className: 'sw-hint' }, '—'),
              )
            : h(
                'div',
                { className: 'sw-empty' },
                h('b', {}, t('pick.ruleEmpty')),
                h('div', { className: 'sw-hint' }, t('pick.ruleEmptyHint')),
              )

          const rulesView = h(
            'div',
            { className: 'sw-pick-row' },
            h(
              'div',
              { className: 'sw-pick-list' },
              h(
                'div',
                { className: 'sw-rule-list-head' },
                h('span', {}, t('pick.rulesHint')),
                h(
                  'button',
                  { type: 'button', className: 'sw-btn sw-btn-sm', disabled: Boolean(ruleBusy), onClick: createNewRule },
                  ruleBusy === 'new' ? t('pick.running') : t('pick.newRule'),
                ),
              ),
              ...rules.map((rule) =>
                h(
                  'button',
                  {
                    key: rule.id,
                    type: 'button',
                    className: 'sw-rule-item',
                    'data-on': rule.id === ruleSel ? 'true' : 'false',
                    'data-off': rule.enabled === false ? 'true' : 'false',
                    onClick: () => pickRule(rule),
                  },
                  h(
                    'div',
                    { className: 'sw-rule-head' },
                    h('b', {}, rule.name),
                    h('em', { className: 'sw-rule-ver' }, `v${rule.version}`),
                    h(
                      'label',
                      {
                        className: 'sw-rule-toggle',
                        title: rule.enabled === false ? t('pick.ruleEnable') : t('pick.ruleDisabled'),
                        onClick: (event) => event.stopPropagation(),
                      },
                      h('input', {
                        type: 'checkbox',
                        checked: rule.enabled !== false,
                        disabled: Boolean(ruleBusy),
                        onChange: () => toggleRuleEnabled(rule),
                      }),
                    ),
                  ),
                  h('div', { className: 'sw-rule-sum' }, rule.summary || ''),
                  h(
                    'div',
                    { className: 'sw-batch-sub' },
                    `${rule.holdDays[0]}~${rule.holdDays[1]} 日 · ${rule.weightsText}`,
                  ),
                ),
              ),
            ),
            h('div', { className: 'sw-pick-main' }, ruleEditor),
          )

          const subTabs = h(
            'div',
            { className: 'sw-pick-tabs', role: 'tablist' },
            ...PICK_SUB_TABS.map((entry) =>
              h(
                'button',
                {
                  key: entry.id,
                  type: 'button',
                  className: 'sw-pick-tab',
                  role: 'tab',
                  'aria-selected': sub === entry.id,
                  'data-active': sub === entry.id ? 'true' : 'false',
                  onClick: () => setSub(entry.id),
                },
                t(entry.label),
              ),
            ),
          )

          const checkLine = (label, checked, onChange) =>
            h(
              'label',
              { style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
              h('input', { type: 'checkbox', checked, onChange: (event) => onChange(event.target.checked) }),
              h('span', {}, label),
            )

          const renderCandidate = (item) => {
            const on = choice.includes(item.code)
            return h(
              'div',
              {
                key: item.code,
                className: 'sw-cand',
                'data-on': on ? 'true' : 'false',
                'data-keep': item.keep ? 'true' : 'false',
                role: 'checkbox',
                'aria-checked': on ? 'true' : 'false',
                tabIndex: 0,
                onClick: () => toggleChoice(item.code),
                onKeyDown: (event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    toggleChoice(item.code)
                  }
                },
              },
              h(
                'div',
                { className: 'sw-cand-head' },
                h('span', { className: 'sw-cand-tick', 'aria-hidden': 'true' }, on ? '✓' : ''),
                h('b', { className: 'sw-cand-name' }, item.name),
                h('span', { className: 'sw-cand-code' }, item.code),
                item.industry ? h('span', { className: 'sw-cand-meta' }, item.industry) : null,
                h('span', { className: 'sw-cand-tag' }, item.presetName || item.presetId),
                h(
                  'span',
                  { className: 'sw-cand-score', title: t('pick.sortScore') },
                  pickNumber(item.ruleScore ?? item.score),
                ),
                Number.isFinite(item.techScore)
                  ? h(
                      'span',
                      { className: 'sw-cand-tech', title: t('pick.techHint') },
                      `${t('pick.techFace')} ${pickNumber(item.techScore)}${item.band ? ` · ${item.band.zh}` : ''}`,
                    )
                  : null,
              ),
              h(
                'div',
                { className: 'sw-cand-row' },
                h('span', { className: 'sw-cand-label' }, t('pick.reasonRule')),
                h(
                  'span',
                  { className: 'sw-cand-reasons' },
                  (item.reasons || []).length ? (item.reasons || []).join(' · ') : '—',
                ),
              ),
              item.pitch || item.keep
                ? h(
                    'div',
                    { className: 'sw-cand-row' },
                    h('span', { className: 'sw-cand-label' }, t('pick.reasonModel')),
                    item.pitch
                      ? h(
                          'span',
                          { className: 'sw-cand-pitch' },
                          item.pitchSource === 'rules'
                            ? h('span', { className: 'sw-cand-pitch-tag' }, t('pick.pitchRules'))
                            : null,
                          item.pitch,
                        )
                      : h('span', { className: 'sw-hint' }, t('pick.noPitch')),
                  )
                : null,
              !item.keep
                ? h(
                    'div',
                    { className: 'sw-cand-row' },
                    h('span', { className: 'sw-cand-label' }, t('pick.dropReason')),
                    h('span', { className: 'sw-hint' }, item.dropReason || t('pick.dropUnsure')),
                  )
                : null,
            )
          }

          // 自动跑已改为任务：这里显示任务的实际时间与开关状态
          const pickTask = data.pickTask || {}
          const screenTask = pickTask.screen || null
          const trackTask = pickTask.track || null
          const autoTaskHint = screenTask
            ? [
                t('pick.taskPrefix'),
                `${screenTask.scheduleText}${screenTask.enabled === false ? `（${t('pick.taskDisabled')}）` : ''}`,
                trackTask ? `· ${trackTask.scheduleText}${trackTask.enabled === false ? `（${t('pick.taskDisabled')}）` : ''}` : '',
                `· ${t('pick.taskManual')}`,
              ]
                .filter(Boolean)
                .join(' ')
            : t('pick.taskMissing')

          // 规则冲突：error 直接挡住「开始筛选」，warn 只是提示
          const conflicts = pickStudio.conflicts || []
          const conflictText = conflicts
            .filter((item) => item.level === 'error')
            .map((item) => item.text)
            .join('\n')
          const conflictBlock = conflicts.length
            ? h(
                'div',
                { className: 'sw-pick-conflict' },
                ...conflicts.map((item) =>
                  h(
                    'div',
                    { className: 'sw-pick-conflict-row', 'data-level': item.level },
                    h('span', { className: 'sw-pick-conflict-tag' }, item.level === 'error' ? '冲突' : '提示'),
                    h('span', null, item.text),
                  ),
                ),
              )
            : null

          const previewBlock = preview
            ? h(
                'div',
                { className: 'sw-preview' },
                h(
                  'div',
                  { className: 'sw-preview-head' },
                  h('b', {}, t('pick.previewTitle')),
                  h('span', { className: 'sw-hint' }, t('pick.previewHint')),
                  preview.review && preview.review.status === 'partial'
                    ? h(
                        'span',
                        { className: 'sw-hint', title: preview.review.reason },
                        t('pick.reviewPartial'),
                      )
                    : preview.review && preview.review.status !== 'ok'
                      ? h(
                          'span',
                          { className: 'sw-hint', title: preview.review.reason },
                          `${t('pick.reviewLabel')}${preview.review.status}`,
                        )
                      : null,
                  (preview.warnings || []).length
                    ? h(
                        'span',
                        { className: 'sw-hint sw-preview-warn', title: (preview.warnings || []).join('\n') },
                        preview.warnings[0],
                      )
                    : null,
                ),
                h('div', { className: 'sw-cand-list' }, ...preview.candidates.map(renderCandidate)),
                h(
                  'div',
                  { className: 'sw-preview-bar' },
                  h('span', { className: 'sw-hint' }, `${t('pick.selected')} ${choice.length} / ${preview.candidates.length}`),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sw-btn sw-btn-sm sw-btn-ghost',
                      onClick: () => {
                        pickStudio.patch({ preview: null, choice: [] })
                      },
                    },
                    t('pick.cancelPreview'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'sw-btn sw-btn-sm sw-btn-primary',
                      disabled: busy === 'confirm' || !choice.length,
                      onClick: confirmPreview,
                    },
                    `${t('pick.confirmTrack')} (${choice.length})`,
                  ),
                ),
              )
            : null

          const screenView = h(
            'div',
            { className: 'sw-col sw-col-screen', style: { gap: '14px' } },
            h(
              'div',
              { className: 'sw-pick-row' },
              h('div', { className: 'sw-pick-label' }, t('pick.market')),
              h(
                'div',
                { className: 'sw-pick-chips' },
                ...markets.map((item) =>
                  h(
                    'button',
                    {
                      key: item.id,
                      type: 'button',
                      className: 'sw-chip',
                      'data-active': marketIds.includes(item.id) ? 'true' : 'false',
                      onClick: () => toggleMarket(item.id),
                    },
                    `${item.short || item.label || item.id} · ±${item.limitPct}%`,
                  ),
                ),
              ),
            ),
            h(
              'div',
              { className: 'sw-pick-row' },
              h('div', { className: 'sw-pick-label' }, t('pick.presets')),
              h(
                'div',
                { className: 'sw-pick-grid' },
                ...presets.map((preset) => {
                  const active = picked.includes(preset.id)
                  const open = expanded === preset.id
                  return h(
                    'div',
                    {
                      key: preset.id,
                      className: 'sw-preset',
                      'data-active': active ? 'true' : 'false',
                      role: 'checkbox',
                      'aria-checked': active ? 'true' : 'false',
                      tabIndex: 0,
                      onClick: () => togglePreset(preset.id),
                      onKeyDown: (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          togglePreset(preset.id)
                        }
                      },
                    },
                    h(
                      'span',
                      { className: 'sw-preset-head' },
                      h('span', { className: 'sw-preset-tick', 'aria-hidden': 'true' }, active ? '✓' : ''),
                      h('b', {}, preset.name),
                      h('span', { className: 'sw-preset-days' }, `${preset.holdDays[0]}-${preset.holdDays[1]}d`),
                    ),
                    h('div', { className: 'sw-preset-sum' }, preset.summary || preset.desc || ''),
                    h(
                      'div',
                      { className: 'sw-preset-foot' },
                      h('span', {}, `${t('pick.weights')} ${preset.weightsText || ''}`),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'sw-btn sw-btn-sm sw-btn-ghost',
                          onClick: (event) => {
                            event.stopPropagation()
                            setExpanded(open ? '' : preset.id)
                          },
                        },
                        open ? t('pick.hideDetail') : t('pick.detail'),
                      ),
                    ),
                    open
                      ? h(
                          'div',
                          { className: 'sw-preset-cond' },
                          ...(preset.conditions || []).map((line, index) => h('span', { key: index }, `· ${line}`)),
                        )
                      : null,
                  )
                }),
              ),
            ),
            h(
              'div',
              { className: 'sw-pick-row' },
              h('div', { className: 'sw-pick-label' }, t('pick.options')),
              h(
                'div',
                { className: 'sw-col sw-col-screen', style: { gap: '8px' } },
                h(
                  'div',
                  { style: { display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
                  checkLine(t('pick.conceptOnly'), conceptOnly, (value) => {
                    setConceptOnly(value)
                    saveCfg({ conceptOnly: value })
                  }),
                  checkLine(t('pick.excludeBearish'), excludeBearish, (value) => {
                    setExcludeBearish(value)
                    saveCfg({ excludeBearish: value })
                  }),
                  checkLine(t('pick.auto'), autoRun, (value) => {
                    setAutoRun(value)
                    saveCfg({ auto: value })
                  }),
                  h(
                    'label',
                    { style: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
                    h('span', {}, t('pick.limit')),
                    h('input', {
                      type: 'number',
                      min: 1,
                      max: 30,
                      value: limit,
                      style: {
                        width: '56px',
                        padding: '3px 6px',
                        fontSize: '12px',
                        borderRadius: '6px',
                        border: '1px solid var(--dsw-alias-border-l1)',
                        background: 'var(--dsw-alias-bg-base)',
                        color: 'var(--dsw-alias-label-primary)',
                      },
                      onChange: (event) => {
                        const next = Math.max(1, Math.min(30, Number(event.target.value) || 1))
                        setLimit(next)
                        saveCfg({ limit: next })
                      },
                    }),
                  ),
                ),
                h('div', { className: 'sw-hint' }, autoTaskHint),
              ),
            ),
            conflictBlock,
            h(
              'div',
              { className: 'sw-pick-actions' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'sw-btn sw-btn-sm sw-btn-primary',
                  disabled: screenRunning,
                  onClick: runScreen,
                },
                screenRunning ? t('pick.running') : t('pick.run'),
              ),
              error || (pickStudio.error && pickStudio.error !== conflictText)
                ? h('span', { className: 'sw-error' }, error || pickStudio.error)
                : notice
                  ? h('span', { className: 'sw-hint' }, notice)
                  : preview
                    ? h(
                        'span',
                        { className: 'sw-hint' },
                        `${t('pick.runSummary')} ${(pickStudio.elapsed / 1000).toFixed(1)}s`,
                      )
                    : null,
            ),
            previewBlock,
          )

          const batchRows = items.length
            ? items.map((item) => {
                const pending = confirmId === item.id
                return h(
                  'div',
                  {
                    key: item.id,
                    className: 'sw-batch',
                    'data-active': activeId === item.id ? 'true' : 'false',
                    role: 'button',
                    tabIndex: 0,
                    onClick: () => {
                      setRefreshNote('')
                      setRefreshFailed(false)
                      setActiveId(item.id)
                    },
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setActiveId(item.id)
                      }
                    },
                  },
                  h(
                    'div',
                    { className: 'sw-batch-top' },
                    h('span', { className: 'sw-batch-date' }, item.tradeDate || item.id),
                    Number.isFinite(Number(item.score))
                      ? h(
                          'span',
                          { className: 'sw-badge', 'data-tone': pickGradeTone(item.grade) },
                          `${item.grade || '--'} ${pickNumber(item.score)}`,
                        )
                      : null,
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'sw-batch-del',
                        'data-confirm': pending ? 'true' : 'false',
                        title: pending ? t('pick.confirmDelete') : t('pick.delete'),
                        'aria-label': pending ? t('pick.confirmDelete') : t('pick.delete'),
                        onClick: (event) => {
                          event.stopPropagation()
                          removeBatch(item.id)
                        },
                      },
                      pending ? t('pick.confirmDelete') : '✕',
                    ),
                  ),
                  h(
                    'div',
                    { className: 'sw-batch-sub' },
                    h('span', {}, `${item.memberCount} ${t('pick.members')}`),
                    h('span', {}, item.status === 'tracking' ? `T+${item.days}` : t('pick.closed')),
                    Number(item.missingDays) > 0
                      ? h('span', { className: 'sw-miss' }, `缺 ${item.missingDays} 天`)
                      : null,
                    Number.isFinite(Number(item.excess))
                      ? h('span', { className: toneOf(item.excess) }, `超额 ${pickPercent(item.excess)}`)
                      : null,
                  ),
                  h('div', { className: 'sw-batch-sub' }, (item.presetNames || []).join(' / ')),
                )
              })
            : h('div', { className: 'sw-empty' }, h('span', {}, t('pick.empty')), h('span', { className: 'sw-hint' }, t('pick.emptyHint')))

          const batch = detail && detail.batch ? detail.batch : null
          const card = batch && batch.scorecard ? batch.scorecard : null
          const missing = Number(detail && detail.summary && detail.summary.missingDays) || 0

          const detailView = batch
            ? h(
                'div',
                { className: 'sw-pick-main' },
                h(
                  'div',
                  { className: 'sw-pick-card' },
                  h(
                    'div',
                    { className: 'sw-pick-card-head' },
                    h('b', {}, `${batch.tradeDate} · ${(batch.presetNames || []).join(' / ')}`),
                    h(
                      'span',
                      { className: 'sw-badge', 'data-tone': pickGradeTone(card && card.grade) },
                      `${t('pick.grade')} ${(card && card.grade) || '--'} · ${t('pick.score')} ${pickNumber(card && card.score)}`,
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `sw-btn sw-btn-sm${missing > 0 ? '' : ' sw-btn-ghost'}`,
                        disabled: Boolean(busy) || missing <= 0,
                        title: missing > 0 ? `${t('pick.refreshHint')}（缺 ${missing} 天）` : t('pick.refreshIdle'),
                        onClick: refreshBatch,
                      },
                      busy === 'refresh' ? t('pick.refreshing') : t('pick.refresh'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'sw-btn sw-btn-sm sw-btn-ghost',
                        disabled: scoreBusy,
                        title: scoreAt
                          ? `${t('pick.computeScoreHint')} · ${pickMoment(scoreAt)}`
                          : t('pick.computeScoreHint'),
                        onClick: () => computeScores(batch.members),
                      },
                      scoreBusy ? t('pick.computing') : t('pick.computeScore'),
                    ),
                    refreshNote
                      ? h(
                          'span',
                          { className: refreshFailed ? 'sw-error sw-refresh-note' : 'sw-hint sw-refresh-note', title: refreshNote },
                          refreshNote,
                        )
                      : null,
                    h('span', { className: 'sw-hint' }, batch.trigger === 'auto' ? t('pick.triggerAuto') : t('pick.triggerManual')),
                  ),
                  h(
                    'div',
                    { className: 'sw-metric-grid' },
                    h(PickMetric, { label: `${t('pick.pool')}`, value: pickNumber(batch.poolSize) }),
                    h(PickMetric, { label: t('pick.afterGate'), value: pickNumber(batch.candidateCount) }),
                    h(PickMetric, { label: t('pick.members'), value: pickNumber((batch.members || []).length) }),
                    h(PickMetric, {
                      label: `T+${card ? card.days : 0} 超额`,
                      value: pickPercent(card && card.current ? card.current.excess : null),
                    }),
                    h(PickMetric, {
                      label: t('pick.hit'),
                      value: pickNumber(card && card.current ? card.current.hitRate : null, 0, '%'),
                    }),
                    h(PickMetric, {
                      // 两个基准都要露出来：只显示中证 500 时，超额 2000 那一列就无从对照
                      label: t('pick.benchBoth'),
                      value: `${pickNumber(batch.bench && batch.bench.csi500 && batch.bench.csi500.at, 0)} / ${pickNumber(
                        batch.bench && batch.bench.cni2000 && batch.bench.cni2000.at,
                        0,
                      )}`,
                    }),
                  ),
                  batch.review && batch.review.status === 'degraded'
                    ? h('div', { className: 'sw-hint' }, `模型复核降级：${batch.review.reason || ''}`)
                    : null,
                  card && Number.isFinite(card.costPct)
                    ? h(
                        'div',
                        { className: 'sw-hint' },
                        `已扣成本 ${pickNumber(card.costPct, 2, '%')} · 入场 ${
                          Number.isFinite(card.executedShare) ? Math.round(card.executedShare * 100) : 100
                        }% 按 T+1 开盘 · 同池等权 ${
                          Number.isFinite(card.current && card.current.poolExcess)
                            ? pickPercent(card.current.poolExcess)
                            : '待跟踪'
                        }`,
                      )
                    : null,
                  card && card.current && Number(card.current.missingBench) > 0
                    ? h(
                        'div',
                        { className: 'sw-hint' },
                        t('pick.missingBench').replace(
                          '{count}',
                          String(Number(card.current.missingBench)),
                        ),
                      )
                    : null,
                ),
                h(
                  'div',
                  { className: 'sw-pick-card' },
                  h(
                    'div',
                    { className: 'sw-pick-table' },
                    h(
                      'div',
                      { className: 'sw-pick-trow sw-pick-thead' },
                      h('span', {}, t('pick.colIndex')),
                      h('span', {}, t('pick.colName')),
                      h('span', {}, t('pick.presetCol')),
                      h('span', {}, t('pick.colReason')),
                      h('span', {}, t('pick.sortScore')),
                      h(
                        'span',
                        {
                          className: 'sw-pick-th2',
                          title: `${t('pick.historyHint')}${batch.tradeDate ? ` · ${batch.tradeDate}` : ''}`,
                        },
                        h('em', {}, t('pick.historyScore')),
                        h('em', {}, batch.tradeDate ? pickDayLabel(batch.tradeDate) : '--'),
                      ),
                      h(
                        'span',
                        {
                          className: 'sw-pick-th2',
                          title: scoreAt
                            ? `${t('pick.manualHint')} · ${pickMoment(scoreAt)}`
                            : t('pick.manualHint'),
                        },
                        h('em', {}, t('pick.manualScore')),
                        h('em', {}, scoreAt ? pickMoment(scoreAt).slice(0, 5) : '--'),
                      ),
                      h('span', {}, t('pick.entry')),
                      // 收益是「截至哪一天」的收盘价，不写日期容易被当成实时值
                      h('span', {}, card && card.current && card.current.d ? `${t('pick.return')} · ${pickDayLabel(card.current.d)}` : t('pick.return')),
                      h('span', {}, ''),
                    ),
                    ...(batch.members || []).map((member, memberIndex) => {
                      const series = pickSeries(batch, member)
                      const last = series.length ? series[series.length - 1] : null
                      const latest = last ? last.p : null
                      // 筛选批次时留档的技术面分（±100）；老批次没有 techScore 字段但有 band，
                      // 此时的 score 就是当年那份 ±100 技术面分（无技术面时无 band）
                      const histScore = Number.isFinite(member.techScore)
                        ? member.techScore
                        : member.band && Number.isFinite(member.score)
                          ? member.score
                          : null
                      const histBand = member.band || (histScore != null ? bandOf(histScore) : null)
                      // 最近一次手工计算的分数（只在当前页面生效，不写回批次）
                      const manualRow = scores[member.code] || null
                      const manualScore = manualRow && Number.isFinite(manualRow.score) ? manualRow.score : null
                      const manualBand = manualScore != null ? manualRow.band || bandOf(manualScore) : null
                      const gross =
                        Number.isFinite(latest) && Number.isFinite(member.entryPrice) && member.entryPrice > 0
                          ? (latest / member.entryPrice - 1) * 100
                          : null
                      return h(
                        'div',
                        { key: member.code, className: 'sw-pick-trow' },
                        h('span', {}, String(member.rank || '')),
                        h(
                          'div',
                          { className: 'sw-pick-name' },
                          h('b', {}, member.name || member.code),
                          h('span', {}, `${member.code}${member.industry ? ` · ${member.industry}` : ''}`),
                        ),
                        h(
                          'span',
                          { className: 'sw-pick-rule', title: `${member.presetName || member.presetId || '--'}${member.presetVersion ? ` v${member.presetVersion}` : ''}` },
                          h('span', { className: 'sw-pick-rule-name' }, member.presetName || member.presetId || '--'),
                          member.presetVersion ? h('em', { className: 'sw-rule-ver' }, 'v' + member.presetVersion) : null,
                        ),
                        h('span', { className: 'sw-pick-reason', title: (member.reasons || []).join('，') }, (member.reasons || []).join('，') || '--'),
                        h('span', { className: 'sw-pick-score-main' }, pickNumber(member.ruleScore ?? member.score)),
                        h(
                          'div',
                          {
                            className: 'sw-pick-myscore',
                            style: scoreTone(histScore),
                            title:
                              histScore != null
                                ? `${histBand ? histBand.zh : ''} · ${t('pick.historyHint')}${batch.tradeDate ? ` · ${batch.tradeDate}` : ''}`
                                : t('pick.historyHint'),
                          },
                          histScore != null
                            ? [
                                h('b', { key: 's' }, `${histScore > 0 ? '+' : ''}${histScore}`),
                                h('em', { key: 'a' }, histBand ? histBand.zh : bandOf(histScore).zh),
                              ]
                            : '—',
                        ),
                        h(
                          'div',
                          {
                            className: 'sw-pick-myscore',
                            style: manualScore != null ? scoreTone(manualScore) : undefined,
                            title: manualRow
                              ? manualRow.error
                                ? `${manualRow.error}${scoreAt ? ` · ${pickMoment(scoreAt)}` : ''}`
                                : `${manualBand ? manualBand.zh : ''}${manualRow.summary ? ` · ${manualRow.summary}` : ''}${scoreAt ? ` · ${pickMoment(scoreAt)}` : ''}`
                              : t('pick.noManualScore'),
                          },
                          manualScore != null
                            ? [
                                h('b', { key: 's' }, `${manualScore > 0 ? '+' : ''}${manualScore}`),
                                h('em', { key: 'a' }, manualBand ? manualBand.zh : bandOf(manualScore).zh),
                              ]
                            : '—',
                        ),
                        h('span', {}, pickNumber(member.entryPrice, 2)),
                        h(
                          'div',
                          { className: 'sw-tip', 'data-up': memberIndex >= 4 ? 'true' : 'false' },
                          h(
                            'span',
                            { className: Number.isFinite(gross) ? toneOf(gross) : '' },
                            Number.isFinite(latest) ? `${pickNumber(latest, 2)} (${pickPercent(gross)})` : '--',
                          ),
                          Number.isFinite(latest)
                            ? h(
                                'div',
                                { className: 'sw-tip-body' },
                                h('div', { className: 'sw-tip-head' }, `${member.name || member.code} · 建仓 ${batch.tradeDate}`),
                                h(PickSpark, { series, entry: member.entryPrice }),
                                h(
                                  'div',
                                  { className: 'sw-tip-foot' },
                                  `入池 ${pickNumber(member.entryPrice, 2)} → 最新 ${pickNumber(latest, 2)}（${pickPercent(gross)}）`,
                                ),
                                h(
                                  'div',
                                  { className: 'sw-tip-foot' },
                                  series.length > 1 ? `${series.length} 个交易日 · ${series[0].d} → ${last.d}` : '还没有收盘数据，收盘后自动补',
                                ),
                              )
                            : null,
                        ),
                        h(
                          'button',
                          {
                            className: 'sw-pick-add',
                            type: 'button',
                            disabled: watched.has(member.code) || !onAddStock,
                            title: watched.has(member.code) ? t('pick.addedWatch') : t('pick.addToWatch'),
                            'aria-label': watched.has(member.code) ? t('pick.addedWatch') : t('pick.addToWatch'),
                            onClick: () => onAddStock && onAddStock(member.code),
                          },
                          watched.has(member.code) ? '✓' : '+',
                        ),
                      )
                    }),
                  ),
                ),
                batch.report
                  ? h(
                      'div',
                      { className: 'sw-pick-card' },
                      h(
                        'div',
                        { className: 'sw-report-head' },
                        h('b', {}, t('pick.reportTitle')),
                        h(
                          'span',
                          { className: 'sw-hint' },
                          `${t('pick.reportTemplate')}${batch.report.templateName || '选股报告'} · ${pickMoment(batch.report.at)}`,
                        ),
                        h(
                          'button',
                          {
                            className: 'sw-btn sw-btn-sm sw-btn-ghost',
                            onClick: () => setReportOpen((value) => !value),
                          },
                          reportOpen ? t('pick.hideDetail') : t('pick.detail'),
                        ),
                      ),
                      reportOpen ? h('pre', { className: 'sw-report-pre' }, batch.report.output || '') : null,
                    )
                  : null,
                (batch.warnings || []).length
                  ? h(
                      'div',
                      { className: 'sw-pick-card' },
                      h('div', { className: 'sw-pick-card-head' }, h('b', {}, '提示')),
                      ...(batch.warnings || []).map((line, index) => h('div', { key: index, className: 'sw-hint' }, line)),
                    )
                  : null,
              )
            : h('div', { className: 'sw-empty' }, h('span', {}, t('pick.empty')), h('span', { className: 'sw-hint' }, t('pick.emptyHint')))

          const batchesView = h(
            'div',
            { className: 'sw-pick-split' },
            h('div', { className: 'sw-pick-list' }, ...(Array.isArray(batchRows) ? batchRows : [batchRows])),
            detailView,
          )

          const perfRows = perf && perf.presets ? perf.presets : []
          const scoreView = h(
            'div',
            { className: 'sw-pick-main' },
            h(
              'div',
              { className: 'sw-pick-card' },
              h(
                'div',
                { className: 'sw-pick-card-head' },
                h('b', {}, '按规则的成绩'),
                h('span', { className: 'sw-hint' }, '样本少于 8 只时只提示、不给结论'),
              ),
              perfRows.length
                ? h(
                    'div',
                    { className: 'sw-pick-table' },
                    h(
                      'div',
                      { className: 'sw-pick-trow sw-pick-thead', style: { gridTemplateColumns: 'minmax(0,240px) 44px 52px 52px 64px 64px 140px 1fr' } },
                      h('span', {}, t('pick.presetCol')),
                      h('span', {}, '批次'),
                      h('span', {}, '样本'),
                      h('span', {}, t('pick.hit')),
                      h('span', {}, '均值超额'),
                      h('span', {}, '最差'),
                      h('span', {}, t('pick.advice')),
                    ),
                    ...perfRows.map((row) =>
                      h(
                        'div',
                        { key: row.presetId, className: 'sw-pick-trow', style: { gridTemplateColumns: 'minmax(0,240px) 44px 52px 52px 64px 64px 140px 1fr' } },
                        h('span', {}, row.name),
                        h('span', {}, pickNumber(row.batches)),
                        h('span', {}, pickNumber(row.samples)),
                        h('span', {}, pickNumber(row.hitRate, 0, '%')),
                        h('span', { className: Number.isFinite(row.avgExcess) ? toneOf(row.avgExcess) : '' }, pickPercent(row.avgExcess)),
                        h('span', { className: Number.isFinite(row.worstExcess) ? toneOf(row.worstExcess) : '' }, pickPercent(row.worstExcess)),
                        h(
                          'div',
                          { style: { display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 } },
                          h(
                            'span',
                            { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' } },
                            row.samples < 8
                              ? t('pick.insufficient')
                              : row.avgExcess >= 1
                              ? t('pick.adviceKeep')
                              : row.avgExcess <= -1
                              ? t('pick.adviceTighten')
                              : t('pick.adviceKeep'),
                          ),
                          h(
                            'span',
                            { className: 'sw-hint', style: { fontSize: '10px', whiteSpace: 'nowrap' } },
                            row.significance && row.significance.n
                              ? `n=${row.significance.n}${
                                  row.significance.verdict === 'insufficient'
                                    ? ' · 不给结论'
                                    : Number.isFinite(row.significance.t)
                                    ? ` · t=${row.significance.t}`
                                    : ''
                                }`
                              : '',
                          ),
                        ),
                      ),
                    ),
                  )
                : h('div', { className: 'sw-hint' }, '还没有可统计的批次。'),
            ),
          )

          // P2：评级校准（评级是否真的能预测收益）与数据漂移（本期分数能否与过去比）。
          const calibrationRows = perf && Array.isArray(perf.calibration) ? perf.calibration : []
          const calibrationCols = '64px 52px 52px 80px 1fr'
          const calibrationCard = calibrationRows.length
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.calibration')),
                  h('span', { className: 'sw-hint' }, t('pick.calibHint')),
                ),
                h(
                  'div',
                  { className: 'sw-pick-table' },
                  h(
                    'div',
                    { className: 'sw-pick-trow sw-pick-thead', style: { gridTemplateColumns: calibrationCols } },
                    h('span', {}, t('pick.gradeCol')),
                    h('span', {}, t('pick.batchesCol')),
                    h('span', {}, t('pick.hit')),
                    h('span', {}, t('pick.calibExcess')),
                    h('span', {}, ''),
                  ),
                  ...calibrationRows.map((row) =>
                    h(
                      'div',
                      { key: row.grade, className: 'sw-pick-trow', style: { gridTemplateColumns: calibrationCols } },
                      h(
                        'span',
                        {},
                        h('span', { className: 'sw-badge', 'data-tone': pickGradeTone(row.grade) }, row.grade),
                      ),
                      h('span', {}, pickNumber(row.batches)),
                      h('span', {}, Number.isFinite(row.hitRate) ? `${row.hitRate}%` : '--'),
                      h(
                        'span',
                        { className: Number.isFinite(row.avgExcess) ? toneOf(row.avgExcess) : '' },
                        pickPercent(row.avgExcess),
                      ),
                      h(
                        'span',
                        { className: 'sw-hint', style: { fontSize: '10.5px', whiteSpace: 'nowrap' } },
                        row.enough ? '' : t('pick.calibThin'),
                      ),
                    ),
                  ),
                ),
              )
            : null

          const driftInfo = perf && perf.drift ? perf.drift : null
          const driftCard = driftInfo
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.drift')),
                  h('span', { className: 'sw-hint' }, t('pick.driftHint')),
                ),
                h(
                  'div',
                  { className: 'sw-hint' },
                  `${driftInfo.from} → ${driftInfo.to} · PSI ${pickNumber(driftInfo.max, 2)} · ${t(
                    `pick.drift.${driftInfo.level || 'unknown'}`,
                  )} · 60 日 ${pickNumber(driftInfo.chg60, 2)} / 换手 ${pickNumber(driftInfo.turnoverRate, 2)} / 成交额 ${pickNumber(
                    driftInfo.amount,
                    2,
                  )}`,
                ),
              )
            : null

          // P2 规则版本对比：同一条规则改过阈值后，按版本分开统计。
          const versionRows = perf && Array.isArray(perf.ruleVersions) ? perf.ruleVersions : []
          const versionCard = versionRows.length
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.ruleVersion')),
                  h('span', { className: 'sw-hint' }, t('pick.ruleVersionHint')),
                ),
                h(
                  'div',
                  { className: 'sw-pick-table' },
                  h(
                    'div',
                    { className: 'sw-pick-trow sw-pick-thead', style: { gridTemplateColumns: '96px 44px 52px 52px 52px 80px 1fr' } },
                    h('span', {}, t('pick.ruleCol')),
                    h('span', {}, t('pick.versionCol')),
                    h('span', {}, t('pick.batchesCol')),
                    h('span', {}, t('pick.samplesCol')),
                    h('span', {}, t('pick.hit')),
                    h('span', {}, t('pick.calibExcess')),
                    h('span', {}, ''),
                  ),
                  ...versionRows.map((row) =>
                    h(
                      'div',
                      {
                        key: `${row.presetId}@${row.version}`,
                        className: 'sw-pick-trow',
                        style: { gridTemplateColumns: '96px 44px 52px 52px 52px 80px 1fr' },
                      },
                      h('span', {}, row.name),
                      h('span', { className: 'sw-hint' }, `v${row.version}`),
                      h('span', {}, pickNumber(row.batches)),
                      h('span', {}, pickNumber(row.samples)),
                      h('span', {}, Number.isFinite(row.hitRate) ? `${row.hitRate}%` : '--'),
                      h(
                        'span',
                        { className: Number.isFinite(row.avgExcess) ? toneOf(row.avgExcess) : '' },
                        pickPercent(row.avgExcess),
                      ),
                      h('span', {}, ''),
                    ),
                  ),
                ),
              )
            : null

          // P2：出场策略对比与因子 IC，同样是「已有批次」的切片，不重跑筛选。
          const exitRows = perf && Array.isArray(perf.exitPolicies) ? perf.exitPolicies : []
          const exitCard = exitRows.length
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.exitPolicy')),
                  h('span', { className: 'sw-hint' }, t('pick.exitPolicyHint')),
                ),
                h(
                  'div',
                  { className: 'sw-pick-table' },
                  h(
                    'div',
                    { className: 'sw-pick-trow sw-pick-thead', style: { gridTemplateColumns: '96px 52px 52px 80px 1fr' } },
                    h('span', {}, t('pick.exitPolicy')),
                    h('span', {}, t('pick.batchesCol')),
                    h('span', {}, t('pick.hit')),
                    h('span', {}, t('pick.calibExcess')),
                    h('span', {}, ''),
                  ),
                  ...exitRows.map((row) =>
                    h(
                      'div',
                      { key: row.id, className: 'sw-pick-trow', style: { gridTemplateColumns: '96px 52px 52px 80px 1fr' } },
                      h('span', {}, t(`pick.exit.${row.id}`)),
                      h('span', {}, pickNumber(row.batches)),
                      h('span', {}, Number.isFinite(row.hitRate) ? `${row.hitRate}%` : '--'),
                      h(
                        'span',
                        { className: Number.isFinite(row.avgExcess) ? toneOf(row.avgExcess) : '' },
                        pickPercent(row.avgExcess),
                      ),
                      h('span', {}, ''),
                    ),
                  ),
                ),
              )
            : null

          const icRows = perf && Array.isArray(perf.factorIc) ? perf.factorIc : []
          const sensitivityRows = perf && Array.isArray(perf.sensitivity) ? perf.sensitivity : []
          const icCard = icRows.length
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.factorIc')),
                  h('span', { className: 'sw-hint' }, t('pick.factorIcHint')),
                ),
                h(
                  'div',
                  { className: 'sw-pick-table' },
                  h(
                    'div',
                    { className: 'sw-pick-trow sw-pick-thead', style: { gridTemplateColumns: '96px 52px 64px 56px 1fr' } },
                    h('span', {}, t('pick.exitPolicy')),
                    h('span', {}, t('pick.batchesCol')),
                    h('span', {}, 'IC'),
                    h('span', {}, 't'),
                    h('span', {}, t('pick.sensitivity')),
                  ),
                  ...icRows.map((row) =>
                    h(
                      'div',
                      { key: row.factor, className: 'sw-pick-trow', style: { gridTemplateColumns: '96px 52px 64px 56px 1fr' } },
                      h('span', {}, t(`pick.factor.${row.factor}`)),
                      h('span', {}, pickNumber(row.batches)),
                      h('span', { className: Number.isFinite(row.ic) ? toneOf(row.ic) : '' }, pickNumber(row.ic, 3)),
                      h('span', {}, row.significant ? t('pick.significant') : t('pick.notSignificant')),
                      h('span', {}, ''),
                    ),
                  ),
                  ...sensitivityRows.map((row) =>
                    h(
                      'div',
                      { key: `top${row.topN}`, className: 'sw-pick-trow', style: { gridTemplateColumns: '96px 52px 64px 56px 1fr' } },
                      h('span', {}, `${t('pick.topN')} ${row.topN}`),
                      h('span', {}, pickNumber(row.batches)),
                      h(
                        'span',
                        { className: Number.isFinite(row.avgExcess) ? toneOf(row.avgExcess) : '' },
                        pickPercent(row.avgExcess),
                      ),
                      h('span', {}, Number.isFinite(row.hitRate) ? `${row.hitRate}%` : '--'),
                      h('span', {}, ''),
                    ),
                  ),
                ),
              )
            : null

          const tipStats = perf && perf.tipStats ? perf.tipStats : null
          const tipKindRows = tipStats && Array.isArray(tipStats.byKind) ? tipStats.byKind : []
          const tipWeekRows = tipStats && Array.isArray(tipStats.byWeek) ? tipStats.byWeek : []
          const tipKindLabel = (kind) =>
            kind === 't-trade' ? t('pick.tipTTrade') : kind === 'trim' ? t('pick.tipTrim') : t('pick.tipAdd')
          const tipTable = (headLabel, rows, labelOf) => [
            h(
              'div',
              { key: `head-${headLabel}`, className: 'sw-pick-trow sw-pick-thead', style: { gridTemplateColumns: '140px 64px 72px 1fr' } },
              h('span', {}, headLabel),
              h('span', {}, t('pick.samplesCol')),
              h('span', {}, t('pick.hit')),
              h('span', {}, t('pick.tipAvg')),
            ),
            ...rows.map((row) =>
              h(
                'div',
                { key: `${headLabel}:${labelOf(row)}`, className: 'sw-pick-trow', style: { gridTemplateColumns: '140px 64px 72px 1fr' } },
                h('span', {}, labelOf(row)),
                h('span', {}, pickNumber(row.n)),
                h('span', {}, Number.isFinite(row.hitRate) ? `${row.hitRate}%` : '--'),
                h('span', { className: Number.isFinite(row.avgRet) ? toneOf(row.avgRet) : '' }, pickNumber(row.avgRet, 2, '%')),
              ),
            ),
          ]
          const tipCard = tipStats
            ? h(
                'div',
                { className: 'sw-pick-card' },
                h(
                  'div',
                  { className: 'sw-pick-card-head' },
                  h('b', {}, t('pick.tipStats')),
                  h('span', { className: 'sw-hint' }, t('pick.tipStatsHint')),
                ),
                tipKindRows.some((row) => row.n > 0) || tipWeekRows.length
                  ? h(
                      'div',
                      { className: 'sw-pick-table' },
                      ...tipTable(t('pick.tipKind'), tipKindRows, (row) => tipKindLabel(row.kind)),
                      ...(tipWeekRows.length ? tipTable(t('pick.tipWeek'), tipWeekRows, (row) => row.week) : []),
                    )
                  : h('div', { className: 'sw-hint' }, t('pick.tipEmpty')),
              )
            : null

          return h(
            'div',
            { className: 'sw-pick' },
            subTabs,
            error ? h('div', { className: 'sw-error' }, error) : null,
            !error && sub !== 'screen' && notice ? h('div', { className: 'sw-hint' }, notice) : null,
            sub === 'screen'
              ? screenView
              : sub === 'batches'
              ? batchesView
              : sub === 'rules'
              ? rulesView
              : h('div', { className: 'sw-pick-main' }, scoreView, calibrationCard, tipCard, versionCard, driftCard, exitCard, icCard),
          )
        }

        /**
         * Last-resort guard: a render error inside the panel shows a readable
         * message instead of blanking the slot entry.
         */
        class PanelBoundary extends React.Component {
          constructor(props) {
            super(props)
            this.state = { error: null }
          }

          static getDerivedStateFromError(error) {
            return { error }
          }

          componentDidCatch(error) {
            console.error('stock-watch panel render failed', error)
          }

          render() {
            if (this.state.error) {
              const message = this.state.error && this.state.error.message ? this.state.error.message : String(this.state.error)
              return h(
                'div',
                { className: 'sw-root' },
                h('style', {}, CSS),
                h(
                  'div',
                  { className: 'sw-detail' },
                  h('div', { className: 'sw-empty' }, h('span', { style: { fontWeight: 600 } }, t('app.title')), h('span', {}, message)),
                ),
              )
            }
            return this.props.children
          }
        }

        function SafePanel() {
          return h(PanelBoundary, null, h(RadarPage))
        }

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: 'stock-watch',
              order: 20,
              label: () => t('nav.label'),
            },
            SidebarIcon,
          ),
        )

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: 'stock-watch',
            },
            SafePanel,
          ),
        )
      },
    }
  },
})
