const fs = require("fs");
const path = require("path");

const cliPath = path.join(__dirname, "..", "dist", "cli.js");

// 파일 읽기
let content = fs.readFileSync(cliPath, "utf8");

// shebang이 없으면 추가
if (!content.startsWith("#!/usr/bin/env node")) {
  content = "#!/usr/bin/env node\n" + content;
  fs.writeFileSync(cliPath, content);
  console.log("✅ Shebang added to cli.js");
} else {
  console.log("✅ Shebang already exists in cli.js");
}
