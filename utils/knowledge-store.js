// 本地知识库数据层：笔记 CRUD、标签、外部链接、自动关联、图谱构建
// 所有方法均返回 { data, error }，不抛异常给页面

const NOTES_KEY = 'llmwiki_notes_v1';
const SEED_KEY = 'llmwiki_seeded_v1';

function uid() {
    return 'n_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function now() {
    return Date.now();
}

function readRaw() {
    try {
        const value = wx.getStorageSync(NOTES_KEY);
        if (!value) return [];
        return Array.isArray(value) ? value : [];
    } catch (e) {
        return [];
    }
}

function writeRaw(notes) {
    try {
        wx.setStorageSync(NOTES_KEY, notes);
        return { data: notes, error: null };
    } catch (e) {
        return { data: null, error: '保存失败，本地存储空间可能不足' };
    }
}

function normalize(note) {
    return {
        id: note.id || uid(),
        title: note.title || '未命名知识',
        content: note.content || '',
        tags: Array.isArray(note.tags) ? note.tags : [],
        links: Array.isArray(note.links) ? note.links : [],
        source: note.source || 'manual',
        createdAt: note.createdAt || now(),
        updatedAt: note.updatedAt || now()
    };
}

function seedNotes() {
    const t = now();
    return [
        normalize({
            id: 'seed_wiki',
            title: 'LLM Wiki 是什么',
            content: 'LLM Wiki 是一种让大模型持续积累结构化知识的范式：把零散笔记、外部资料整理成可检索、可互链的知识节点，模型在检索时读取这些节点作为上下文，回答又能回写沉淀为新节点，形成自我进化的闭环。',
            tags: ['LLM', '知识管理', '方法论'],
            links: [{ title: 'Obsidian 双向链接', url: 'https://obsidian.md/' }],
            createdAt: t - 86400000 * 3,
            updatedAt: t - 86400000 * 3
        }),
        normalize({
            id: 'seed_link',
            title: '双向链接与脑状图谱',
            content: '双向链接让每条知识都能被反向引用，笔记之间的网络逐渐呈现为一张脑状图谱。点击任意关联节点即可直达，像 Obsidian 的关系视图一样帮助发现隐藏联系。',
            tags: ['知识管理', '图谱', 'Obsidian'],
            createdAt: t - 86400000 * 2,
            updatedAt: t - 86400000 * 2
        }),
        normalize({
            id: 'seed_deepseek',
            title: 'DeepSeek 模型接入',
            content: '本小程序默认使用 DeepSeek 的 deepseek-chat 模型完成问答与总结。API Key 由用户自行填写，仅保存在本机，页面不会明文回显。',
            tags: ['LLM', 'DeepSeek', '配置'],
            createdAt: t - 86400000,
            updatedAt: t - 86400000
        })
    ];
}

function ensureSeed() {
    try {
        const seeded = wx.getStorageSync(SEED_KEY);
        if (seeded) return { data: false, error: null };
        const existing = readRaw();
        if (existing.length === 0) {
            const r = writeRaw(seedNotes());
            if (r.error) return r;
        }
        wx.setStorageSync(SEED_KEY, true);
        return { data: true, error: null };
    } catch (e) {
        return { data: false, error: null };
    }
}

function list() {
    const notes = readRaw().map(normalize);
    notes.sort((a, b) => b.updatedAt - a.updatedAt);
    return { data: notes, error: null };
}

function get(id) {
    const note = readRaw().map(normalize).find(n => n.id === id);
    return { data: note || null, error: null };
}

function create(input) {
    const notes = readRaw();
    const note = normalize(Object.assign({}, input, { id: uid(), createdAt: now(), updatedAt: now() }));
    notes.push(note);
    const r = writeRaw(notes);
    if (r.error) return r;
    return { data: note, error: null };
}

