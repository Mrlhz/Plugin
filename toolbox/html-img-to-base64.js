const fs = require('fs');
const path = require('path');

// ================== 配置项 ==================
const TARGET_DIR = './'; // 你的 HTML 文件所在的目录（当前目录）
const OUTPUT_MODE = 'new-file'; // 'overwrite' 修改原文件，'new-file' 生成新文件
const OUTPUT_SUFFIX = '.converted'; // OUTPUT_MODE 为 'new-file' 时添加到文件名中的后缀
// ============================================

if (!['overwrite', 'new-file'].includes(OUTPUT_MODE)) {
  throw new Error(`无效的输出模式: ${OUTPUT_MODE}`);
}

// 获取图片对应的 Mime-Type
function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml'
  };
  return mimeTypes[ext] || 'image/jpeg';
}

// 确保内容包含 HTML5 文档结构、字符集和 viewport 声明
function ensureHtml5Document(content) {
  const hasHtml = /<html\b[^>]*>/i.test(content);
  const hasHead = /<head\b[^>]*>/i.test(content);
  const hasBody = /<body\b[^>]*>/i.test(content);

  if (!hasHtml || !hasHead || !hasBody) {
    const bodyContent = content.replace(/^\s*<!doctype\s+html\s*>/i, '').trim();
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body>${bodyContent}</body>
</html>`;
  }

  let document = content;
  if (!/<!doctype\s+html\s*>/i.test(document)) {
    document = `<!DOCTYPE html>\n${document}`;
  }

  const headMatch = /<head\b[^>]*>/i.exec(document);
  const headStart = headMatch.index + headMatch[0].length;
  const headEndMatch = /<\/head\s*>/i.exec(document.slice(headStart));
  const headEnd = headEndMatch ? headStart + headEndMatch.index : document.length;
  const headContent = document.slice(headStart, headEnd);
  const additions = [];

  if (!/<meta\b[^>]*\bcharset\s*=/i.test(headContent)) {
    additions.push('  <meta charset="UTF-8">');
  }
  if (!/<meta\b[^>]*\bname\s*=\s*(?:"viewport"|'viewport'|viewport(?=[\s/>]))/i.test(headContent)) {
    additions.push('  <meta name="viewport" content="width=device-width, initial-scale=1.0">');
  }

  if (additions.length > 0) {
    document = `${document.slice(0, headStart)}\n${additions.join('\n')}\n${document.slice(headStart)}`;
  }
  return document;
}

// 处理单个 HTML 文件
// 代码作用：读取 HTML 文件内容，使用正则表达式匹配 <img> 标签中的 src 属性，检查本地图片是否存在，如果存在则将其转换为 Base64 并替换原来的 src，最后保存修改后的 HTML 文件。
function processHtmlFile(htmlPath) {
  console.log(`\n正在处理文件: ${htmlPath}`);
  let content = fs.readFileSync(htmlPath, 'utf8');

  // 正则表达式：匹配 <img> 标签中的 src 属性
  // 支持单引号、双引号，并捕获 src 内部的路径
  const imgTagRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/g;

  let matchCount = 0;

  // 替换逻辑
  const updatedContent = content.replace(imgTagRegex, (fullTag, srcPath) => {
    // 过滤掉已经是 Base64 的图片或网络绝对路径(http/https)
    if (srcPath.startsWith('data:') || srcPath.startsWith('http://') || srcPath.startsWith('https://')) {
      return fullTag;
    }

    // 计算图片在本地的绝对路径（以当前 HTML 文件所在目录为基准）
    const imgLocalPath = path.resolve(path.dirname(htmlPath), srcPath);

    // 检查本地图片是否存在
    if (fs.existsSync(imgLocalPath)) {
      try {
        // 读取图片并转为 Base64
        const imgBuffer = fs.readFileSync(imgLocalPath);
        const base64Str = imgBuffer.toString('base64');
        const mimeType = getMimeType(imgLocalPath);
        const base64DataUrl = `data:${mimeType};base64,${base64Str}`;

        // 将原标签中的 src 替换为 Base64 Data URL
        // 这里使用 replace 精准替换该标签内的 src 部分，保留其他属性（如 file, class, id 等）
        const newTag = fullTag.replace(`src="${srcPath}"`, `src="${base64DataUrl}"`)
          .replace(`src='${srcPath}'`, `src='${base64DataUrl}'`);

        matchCount++;
        console.log(`  └─ 成功嵌入图片: ${srcPath}`);
        return newTag;
      } catch (err) {
        console.error(`  ❌ 读取图片失败 [${srcPath}]:`, err.message);
        return fullTag;
      }
    } else {
      console.warn(`  ⚠️ 未找到本地图片文件: ${srcPath} (预期路径: ${imgLocalPath})`);
      return fullTag;
    }
  });

  const finalContent = ensureHtml5Document(updatedContent);
  if (finalContent !== content) {
    const outputPath = OUTPUT_MODE === 'new-file'
      ? path.join(path.dirname(htmlPath), `${path.basename(htmlPath, path.extname(htmlPath))}${OUTPUT_SUFFIX}${path.extname(htmlPath)}`)
      : htmlPath;
    fs.writeFileSync(outputPath, finalContent, 'utf8');
    console.log(`💾 文件保存成功: ${outputPath}（共转换了 ${matchCount} 张图片）。`);
  } else {
    console.log(`ℹ️ 文件无需修改（没有需要转换的图片或 HTML5 声明已完整）。`);
  }
}

// 递归遍历目录寻找 HTML 文件
// 代码优化：使用更高效的文件遍历方式，排除路径改成配置项
function traverseDirectory(dir, excludeDirs = ['node_modules', '.git']) {
  const excludeSet = new Set(excludeDirs.map(d => d.toLowerCase()));
  const files = fs.readdirSync(dir);

  files.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      // 如果是文件夹，继续递归（排除 node_modules）
      if (!excludeSet.has(file.toLowerCase()) && !file.startsWith('.')) {
        traverseDirectory(fullPath, excludeDirs);
      }
    } else if (
      stat.isFile() &&
      path.extname(file).toLowerCase() === '.html' &&
      !(OUTPUT_MODE === 'new-file' && file.toLowerCase().endsWith(`${OUTPUT_SUFFIX.toLowerCase()}.html`))
    ) {
      // 如果是 HTML 文件，开始处理
      processHtmlFile(fullPath);
    }
  });
}

// 执行主程序
console.log('🚀 开始批量将 HTML 中的本地图片转为 Base64...');
traverseDirectory(TARGET_DIR);
console.log('\n✨ 所有文件处理完毕！');
