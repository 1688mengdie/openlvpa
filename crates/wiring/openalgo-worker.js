const fs = require('fs');

module.exports = {
  "fs.readFile": async (params) => window.app.fs.readFile(params.path, params),
  "fs.writeFile": async (params) => window.app.fs.writeFile(params.path, params.data, params),
};
