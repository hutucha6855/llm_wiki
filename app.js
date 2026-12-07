App({
    globalData: {
        appName: '智杰',
        version: '1.0.0'
    },

    onLaunch() {
        // 首次启动时初始化示例知识种子（仅一次，不影响用户后续数据）
        const store = require('./utils/knowledge-store.js');
        store.ensureSeed();
    }
});
