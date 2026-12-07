const store = require('../../utils/knowledge-store.js');

function timeText(ts) {
    const diff = Date.now() - ts;
    const day = 86400000;
    if (diff < day) return '今天更新';
    if (diff < day * 7) return Math.floor(diff / day) + ' 天前更新';
    const d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日更新';
}

Page({
    data: {
        note: null,
        related: [],
        timeText: ''
    },

    onLoad(options) {
        this.noteId = options && options.id ? options.id : '';
        this.loadDetail();
    },

    onShow() {
        if (this.noteId) this.loadDetail();
    },

    loadDetail() {
        const r = store.get(this.noteId);
        if (!r.data) {
            this.setData({ note: null });
            return;
        }
        const n = r.data;
        const rel = store.related(n.id, 10).data || [];
        this.setData({
            note: n,
            timeText: timeText(n.updatedAt),
            related: rel.map(x => ({
                id: x.note.id,
                title: x.note.title,
                summary: (x.note.content || '').replace(/\s+/g, ' ').slice(0, 48),
                scoreText: x.score + ' 关联'
            }))
        });
    },

    goDetail(e) {
        const id = e.currentTarget.dataset.id;
        if (!id || id === this.noteId) return;
        wx.redirectTo({ url: '/pages/detail/detail?id=' + id });
    },

    goEdit() {
        wx.navigateTo({ url: '/pages/note/note?id=' + this.noteId });
    },

    openLink(e) {
        const url = e.currentTarget.dataset.url;
        if (!url) return;
        wx.setClipboardData({
            data: url,
            success: () => {
                wx.showToast({ title: '链接已复制（来源由你填写，请自行辨别）', icon: 'none' });
            }
        });
    },

    handleDelete() {
        const self = this;
        wx.showModal({
            title: '删除这条知识？',
            content: '删除后无法恢复，其他知识对它的关联也会移除。',
            confirmColor: '#c07b6b',
            success(res) {
                if (!res.confirm) return;
                const result = store.remove(self.noteId);
                if (result.error) {
                    wx.showToast({ title: result.error, icon: 'none' });
                    return;
                }
                wx.showToast({ title: '已删除', icon: 'success' });
                setTimeout(() => { wx.navigateBack({ delta: 1 }); }, 500);
            }
        });
    }
});
