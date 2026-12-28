const createApp = require('../shared-data.cjs');

exports.AppModule = createApp(require, { async: true });
