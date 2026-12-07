const llm = require('../../utils/llm.js');
const store = require('../../utils/knowledge-store.js');

const MODELS = ['deepseek-chat', 'deepseek-reasoner'];

Page({
    data: {
        configured: false,
        masked: '',
        draftKey: '',
        models: MODELS,
        model: llm.DEFAULT_MODEL,
        modelIndex: 0,
        saving: false,
        testing: false,
        testResult: '',
        testOk: false,
        version: '1.0.0'
    },

    onShow() {
        const config = llm.getConfig();
        const idx = MODELS.indexOf(config.model || llm.DEFAULT_MODEL);
        this.setData({
            configured: llm.isConfigured(),
            masked: llm.maskedKey(),
            draftKey: '',
            model: config.model || llm.DEFAULT_MODEL,
            modelIndex: idx >= 0 ? idx : 0
        });
    },

    onKeyInput(e) {
        this.setData({ draftKey: e.detail.value });
    },

    onModelChange(e) {
        const idx = Number(e.detail.value);
        this.setData({ modelIndex: idx, model: MODELS[idx] });
    },

    saveConfig() {
        const draft = this.data.draftKey.trim();
        if (draft) {
            if (draft.indexOf('sk-') !== 0) {
                wx.showToast({ title: 'DeepSeek 密钥通常以 sk- 开头', icon: 'none' });
                return;
            }
            const r = llm.setApiKey(draft);
            if (r.error) {
                wx.showToast({ title: r.error, icon: 'none' });
                return;
            }
        }
        llm.setModel(this.data.model);
        wx.showToast({ title: '设置已保存', icon: 'success' });
        this.setData({
            draftKey: '',
            configured: llm.isConfigured(),
            masked: llm.maskedKey(),
            model: llm.getConfig().model
        });
    },

    testConnect() {
        if (!llm.isConfigured()) {
            wx.showToast({ title: '请先填写并保存 API Key', icon: 'none' });
            return;
        }
        this.setData({ testing: true, testResult: '', testOk: false });
        llm.testConnection().then(res => {
            this.setData({
                testing: false,
                testOk: !res.error,
                testResult: res.error ? res.error : ('连接成功，模型回复：' + res.data)
            });
        });
    },

    clearAllData() {
        const self = this;
        wx.showModal({
            title: '清除所有本地数据？',
            content: '将删除本机全部知识、标签、关联与 API Key，不可恢复。此操作只影响本设备。',
            confirmText: '确认清除',
            confirmColor: '#c07b6b',
            success(res) {
                if (!res.confirm) return;
                const r = store.clearAll();
                if (r.error) {
                    wx.showToast({ title: r.error, icon: 'none' });
                    return;
                }
                llm.clearApiKey();
                self.setData({
                    configured: false,
                    masked: '',
                    draftKey: '',
                    testResult: '',
                    testOk: false
                });
                wx.showToast({ title: '本地数据已全部清除', icon: 'success' });
            }
        });
    },

    clearKey() {
        const self = this;
        wx.showModal({
            title: '清除 API Key？',
            content: '清除后将无法使用问答功能，需要重新填写。',
            confirmColor: '#c07b6b',
            success(res) {
                if (!res.confirm) return;
                llm.clearApiKey();
                self.setData({ configured: false, masked: '', draftKey: '' });
                wx.showToast({ title: '已清除', icon: 'success' });
            }
        });
    }
});
