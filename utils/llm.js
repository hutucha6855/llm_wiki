// DeepSeek 调用封装：默认 deepseek-chat，API Key 本地存储且不明文回显
// 网络请求使用 wx.request（真机需要在 mp 后台配置 api.deepseek.com 为 request 合法域名）

const CONFIG_KEY = 'llmwiki_llm_config_v1';
const DEFAULT_MODEL = 'deepseek-chat';
const API_URL = 'https://api.deepseek.com/chat/completions';

// 说明：小程序本地存储无法做到真正加密（密钥必须能被程序读取使用）。
// 这里做轻量混淆，仅避免本地数据被直接翻看时看到明文；不视为安全边界。
const OBFUSCATE_PREFIX = 'enc1:';
const OBFUSCATE_SHIFT = 17;

function obfuscate(text) {
    if (!text) return '';
    let out = '';
    for (let i = 0; i < text.length; i++) {
        out += String.fromCharCode(text.charCodeAt(i) + OBFUSCATE_SHIFT);
    }
    return OBFUSCATE_PREFIX + out;
}

function deobfuscate(text) {
    if (!text) return '';
    if (text.indexOf(OBFUSCATE_PREFIX) !== 0) return text; // 兼容旧版明文数据
    const body = text.slice(OBFUSCATE_PREFIX.length);
    let out = '';
    for (let i = 0; i < body.length; i++) {
        out += String.fromCharCode(body.charCodeAt(i) - OBFUSCATE_SHIFT);
    }
    return out;
}

function defaultConfig() {
    return {
        apiKey: '',
        model: DEFAULT_MODEL,
        endpoint: API_URL
    };
}

function getConfig() {
    try {
        const value = wx.getStorageSync(CONFIG_KEY);
        if (!value) return defaultConfig();
        const config = Object.assign(defaultConfig(), value);
        config.apiKey = deobfuscate(config.apiKey);
        return config;
    } catch (e) {
        return defaultConfig();
    }
}

function saveConfig(config) {
    try {
        const toSave = Object.assign({}, config);
        toSave.apiKey = obfuscate(config.apiKey);
        wx.setStorageSync(CONFIG_KEY, toSave);
        return { data: config, error: null };
    } catch (e) {
        return { data: null, error: '配置保存失败' };
    }
}

// 只保存 Key，不做任何回显；页面仅能拿到布尔值与掩码
function setApiKey(apiKey) {
    const config = getConfig();
    config.apiKey = String(apiKey || '').trim();
    return saveConfig(config);
}

function setModel(model) {
    const config = getConfig();
    config.model = model || DEFAULT_MODEL;
    return saveConfig(config);
}

function clearApiKey() {
    const config = getConfig();
    config.apiKey = '';
    return saveConfig(config);
}

function isConfigured() {
    return !!getConfig().apiKey;
}

function maskedKey() {
    // 不显示任何真实字符，只给出长度，避免首尾字符被拼出
    const key = getConfig().apiKey;
    if (!key) return '';
    return '已保存（' + key.length + ' 位，内容不显示）';
}

// 错误信息脱敏：去掉 URL、邮箱、sk- 密钥、长串数字，避免把请求细节或凭据回显到页面
function sanitize(text) {
    let s = String(text || '');
    s = s.replace(/sk-[A-Za-z0-9_\-]{6,}/g, '[已隐藏]');
    s = s.replace(/https?:\/\/[^\s，。；)）]+/g, '[地址已隐藏]');
    s = s.replace(/[\w.\-]+@[\w.\-]+\.\w+/g, '[邮箱已隐藏]');
    s = s.replace(/\b\d{8,}\b/g, '[数字已隐藏]');
    return s.slice(0, 200);
}

function buildMessages(question, contextNotes) {
    const notes = Array.isArray(contextNotes) ? contextNotes : [];
    let context = '';
    if (notes.length) {
        context = notes.map((n, i) => {
            const tags = (n.tags || []).length ? ('标签：' + n.tags.join('、')) : '';
            const links = (n.links || []).length
                ? ('外部链接：' + (n.links || []).map(l => (l.title || '链接') + ' ' + (l.url || '')).join('；'))
                : '';
            return '【知识 ' + (i + 1) + '】《' + n.title + '》\n' + tags + '\n' + (n.content || '') + '\n' + links;
        }).join('\n\n');
    } else {
        context = '（知识库中没有检索到相关条目，请基于通用知识回答，并提醒用户可在知识库中补充资料。）';
    }

    return [
        {
            role: 'system',
            content: '你是用户的个人知识库助手。请优先依据提供的「知识片段」回答问题，必要时可结合通用知识补充，并明确指出哪些是知识库中的内容。回答用中文，结构清晰、简洁、有条理。'
        },
        {
            role: 'user',
            content: '知识片段：\n' + context + '\n\n我的问题：' + question
        }
    ];
}

