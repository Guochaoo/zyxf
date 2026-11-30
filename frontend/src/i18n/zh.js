// 简体中文文案基准。
// i18next 字典：key 分层按域组织（app / menu / browse / auth / dashboard / about /
// disclosure / settings / aiSearch / kg / search / tree / notice / toast /
// upload / preview / footer / common）。
const zh = {
  app: {
    title: '仲英学辅',
    brand: '仲英学辅资料库',
    loading: '加载中...',
    collapsedSidebar: '收起侧边栏',
    expandSidebar: '展开侧边栏',
    account: {
      guestName: '未登录',
      guestSub: '游客',
      defaultName: '用户',
      admin: '管理员',
      normalUser: '普通用户',
    },
  },
  menu: {
    library: '资料库',
    libraryAria: '浏览资料库',
    dashboard: '统计面板',
    dashboardAria: '查看统计仪表盘',
    about: '关于我们',
    aboutAria: '了解仲英书院学业辅导中心',
    disclosure: '公示栏',
    disclosureAria: '查看讲座计划、编写计划与经费支出',
    dzhz: '岱宗盒子',
    dzhzAria: '查看岱宗盒子介绍页',
    status: '服务状态',
    statusAria: '在新标签页打开服务状态页（外部站点）',
    toggleOpen: '菜单',
    toggleClose: '关闭',
    openAria: '打开菜单',
    closeAria: '关闭菜单',
    noItems: '暂无内容',
    officialChannels: '官方渠道',
    settings: '设置',
    login: '登录',
    logout: '退出登录',
    currentAccount: '当前账户',
  },
  browse: {
    defaultSort: '默认',
    name: '名称',
    time: '时间',
    size: '大小',
    refresh: '刷新（同步远端资料库）',
    upload: '上传',
    empty: '此文件夹为空',
    colName: '名称',
    colSize: '大小',
    colModified: '修改时间',
    colAction: '操作',
    filesLabel: '文件',
    foldersLabel: '文件夹',
    syncDone: '同步完成',
    // 明细放副行（13px，可两行），主行只留 4 个字，避免被单行省略号截断（见 Toast.css）
    syncDetail: '新增 {{folders}} 个文件夹 / {{files}} 个文件，清理 {{removed}} 个失效文件',
    // IMPROVE-26：目录剪枝与文件增删分开表述，混在一句里会被误读成「动了文件」
    syncPrunedFolders: '清理 {{count}} 个空文件夹',
    syncNone: '无新增、无清理',
    confirmDeleteFolder: '确认删除文件夹「{{name}}」及其所有内容？此操作不可恢复。',
    confirmDeleteFile: '确认删除文件「{{name}}」？',
    // IMPROVE-55：删除确认改用站内 ConfirmDialog 的标题。
    deleteFolderTitle: '删除文件夹',
    deleteFileTitle: '删除文件',
    moving: '正在移动「{{name}}」',
    rename: '重命名',
    createFolder: '新建文件夹',
    newFolderName: '新建文件夹',
    download: '下载',
    openFolder: '打开文件夹',
    deleteError: '删除失败',
    createError: '新建失败',
    syncError: '同步失败',
    renameError: '重命名失败',
    moveError: '移动失败',
    dragSortHint: ' — 在行的上/下边缘可插入排序，拖到文件夹中部可移入',
    dragMoveHint: ' — 拖到左侧目录中的文件夹',
  },
  auth: {
    welcome: '欢迎回来',
    welcomeSub: '输入用户名或邮箱登录',
    register: '注册账号',
    registerSub: '使用邮箱验证码注册普通用户账号',
    usernameOrEmail: '用户名或邮箱',
    pwd: '密码',
    username: '用户名',
    email: '邮箱',
    emailCode: '邮箱验证码',
    login: '登录',
    registerBtn: '注册',
    getCode: '获取验证码',
    resend: '{{s}}s 后重发',
    noAccount: '还没有账号？',
    haveAccount: '已有账号？',
    goRegister: '注册账号',
    goLogin: '去登录',
    back: '返回',
    backHome: '返回首页',
    loginFail: '登录失败',
    registerFail: '注册失败',
    codeSendFail: '验证码发送失败',
    pwdHide: '隐藏密码',
    pwdShow: '显示密码',
    // 提交按钮的加载态文案。中英构词方式不同（中文「X中…」/ 英文动词 -ing），
    // 故各自独立成键，不再用「取前两字 + 后缀」拼接（该拼接会把英文拼坏）。
    loginLoading: '登录中…',
    registerLoading: '注册中…',
    brandTitle1: '让',
    brandTitle2: '知识',
    brandTitle3: '有序流动',
    brandSlogan: '整理学习资料，检索所需内容，与同学共享优质资源',
    providedBy: '由 仲英书院学业辅导中心 提供',
    brandAlt: '仲英学辅',
  },
  dashboard: {
    title: '统计面板',
    downloadHeatmap: '下载热力图',
    heatmapCell: '{{date}}：{{count}} 次下载',
    recentUploads: '近期上传',
    recentDownloads: '近期下载',
    typeDist: '类型分布',
    files: '个文件',
    times: '次',
    peak: '峰值 {{count}} 次',
    todayDl: '{{count}} 次下载',
    todayUp: '{{count}} 次上传',
    // 卡片首行最右侧的累计口径（目前只有下载有可靠数据，上传不显示）。
    totalDl: '累计下载 {{count}} 次',
    download: '下载',
    upload: '上传',
    noData: '暂无数据',
    // 类型分布卡片：'· 共 <大小>' 与「+N 类」原先硬编码在组件里。
    sizeAndTotal: '共 {{size}}',
    moreTypes: '+{{count}} 类',
    downloads: '下载量',
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    heatmapLegendLow: '少',
    heatmapLegendHigh: '多',
    vsYesterday: 'vs 昨日',
    // 热力图月份轴：按下标取用（1 月 = 下标 0），避免各处自行拼「N月」。
    monthShort: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
  },
  about: {
    tag: '仲英学辅',
    title: '我们做了什么',
    sub: '资料 · 讲座 · 答疑',
    pitch: '仲英书院学业辅导中心面向书院同学开展学业支持工作，把课程资料、朋辈经验和辅导方法沉淀为可持续的学习支持体系，让每一位同学都能获得更清晰、更持久的学习帮助。',
    joinUs: '加入我们',
    category: '分类',
    marquee: [
      { name: '期末复习', icon: 'code' },
      { name: '新生导航', icon: 'dots' },
      { name: '朋辈互助', icon: 'circle-ring' },
      { name: '资料共建', icon: 'arrow' },
      { name: '答疑辅导', icon: 'wave-circle' },
      { name: '专题分享', icon: 'lines' },
      { name: '经验交流', icon: 'bolt' },
      { name: '学业支持', icon: 'plus' },
    ],
    caseStudies: [
      { title: '期末讲座', category: '学业支持 · 期末辅导' },
      { title: '新生导航', category: '入学指导 · 校园适应' },
      { title: '朋辈互助', category: '学习互助 · 经验分享' },
      { title: '资料共建', category: '资料库建设 · 知识沉淀' },
    ],
  },
  // 公示栏（/disclosure）。骨架文案 + 三节的样例内容都住在这里：
  // items 数组与 pages/Disclosure/data.js 里的结构性字段（时间 / 金额 / 进度）
  // 按**下标**对齐，增删条目时两边必须一起改。
  disclosure: {
    title: '公示栏',
    // 四节区块头右上角只印这一句（时间由 data.js 的 UPDATED_AT 给出，走 Intl 格式化）；
    // 以前的「学期 / 学年 · 共 N 场（项 / 笔）」与页脚的口径说明都已按需求删除。
    updated: '更新于 {{time}}',
    status: {
      open: '报名中',
      done: '已结束',
    },
    sections: {
      lectures: { title: '讲座计划' },
      plans: { title: '资料编写计划' },
      // 目录与区块头共用同一份文案（序号由页面给出），标题一律不带装饰字符
      courseGuide: { title: '书院课程指南共建计划' },
      // 「本网站」：这一节记的是本站（服务器 / 域名 / 存储等）自己的开销，不是书院活动经费
      expenses: { title: '本网站经费支出' },
    },
    lectures: {
      speakerLabel: '主讲 {{name}}',
      // 列表下方的小字：面向同学征集下一场分享（不是某一条记录，故放在 items 之外）
      invite: '如果有同学有意愿也认为自己有能力做讲座分享，欢迎私聊学粉群管理或群主。',
      // 与学生提供的通知原文一致（时间 / 时长 / 地点 / 主讲见 data.js 与这里的下标对齐）。
      // 第三场线上线下同时进行，地址里的分隔用「/」，避免和行内元信息的「·」混淆。
      items: [
        { title: '学习经验分享会', place: '主A-102（线下）/ 腾讯会议 363-705-194', speaker: '邱天' },
        {
          title: '全国大学生电子设计竞赛经验分享会',
          place: '主A104（线下，本次讲座无线上形式）',
          speaker: '信息2404 刘文昊、王梓辰、江周夏',
        },
        {
          title: '线性代数期中考前复习讲座',
          place: '主楼D204',
          speaker: '自动化2502 刘其霖、自动化2501 邱天',
        },
      ],
    },
    // 资料编写计划。内容来源：编写组 2026-2027 年度工作计划「工作安排」。
    // 四列就是文档要求的四项：资料名 / 预计完成时间 / 志愿者人数（不含审核）/ 工资。
    // 进度与状态不在这里——计划本身没有百分比，别为了好看编一个。
    plans: {
      columns: {
        item: '资料名称',
        time: '预计完成时间',
        people: '志愿者人数',
        pay: '工资',
      },
      items: [
        { title: '高数小助手', time: '12 月末之前', people: '3 人', pay: '共 ¥1,300' },
        { title: '线代小助手', time: '12 月末之前', people: '3 人', pay: '共 ¥800' },
        { title: '离散数学小助手', time: '12 月末之前', people: '3 人', pay: '共 ¥1,200' },
        { title: '习题集整理', time: '12 月末之前', people: '2 人', pay: '按标准计算' },
        { title: '大物下作业解析', time: '12 月末之前', people: '4 人', pay: '每人 ¥80' },
        { title: '数据结构小助手', time: '12 月末之前', people: '6 人', pay: '共 ¥875' },
        { title: '电路电子学小助手', time: '12 月末之前', people: '4 人', pay: '共 ¥1,125' },
        { title: '工图小助手', time: '12 月末之前', people: '暂定', pay: '暂定' },
        { title: '复变函数小助手', time: '12 月末之前', people: '3 人', pay: '共 ¥750' },
        { title: '模电小助手', time: '12 月末之前', people: '4 人', pay: '共 ¥750' },
        // 「书院课程指南共建计划」与「组长小助手」都不在这里：前者有自己的区块（03），
        // 人数 / 时间 / 奖励都在那一节里；后者已按需求删除（区块头的「共 N 项」跟着实际条数走）。
      ],
    },
    // 课程指南共建计划。内容来自编写组的公开征集通知，但**通知原文是口头语的口语稿**
    // （「同学们可以……附带上自己的班级……」），公示栏是正式桌面，这里按书面语重写：
    // 一律用「可 / 请 / 经审核通过后」，不用第二人称祈使句。
    // 投稿邮箱在 pages/Disclosure/data.js（属数据不属文案）；奖励金额留在字典里当展示串
    // （与上面「工资」列同一做法——¥200 走 Intl 会渲染成 ¥200.00，整数报酬不想要分位）。
    courseGuide: {
      lead: '本计划面向书院各专业，整理一套实用的课程与竞赛指南，为课程学习与竞赛备赛提供参考。',
      guide: {
        title: '课程指南',
        intro: '面向各专业核心课程，重点整理以下内容：',
        items: [
          '课程主要内容与学习重点',
          '平时成绩、实验、期中、期末等考核方式',
          '推荐学习方法与复习经验',
          '教材、网课、习题、笔记等学习资源',
          '常见难点与容易踩坑之处',
        ],
      },
      contest: {
        title: '竞赛指南',
        intro: '面向书院学生常参加的竞赛，重点整理以下内容：',
        items: [
          '竞赛内容、赛制与适合人群',
          '参赛所需的基础能力',
          '组队与分工建议',
          '备赛时间安排与学习路线',
          '往届经验、优秀项目与相关资源',
        ],
      },
      join: {
        title: '参与方式',
        open: '各专业、各年级学生均可参与指南的补充与维护。',
        submit: '请将拟贡献的内容发送至邮箱',
        attachLabel: '邮件请注明',
        // 顿号分隔写在字典里（en 用「, 」）：组件按项渲染并给每项 whitespace-nowrap，
        // 于是换行只发生在项与项之间——窄面板里不会把「志愿汇编号（选择工时）」拦腰断开
        attach: ['班级', '姓名', '学号', '支付宝账号（选择工资）', '志愿汇编号（选择工时）'],
        attachSep: '、',
        rewardLabel: '奖励',
        reward: '每篇指南 ¥200',
        review: '来稿经审核通过后，我们会联系作者并发放奖励。',
        welcome:
          '已修读某门课程的学生可分享学习经验，参加过竞赛的学生可整理备赛过程；优质学习资源及其他补充内容同样欢迎提交。',
      },
      noteLabel: '注意',
      note: '课程考核方式、竞赛时间等信息可能发生变化，请标注对应年份与信息来源。',
    },
    // 本网站经费支出。预算尚未设置（data.js 的 BUDGET_CENTS === null）→ 小结里
    // 预算 / 结余显示「-」，这一段用 noBudget；`usage` 留到有预算那天再用。
    // items 与 data.js 的 EXPENSE_BASE **按下标对齐**：账期（月）在 data.js，事由 / 类别在这里。
    // 内容取自阿里云月度账单概览（2026-03 至 2026-09）的应付金额，只列有实际支出的账目。
    expenses: {
      budget: '预算总额',
      spent: '已支出',
      remaining: '结余',
      usage: '已使用 {{pct}}%',
      noBudget: '预算尚未设置',
      total: '合计 · 共 {{n}} 笔',
      // 阿里云账单里的商品名照抄（便于对着账单核），类别是本页归的档；
      // 服务主体全是「阿里云」，所以没有「经办 / 服务商」列——恒定值的列只是占宽度。
      columns: { date: '账期', item: '事由', category: '类别', amount: '金额' },
      items: [
        { item: '对象存储 OSS', category: '存储' },
        { item: '.top 域名', category: '域名' },
        { item: '轻量应用服务器', category: '计算' },
        { item: '.ASIA 域名', category: '域名' },
        { item: '智能媒体管理', category: '媒体处理' },
        { item: '对象存储 OSS', category: '存储' },
        { item: '智能媒体管理', category: '媒体处理' },
        { item: '对象存储 OSS', category: '存储' },
        { item: '智能媒体管理', category: '媒体处理' },
        { item: '对象存储 OSS', category: '存储' },
      ],
    },
  },
  settings: {
    title: '设置',
    close: '关闭',
    back: '返回',
    navAria: '设置板块',
    nav: {
      ai: 'AI 搜索配置',
      account: '账户信息',
      appearance: '外观',
    },
    language: '语言',
    appearance: {
      themeTitle: '界面主题',
      light: '亮色',
      system: '跟随系统',
      dark: '暗色',
      brand: '仲英学辅',
      langGroupTitle: '字体和语言',
      selectLang: '选择语言',
    },
    ai: {
      modeAria: '配置来源',
      modeServer: '使用服务器配置',
      modeCustom: '使用自定义配置',
      baseUrl: 'API 地址',
      protocol: 'API 协议',
      // 协议名是官方专有名词，与下拉里的 id 一一对应，不做本地化
      protocolOpenaiCompletions: 'OpenAI Chat Completions',
      protocolOpenaiResponses: 'OpenAI Responses',
      protocolAnthropicMessages: 'Anthropic Messages',
      apiKey: 'API Key',
      model: '模型',
      hint: '地址、API Key、模型三项都填写后才生效。配置仅保存在本地浏览器。',
      hintServer: '使用服务器已配置的模型，不在本地保存任何密钥。',
      // 三项没填完时点保存的拦截提示（同时把缺的字段标签标红）
      errorIncomplete: '三项没填完，配置没有保存——请补齐标红的字段。',
      restore: '恢复默认设置',
      save: '保存',
    },
    account: {
      notLogin: '尚未登录',
      notLoginSub: '登录后即可管理您的账户信息',
      username: '用户名',
      role: '角色',
      id: '账号 ID',
    },
    langOptions: {
      zh: '简体中文',
      en: 'English',
    },
  },
  aiSearch: {
    entry: 'AI 搜索更多结果',
    title: 'AI 搜索',
    searching: 'AI 搜索正在查找…',
    describe: '基于你的描述，你可能想找以下资料',
    noResult: 'AI 没有找到相关资料',
    loginRequired: '登录后才能使用自带 Key 的 AI 搜索',
    retry: '重试',
    err: 'AI 服务出错',
  },
  kg: {
    title: '知识图谱',
    viewAll: '查看全库图谱',
    zoomIn: '放大当前图谱',
    collapse: '收起图谱',
    expand: '展开图谱',
    close: '关闭',
    empty: '暂无图谱数据',
  },
  search: {
    placeholder: '搜索文字',
    folders: '文件夹',
    files: '文件',
    noResult: '无匹配结果',
    resultsCount: '{{count}} 个结果',
    download: '下载 {{name}}',
    clear: '清除搜索',
    loadingAria: '清除',
    failed: '搜索失败，请重试',
    retry: '重试',
    resultsTruncated: '仅显示前 {{count}} 条结果',
  },
  tree: {
    title: '目录',
    home: '首页',
    expandAria: '展开 {{name}}',
    collapseAria: '收起 {{name}}',
  },
  notice: {
    title: '使用须知',
    items: [
      { icon: 'book', title: '资料来源', text: '本站收录的资料均由各个学业辅导组织制作或提供，本网站仅作汇总与索引，便于同学查阅复习；本站对内容本身不作任何背书。' },
      { icon: 'shield', title: '文件安全', text: '本站不对资料的完整性、安全性与准确性作担保。请下载后自行查杀病毒、核验文件；因下载或内容使用造成的任何损失，本站概不负责。' },
      { icon: 'copyright', title: '版权与侵权', text: '资料著作权归原作者及提供组织所有，仅供个人学习复习，未经许可请勿商用或二次传播；如发现涉嫌侵权内容，欢迎通过站内联系方式告知，我们将及时处理。' },
      { icon: 'alert', title: '内容时效', text: '资料可能存在错漏、滞后或与教学大纲不一致之处，仅供参考；请以任课教师讲授与官方教材为准。' },
      { icon: 'grad', title: '学术诚信', text: '请遵守所在学校学术规范，合理正当使用本站资料；本站不支持任何学术不端行为，相关后果由使用者自行承担。' },
      { icon: 'lock', title: '隐私保护', text: '本站不在站内公开展示或收集你的隐私信息；请妥善保护个人身份与联系方式，勿在公开区域泄露。' },
      { icon: 'external', title: '第三方服务', text: '站内链接可能指向微信、Bilibili 等第三方平台，离开本站后相关服务由其提供方负责，并适用对方服务条款与隐私政策。' },
      { icon: 'refresh', title: '服务与条款变更', text: '资源可能因维护、内容或政策调整随时变更或下架，恕不提前通知；本站亦可能更新本须知，更新后继续使用即视为接受。' },
    ],
    agree: '我已阅读并同意以上全部说明',
    caption: '点击同意后方可浏览与使用本站',
  },
  toast: {
    success: '操作已完成',
    error: '出错了',
    info: '提示',
    warning: '注意',
  },
  upload: {
    title: '上传文件',
    hint: '点击选择文件，或拖拽到此处',
    close: '关闭',
    start: '开始上传',
  },
  preview: {
    aria: '文件预览',
    download: '下载',
    downloading: '下载中…',
    close: '关闭',
    loading: '加载中…',
    reload: '重新加载',
    unavailable: '暂不支持预览此文件类型，请下载查看',
    urlFailed: '获取文件地址失败',
    pdfFailed: 'PDF 加载失败，请下载后查看',
    textFailed: '文本加载失败，请下载后查看',
    truncated: '内容较长，仅显示了前面一部分，完整内容请下载查看',
    downloadFile: '下载文件',
    largeFileHint: '文件较大（>{{size}}），建议在 WiFi 下下载',
    downloadFailedHint: '下载失败，请关闭后重新打开',
    zoomIn: '放大',
    zoomOut: '缩小',
    rotate: '旋转',
    reset: '重置',
    imageFailed: '图片加载失败',
    mediaFailed: '媒体加载失败，当前浏览器可能不支持此编码',
    audioUnsupported: '您的浏览器不支持音频播放',
    videoUnsupported: '您的浏览器不支持视频播放',
    officePoweredBy: '使用 Microsoft Office Web Viewer 在线预览',
    openInNewTab: '新标签页打开',
    directDownload: '直接下载',
    officeLoading: '正在连接微软文档服务渲染预览…',
  },
  // 页脚署名条（与 ICP 备案号同行）。字体署名是 OPPO Sans 授权的硬性要求：条件 1
  // 「prominent notice」+ 条件 4「retain the copyright notice and this Agreement」，
  // 于是必须真的可达，不能只把协议文本丢在一个没人知道的 URL 上。见 BUG-99（迁移前编号，已归档）。
  footer: {
    font: '字体',
  },

  common: {
    cancel: '取消',
    save: '保存',
    delete: '删除',
    close: '关闭',
    download: '下载',
    loading: '加载中…',
    justNow: '刚刚',
    minutesAgo: '{{count}} 分钟前',
    hoursAgo: '{{count}} 小时前',
    daysAgo: '{{count}} 天前',
    monthsAgo: '{{count}} 月前',
    // 以下为原先硬编码在各模块里的提示语，统一收进字典（英文界面不再露中文）。
    actionFailed: '操作失败',
    confirm: '确认',
    today: '今日',
    // 启动期致命错误（白屏兜底）：面向用户的三条走字典（源码里不得硬编码中文，见 i18n 测试）
    bootErrorTitle: '页面出了点问题',
    bootErrorHint: '刷新一下通常就能恢复。若一直打不开，请联系 xjtuzyxf@163.com。',
    bootErrorReload: '刷新页面',
    // ErrorBoundary（路由出口）：可原地重试（重置组件树），不必整页刷新。
    errorBoundaryRetry: '重试',
    // 下面这条只在开发环境显示（给开发者看的排查提示，不给终端用户看）
    bootError: '启动失败（前端错误，后端可能是正常的）：',
    loadFailed: '加载失败',
    requestFailed: '请求失败（{{status}}）',
    downloadFailed: '下载失败',
    downloadFailedStatus: '下载失败（{{status}}）',
  },
};

export default zh;
