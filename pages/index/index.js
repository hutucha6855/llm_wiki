const store = require('../../utils/knowledge-store.js');

function timeText(ts) {
    const diff = Date.now() - ts;
    const day = 86400000;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < day) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < day * 7) return Math.floor(diff / day) + ' 天前';
    const d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

Page({
    data: {
        notes: [],
        stats: { total: 0, tags: 0, edges: 0, aiCount: 0 },
        loading: true
    },

    onShow() {
        this.loadData();
    },

    onPullDownRefresh() {
        this.loadData();
        wx.stopPullDownRefresh();
    },

    loadData() {
        const r = store.list();
        if (r.error) {
            wx.showToast({ title: r.error, icon: 'none' });
            this.setData({ loading: false });
            return;
        }
        const notes = r.data.map(n => ({
            id: n.id,
            title: n.title,
            summary: (n.content || '').replace(/\s+/g, ' ').slice(0, 90),
            tags: n.tags.slice(0, 3),
            source: n.source,
            timeText: timeText(n.updatedAt)
        }));
        const s = store.stats();
        this.setData({
            notes: notes,
            stats: s.data || this.data.stats,
            loading: false
        });
    },

    goDetail(e) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id });
    },

    goSearch() {
        wx.switchTab({ url: '/pages/search/search' });
    },

    goGraph() {
        wx.switchTab({ url: '/pages/graph/graph' });
    },

    goNote() {
        wx.navigateTo({ url: '/pages/note/note' });
    }
});