function requestChat(messages, options) {
    return new Promise(function (resolve) {
        const config = getConfig();
        if (!config.apiKey) {
            resolve({ data: null, error: '尚未配置 API Key，请先到「我的」页面填写 DeepSeek API Key。' });
            return;
        }
        wx.request({
            url: config.endpoint || API_URL,
            method: 'POST',
            timeout: 60000,
            header: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + config.apiKey
            },
            data: {
                model: config.model || DEFAULT_MODEL,
                messages: messages,
                temperature: options && options.temperature != null ? options.temperature : 0.3,
                max_tokens: options && options.max_tokens ? options.max_tokens : 1200,
                stream: false
            },
            success: function (res) {
                const status = res.statusCode;
                if (status >= 200 && status < 300) {
                    const body = res.data || {};
                    const content = body.choices && body.choices[0] && body.choices[0].message
                        ? body.choices[0].message.content
                        : '';
                    if (content) {
                        resolve({ data: content, error: null });
                    } else {
                        resolve({ data: null, error: '模型返回为空，请重试。' });
                    }
                    return;
                }
                let message = '请求失败（' + status + '）';
                if (status === 401) message = 'API Key 无效或已过期，请重新填写。';
                else if (status === 402) message = 'DeepSeek 账户余额不足，请充值后重试。';
                else if (status === 429) message = '请求过于频繁，请稍后再试。';
                else if (res.data && res.data.error && res.data.error.message) message = sanitize(res.data.error.message);
                resolve({ data: null, error: message });
            },
            fail: function (err) {
                const raw = sanitize((err && err.errMsg) ? err.errMsg : '未知网络错误');
                let hint = '';
                if (raw.indexOf('domain') >= 0 || raw.indexOf('域名') >= 0 || raw.indexOf('url not in') >= 0) {
                    hint = '请求域名未在小程序后台登记。需在「开发管理 → 开发设置 → 服务器域名 → request 合法域名」加入 https://api.deepseek.com。真机调试时可在右上角「… → 打开调试」临时关闭校验。';
                } else if (raw.indexOf('timeout') >= 0 || raw.indexOf('timed out') >= 0) {
                    hint = '连接超时。请检查手机网络，或稍后重试。';
                } else if (raw.indexOf('ssl') >= 0 || raw.indexOf('certificate') >= 0) {
                    hint = 'HTTPS 证书校验失败，请检查系统时间是否正确。';
                } else {
                    hint = '请确认手机可正常上网，并检查 request 合法域名配置。';
                }
                resolve({ data: null, error: hint + '\n【原始错误】' + raw });
            }
        });
    });
}

// 连通性自检：用一次极简请求验证 Key、网络、域名三件事
function testConnection() {
    return requestChat([
        { role: 'user', content: '回复“ok”两个字即可。' }
    ], { temperature: 0, max_tokens: 5 });
}

// 带知识上下文的问答
function answer(question, contextNotes) {
    return requestChat(buildMessages(question, contextNotes), { temperature: 0.3, max_tokens: 1400 });
}

// 把一次问答总结成可入库的结构化知识（标题/正文/标签）
function summarize(question, answerText) {
    const messages = [
        {
            role: 'system',
            content: '你是知识整理助手。请把下面的问答整理成一条独立、可复用、自包含的知识笔记。严格输出 JSON，不要输出多余文字。JSON 格式：{"title":"简洁标题","content":"整理后的知识正文，包含关键结论与要点","tags":["标签1","标签2"]}，标签最多 4 个。'
        },
        {
            role: 'user',
            content: '用户问题：' + question + '\n\n回答内容：\n' + answerText
        }
    ];
    return requestChat(messages, { temperature: 0.2, max_tokens: 900 }).then(function (res) {
        if (res.error) return res;
        return { data: parseSummary(res.data), error: null };
    });
}

function parseSummary(text) {
    let raw = String(text || '').trim();
    const fence = raw.match(/```(?:json)?([\s\S]*?)```/i);
    if (fence) raw = fence[1].trim();
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) raw = raw.slice(start, end + 1);
    try {
        const obj = JSON.parse(raw);
        const tags = Array.isArray(obj.tags) ? obj.tags.slice(0, 4).map(t => String(t)) : [];
        return {
            title: String(obj.title || '未命名知识').slice(0, 60),
            content: String(obj.content || '').slice(0, 3000),
            tags: tags.length ? tags : ['AI整理'],
            source: 'ai'
        };
    } catch (e) {
        return {
            title: ('沉淀：' + String(text || '').slice(0, 18)).slice(0, 60),
            content: String(text || ''),
            tags: ['AI整理'],
            source: 'ai'
        };
    }
}

module.exports = {
    DEFAULT_MODEL: DEFAULT_MODEL,
    getConfig: getConfig,
    saveConfig: saveConfig,
    setApiKey: setApiKey,
    setModel: setModel,
    clearApiKey: clearApiKey,
    isConfigured: isConfigured,
    maskedKey: maskedKey,
    sanitize: sanitize,
    answer: answer,
    summarize: summarize,
    requestChat: requestChat,
    testConnection: testConnection
};
