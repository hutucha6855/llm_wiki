const store = require('../../utils/knowledge-store.js');

const COLOR = {
    primary: '#7e9b8c',
    primaryDeep: '#5f7f6f',
    accent: '#d9a679',
    line: '#d8ded3',
    label: '#5c5c54',
    bg: '#fbf9f4'
};

Page({
    data: {
        empty: false,
        focus: null,
        related: []
    },

    onShow() {
        this.loadGraph();
    },

    loadGraph() {
        const g = store.buildGraph();
        if (g.error) {
            wx.showToast({ title: g.error, icon: 'none' });
            return;
        }
        const graph = g.data;
        const all = store.list().data || [];
        this.all = all;
        this.edges = graph.edges;
        this.nodes = graph.nodes;
        this.positions = {};

        if (!graph.nodes.length) {
            this.setData({ empty: true, focus: null, related: [] });
            return;
        }
        this.setData({ empty: false });

        // 默认聚焦第一条知识
        this.setFocus(all[0].id);

        this.drawReady = this.drawReady || false;
        if (this.drawReady) this.draw();
        else this.initCanvas();
    },

    initCanvas() {
        wx.createSelectorQuery().in(this).select('#graphCanvas').fields({ node: true, size: true, rect: true }).exec((res) => {
            if (!res || !res[0]) return;
            const canvas = res[0].node;
            const ctx = canvas.getContext('2d');
            const dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : (wx.getSystemInfoSync().pixelRatio || 2);
            canvas.width = res[0].width * dpr;
            canvas.height = res[0].height * dpr;
            ctx.scale(dpr, dpr);
            this.canvas = canvas;
            this.ctx = ctx;
            this.canvasW = res[0].width;
            this.canvasH = res[0].height;
            // 缓存 canvas 在页面中的位置，用于把触点坐标换算为画布内坐标
            this.canvasLeft = res[0].left || 0;
            this.canvasTop = res[0].top || 0;
            this.drawReady = true;
            this.draw();
        });
    },

    // 同心圆布局：中心为度最高的节点，其余按关联度分层环绕
    layout() {
        const nodes = this.nodes || [];
        const edges = this.edges || [];
        const cx = this.canvasW / 2;
        const cy = this.canvasH / 2;
        const degree = {};
        nodes.forEach(n => { degree[n.id] = 0; });
        edges.forEach(e => {
            degree[e.source] = (degree[e.source] || 0) + 1;
            degree[e.target] = (degree[e.target] || 0) + 1;
        });
        const sorted = nodes.slice().sort((a, b) => (degree[b.id] || 0) - (degree[a.id] || 0));
        const center = sorted[0];
        const others = sorted.slice(1);
        const positions = {};
        positions[center.id] = { x: cx, y: cy, r: 16 };

        const baseRadius = Math.min(this.canvasW, this.canvasH) * 0.32;
        others.forEach((n, i) => {
            const perRing = 6;
            const ring = Math.floor(i / perRing);
            const idxInRing = i % perRing;
            const countInRing = Math.min(perRing, others.length - ring * perRing);
            const radius = baseRadius * (1 + ring * 0.55);
            const angle = (Math.PI * 2 * idxInRing) / countInRing - Math.PI / 2 + ring * 0.3;
            positions[n.id] = {
                x: cx + radius * Math.cos(angle),
                y: cy + radius * Math.sin(angle),
                r: 10 + Math.min(4, (degree[n.id] || 0) * 1.2)
            };
        });
        this.positions = positions;
        this.centerId = center.id;
    },

    draw() {
        if (!this.ctx || !this.canvas) return;
        const ctx = this.ctx;
        const positions = this.positions || {};
        this.layout();

        ctx.clearRect(0, 0, this.canvasW, this.canvasH);
        ctx.fillStyle = COLOR.bg;
        ctx.fillRect(0, 0, this.canvasW, this.canvasH);

        // 连线
        (this.edges || []).forEach(e => {
            const a = positions[e.source];
            const b = positions[e.target];
            if (!a || !b) return;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = COLOR.line;
            ctx.lineWidth = Math.max(1, Math.min(3, e.score / 4));
            ctx.stroke();
        });

        // 节点
        const focusId = this.data.focus ? this.data.focus.id : this.centerId;
        (this.nodes || []).forEach(n => {
            const p = positions[n.id];
            if (!p) return;
            const isFocus = n.id === focusId;
            const isAI = n.tags && n.tags.indexOf('AI整理') >= 0;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r + (isFocus ? 3 : 0), 0, Math.PI * 2);
            ctx.fillStyle = isFocus ? COLOR.primaryDeep : (isAI ? COLOR.accent : COLOR.primary);
            ctx.fill();
            if (isFocus) {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r + 9, 0, Math.PI * 2);
                ctx.strokeStyle = 'rgba(95,127,111,0.35)';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            const label = n.label.length > 8 ? n.label.slice(0, 7) + '…' : n.label;
            ctx.font = '11px sans-serif';
            ctx.fillStyle = COLOR.label;
            ctx.textAlign = 'center';
            ctx.fillText(label, p.x, p.y - p.r - 7);
        });
    },

    onCanvasTap(e) {
        // touch 的 clientX/clientY 是视口坐标，需减去 canvas 在视口中的位置，
        // 才能换算成画布内坐标。页面可能已滚动，所以每次点击实时取一次 rect。
        const touch = e.changedTouches && e.changedTouches[0];
        if (!touch) return;
        const self = this;
        wx.createSelectorQuery().in(this).select('#graphCanvas').boundingClientRect(function (rect) {
            if (!rect) return;
            const x = touch.clientX - rect.left;
            const y = touch.clientY - rect.top;

            let hit = null;
            let best = Infinity;
            const positions = self.positions || {};
            Object.keys(positions).forEach(id => {
                const p = positions[id];
                const d = Math.sqrt((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y));
                // 命中半径放大到至少 28px，小圆圈也容易点中；多个命中时取最近的
                const tolerance = Math.max(p.r + 18, 28);
                if (d <= tolerance && d < best) {
                    hit = id;
                    best = d;
                }
            });

            if (hit) {
                // 点节点直接进详情：不调用 setFocus（它含整张画布重绘），避免拖慢跳转
                wx.navigateTo({ url: '/pages/detail/detail?id=' + hit });
            }
        }).exec();
    },

    setFocus(id) {
        const note = (this.all || []).find(n => n.id === id);
        if (!note) return;
        const rel = store.related(id, 8).data || [];
        this.setData({
            focus: {
                id: note.id,
                title: note.title,
                source: note.source,
                summary: (note.content || '').replace(/\s+/g, ' ').slice(0, 70)
            },
            related: rel.map(x => ({
                id: x.note.id,
                title: x.note.title,
                scoreText: x.score + ' 关联'
            }))
        });
        this.draw();
    },

    goDetail(e) {
        const id = e.currentTarget.dataset.id;
        if (!id) return;
        wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
    }
});
