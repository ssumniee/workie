// Codex 커뮤니티 호환 펫 스캔
// 펫 = <폴더>/pet.json + spritesheet.webp(png), 1536x1872 아틀라스(8열x9행, 셀 192x208)
const { app } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const os = require('os');
const fs = require('fs');

function petsDirs() {
  return [
    path.join(os.homedir(), '.codex', 'pets'),   // Codex /hatch·갤러리 설치 위치
    path.join(app.getPath('userData'), 'pets')   // 이 앱 전용 위치
  ];
}

function scanPets() {
  const pets = [];
  for (const dir of petsDirs()) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const petDir = path.join(dir, e.name);
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(path.join(petDir, 'pet.json'), 'utf8')); } catch { }
      const sheet = manifest.spritesheetPath
        ? path.resolve(petDir, manifest.spritesheetPath)
        : ['spritesheet.webp', 'spritesheet.png'].map(f => path.join(petDir, f)).find(f => fs.existsSync(f));
      if (!sheet || !fs.existsSync(sheet)) continue;
      pets.push({
        id: manifest.id || e.name,
        displayName: manifest.displayName || e.name,
        description: manifest.description || '',
        sheetUrl: pathToFileURL(sheet).href,
        sheetPath: sheet
      });
    }
  }
  return pets;
}

// 시트를 데이터 URL로 — 렌더러 캔버스가 오염되지 않아 픽셀 분석(테마 색 추출) 가능
function petData(id) {
  const p = scanPets().find(x => x.id === id);
  if (!p) return null;
  const mime = path.extname(p.sheetPath).toLowerCase() === '.webp' ? 'image/webp' : 'image/png';
  try {
    return `data:${mime};base64,` + fs.readFileSync(p.sheetPath).toString('base64');
  } catch { return null; }
}

module.exports = { petsDirs, scanPets, petData };