function update(id, patch) {
    const notes = readRaw();
    let result = null;
    const next = notes.map(n => {
        if (n.id !== id) return n;
        result = normalize(Object.assign({}, n, patch, { id: n.id, createdAt: n.createdAt, updatedAt: now() }));
        return result;
    });
    if (!result) return { data: null, error: '知识不存在' };
    const r = writeRaw(next);
    if (r.error) return r;
    return { data: result, error: null };
}

function remove(id) {
    const notes = readRaw().filter(n => n.id !== id);
    return writeRaw(notes);
}

function tokenize(text) {
    const lower = String(text || '').toLowerCase();
    const en = lower.match(/[a-z0-9]{2,}/g) || [];
    const zh = lower.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    return en.concat(zh);
}

function scoreRelated(target, other) {
    let score = 0;
    const targetTags = target.tags || [];
    (other.tags || []).forEach(tag => {
        if (targetTags.indexOf(tag) >= 0) score += 3;
    });
    const aTokens = tokenize(target.title + ' ' + target.content + ' ' + targetTags.join(' '));
    const bTokens = tokenize(other.title + ' ' + other.content + ' ' + (other.tags || []).join(' '));
    const setB = {};
    bTokens.forEach(t => { setB[t] = true; });
    aTokens.forEach(t => {
        if (setB[t]) score += 1;
    });
    return score;
}

function related(id, limit) {
    const all = readRaw().map(normalize);
    const target = all.find(n => n.id === id);
    if (!target) return { data: [], error: null };
    const max = limit || 6;
    const ranked = all
        .filter(n => n.id !== id)
        .map(n => ({ note: n, score: scoreRelated(target, n) }))
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, max);
    return { data: ranked, error: null };
}

function search(keyword) {
    const all = readRaw().map(normalize);
    const kw = String(keyword || '').trim().toLowerCase();
    if (!kw) return { data: [], error: null };
    const ranked = all.map(n => {
        const titleHit = (n.title || '').toLowerCase().indexOf(kw) >= 0 ? 5 : 0;
        const tagHit = (n.tags || []).some(t => t.toLowerCase().indexOf(kw) >= 0) ? 3 : 0;
        const contentHit = (n.content || '').toLowerCase().indexOf(kw) >= 0 ? 1 : 0;
        return { note: n, score: titleHit + tagHit + contentHit };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
    return { data: ranked, error: null };
}

function buildGraph() {
    const all = readRaw().map(normalize);
    const nodes = all.map(n => ({
        id: n.id,
        label: n.title,
        tags: n.tags,
        size: 8 + Math.min(10, (n.content || '').length / 60)
    }));
    const edges = [];
    for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
            const s = scoreRelated(all[i], all[j]);
            if (s >= 3) {
                edges.push({ source: all[i].id, target: all[j].id, score: s });
            }
        }
    }
    return { data: { nodes: nodes, edges: edges }, error: null };
}

function stats() {
    const all = readRaw().map(normalize);
    let tagSet = {};
    let links = 0;
    all.forEach(n => {
        (n.tags || []).forEach(t => { tagSet[t] = true; });
        links += (n.links || []).length;
    });
    const g = buildGraph().data;
    return {
        data: {
            total: all.length,
            tags: Object.keys(tagSet).length,
            links: links,
            edges: g.edges.length,
            aiCount: all.filter(n => n.source === 'ai').length
        },
        error: null
    };
}

// 彻底清除本机全部知识数据与种子标记（用于用户主动删除自己的数据）
function clearAll() {
    try {
        wx.removeStorageSync(NOTES_KEY);
        wx.removeStorageSync(SEED_KEY);
        return { error: null };
    } catch (e) {
        return { error: '清除失败，请重试' };
    }
}

module.exports = {
    NOTES_KEY: NOTES_KEY,
    ensureSeed: ensureSeed,
    clearAll: clearAll,
    list: list,
    get: get,
    create: create,
    update: update,
    remove: remove,
    related: related,
    search: search,
    scoreRelated: scoreRelated,
    tokenize: tokenize,
    buildGraph: buildGraph,
    stats: stats
};
