const store = require('../../utils/knowledge-store.js');
const llm = require('../../utils/llm.js');

Page({
    data: {
        question: '',
        loading: false,
        summarizing: false,
        answer: '',
        error: '',
        contextNotes: [],
        contextCount: 0,
        model: llm.DEFAULT_MODEL,
        saved: false,
        savedTitle: '',
        savedId: '',
        relatedCount: 0
    },

    onShow() {
        this.setData({ model: llm.getConfig().model || llm.DEFAULT_MODEL });
    },

    onInput(e) {
        this.setData({ question: e.detail.value });
        this.refreshContext();
    },

    // 根据问题中的关键词，本地预估会引用哪些知识
    refreshContext() {
        const q = this.data.question.trim();
        if (!q) {
            this.setData({ contextNotes: [], contextCount: 0 });
            return;
        }
        const tokens = store.tokenize(q);
        const all = store.list().data || [];
        const scored = all.map(n => {
            let score = 0;
            const text = (n.title + ' ' + n.content + ' ' + n.tags.join(' ')).toLowerCase();
            tokens.forEach(t => {
                if (text.indexOf(t) >= 0) score += 1;
            });
            return { note: n, score: score };
        }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
        this.setData({
            contextNotes: scored.map(x => ({ id: x.note.id, title: x.note.title })),
            contextCount: scored.length
        });
    },

    handleAsk() {
        const question = this.data.question.trim();
        if (!question) {
            wx.showToast({ title: '先写下你的问题', icon: 'none' });
            return;
        }
        if (!llm.isConfigured()) {
            this.setData({ error: '尚未配置 DeepSeek API Key。请到「我的」页面填写后重试。' });
            return;
        }

        const tokens = store.tokenize(question);
        const all = store.list().data || [];
        const context = all.map(n => {
            let score = 0;
            const text = (n.title + ' ' + n.content + ' ' + n.tags.join(' ')).toLowerCase();
            tokens.forEach(t => {
                if (text.indexOf(t) >= 0) score += 1;
            });
            return { note: n, score: score };
        }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(x => x.note);

        this.setData({ loading: true, error: '', answer: '', saved: false });

        llm.answer(question, context).then(res => {
            this.setData({ loading: false });
            if (res.error) {
                this.setData({ error: res.error });
                return;
            }
            this.setData({
                answer: res.data,
                contextNotes: context.map(n => ({ id: n.id, title: n.title })),
                contextCount: context.length
            });
        });
    },

    declineSave() {
        this.setData({ saved: true, savedTitle: '（已跳过）', savedId: '', relatedCount: 0 });
    },

    handleSave() {
        const question = this.data.question.trim();
        const answer = this.data.answer;
        if (!answer) return;

        this.setData({ summarizing: true });
        llm.summarize(question, answer).then(res => {
            if (res.error) {
                this.setData({ summarizing: false });
                wx.showToast({ title: res.error, icon: 'none' });
                return;
            }
            const summary = res.data;
            const created = store.create({
                title: summary.title,
                content: summary.content,
                tags: summary.tags,
                source: 'ai',
                links: []
            });
            this.setData({ summarizing: false });
            if (created.error) {
                wx.showToast({ title: created.error, icon: 'none' });
                return;
            }
            const related = store.related(created.data.id, 6).data || [];
            this.setData({
                saved: true,
                savedTitle: created.data.title,
                savedId: created.data.id,
                relatedCount: related.length
            });
            wx.showToast({ title: '知识已沉淀', icon: 'success' });
        });
    },

    goDetail(e) {
        const id = e.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
    },

    goProfile() {
        wx.switchTab({ url: '/pages/profile/profile' });
    }
});
