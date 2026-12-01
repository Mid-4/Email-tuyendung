// Phát hành bản mới 1 lệnh: tăng version -> commit + tag + push -> build bộ cài -> đăng lên GitHub Releases.
// App của nhân sự tự kiểm tra Releases khi mở và tự cập nhật.
//
//   npm run release            tăng bản vá   0.3.0 -> 0.3.1
//   npm run release -- minor   tăng bản nhỏ  0.3.1 -> 0.4.0
//   npm run release -- major   tăng bản lớn  0.4.0 -> 1.0.0
//   npm run release -- retry   giữ version, chỉ build + đăng lại (khi lần trước lỗi lúc build/đăng)
//
// Cần GitHub token (quyền Contents: Read and write trên repo Mid-4/Email-tuyendung):
// biến môi trường GH_TOKEN, hoặc dán token vào file .gh-token ở thư mục app (đã gitignore).

const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const run = (cmd, env) => execSync(cmd, { cwd: root, stdio: 'inherit', env: env ?? process.env });
const out = (cmd) => execSync(cmd, { cwd: root, encoding: 'utf8' }).trim();
const fail = (msg) => {
  console.error(`\n✕ ${msg}\n`);
  process.exit(1);
};

const arg = process.argv[2] || 'patch';
if (!['patch', 'minor', 'major', 'retry'].includes(arg)) fail(`Tham số không hợp lệ: ${arg} (dùng patch | minor | major | retry)`);

const tokenFile = path.join(root, '.gh-token');
const token = process.env.GH_TOKEN || (fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8').trim() : '');
if (!token) fail('Chưa có GitHub token. Tạo token rồi dán vào file .gh-token (xem README, mục "Phát hành bản mới").');

if (arg !== 'retry') {
  if (out('git status --porcelain')) fail('Còn thay đổi chưa commit. Commit (hoặc bỏ) trước rồi chạy lại.');
  run(`npm version ${arg} --no-git-tag-version`);
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  run('git add package.json package-lock.json');
  run(`git commit -m "Release v${version}"`);
  run(`git tag v${version}`);
  // tag thường (lightweight) không đi theo --follow-tags nên push thẳng.
  // Push bằng chính token này (máy có thể đang lưu đăng nhập GitHub của tài khoản khác).
  const auth = Buffer.from(`x-access-token:${token}`).toString('base64');
  run(`git -c credential.helper= -c "http.extraHeader=Authorization: Basic ${auth}" push origin HEAD v${version}`);
}

const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
console.log(`\n▶ Build + đăng v${version} lên GitHub Releases...\n`);

const env = { ...process.env, GH_TOKEN: token };
delete env.ELECTRON_RUN_AS_NODE; // chạy từ terminal VSCode biến này làm electron-builder hỏng
run('npm run build', env);
run('npx electron-builder --win nsis --publish always', env);

console.log(`\n✓ Đã phát hành v${version}: https://github.com/Mid-4/Email-tuyendung/releases/tag/v${version}`);
console.log('  Nhân sự mở app sẽ tự tải bản mới; tắt app hoặc bấm "Khởi động lại & cập nhật" là xong.\n');
