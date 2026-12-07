const store = require('../../utils/knowledge-store.js');

function parseTags(text) {
    return String(text || '')
        .split(/[,，、\n]/)
        .map(t => t.trim())
        .filter(t => t.length > 0)
        .slice(0, 8);
}

Page({
    data: {
        isEdit: false,
        editId: '',
        title: '',
        content: '',
        tagText: '',
        links: [],
        relatedHints: [],
        saving: false
    },

    onLoad(options) {
        if (options && options.id) {
            const r = store.get(options.id);
            if (r.data) {
                this.setData({
                    isEdit: true,
                    editId: r.data.id,
                    title: r.data.title,
                    content: r.data.content,
                    tagText: r.data.tags.join(', '),
                    links: r.data.links.slice()
                });
            }
        }
    },

    onTitle(e) { this.setData({ title: e.detail.value }); },
    onContent(e) {
        this.setData({ content: e.detail.value });
        this.refreshHints();
    },
    onTags(e) {
        this.setData({ tagText: e.detail.value });
        this.refreshHints();
    },

    refreshHints() {
        const content = this.data.content;
        const tags = parseTags(this.data.tagText);
        if (!content.trim() && !tags.length) {
            this.setData({ relatedHints: [] });
            return;
        }
        const tokens = store.tokenize(content + ' ' + tags.join(' '));
        const all = store.list().data || [];
        const hints = all.map(n => {
            let score = 0;
            const text = (n.title + ' ' + n.content + ' ' + n.tags.join(' ')).toLowerCase();
            tokens.forEach(t => { if (text.indexOf(t) >= 0) score += 1; });
            tags.forEach(t => { if ((n.tags || []).indexOf(t) >= 0) score += 3; });
            return { id: n.id, title: n.title, score: score };
        }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
        this.setData({ relatedHints: hints });
    },

    addLink() {
        const links = this.data.links.concat([{ title: '', url: '' }]);
        this.setData({ links: links });
    },

    onLinkTitle(e) {
        const idx = e.currentTarget.dataset.index;
        const links = this.data.links.slice();
        links[idx].title = e.detail.value;
        this.setData({ links: links });
    },

    onLinkUrl(e) {
        const idx = e.currentTarget.dataset.index;
        const links = this.data.links.slice();
        links[idx].url = e.detail.value;
        this.setData({ links: links });
    },

    removeLink(e) {
        const idx = e.currentTarget.dataset.index;
        const links = this.data.links.slice();
        links.splice(idx, 1);
        this.setData({ links: links });
    },

    handleSave() {
        const title = this.data.title.trim();
        const content = this.data.content.trim();
        if (!title && !content) {
            wx.showToast({ title: '标题和内容至少填一项', icon: 'none' });
            return;
        }
        const links = this.data.links.filter(l => (l.url || '').trim()).map(l => ({
            title: (l.title || '').trim() || '外部链接',
            url: (l.url || '').trim()
        }));
        const payload = {
            title: title || content.slice(0, 20),
            content: content,
            tags: parseTags(this.data.tagText),
            links: links
        };

        this.setData({ saving: true });
        let result;
        if (this.data.isEdit) {
            result = store.update(this.data.editId, payload);
        } else {
            result = store.create(Object.assign({}, payload, { source: 'manual' }));
        }
        this.setData({ saving: false });

        if (result.error) {
            wx.showToast({ title: result.error, icon: 'none' });
            return;
        }
        wx.showToast({ title: '已保存', icon: 'success' });
        setTimeout(() => {
            wx.navigateBack({ delta: 1 });
        }, 500);
    },

    goBack() {
        wx.navigateBack({ delta: 1 });
    }
});
