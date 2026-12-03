const fs = require('fs');
const path = require('path');

// ================== 配置项 ==================
const TARGET_DIR = './'; // 你的 HTML 文件所在的目录（当前目录）
// ============================================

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

    if (matchCount > 0) {
        fs.writeFileSync(htmlPath, updatedContent, 'utf8');
        console.log(`💾 文件保存成功！共转换了 ${matchCount} 张图片。`);
    } else {
        console.log(`ℹ️ 没有发现需要转换的本地图片。`);
    }
}

// 递归遍历目录寻找 HTML 文件
function traverseDirectory(dir) {
    const files = fs.readdirSync(dir);
    
    files.forEach(file => {
        const fullPath = path.join(dir, file);
        const stat = fs.statSync(fullPath);
        
        if (stat.isDirectory()) {
            // 如果是文件夹，继续递归（排除 node_modules）
            if (file !== 'node_modules' && !file.startsWith('.')) {
                traverseDirectory(fullPath);
            }
        } else if (stat.isFile() && path.extname(file).toLowerCase() === '.html') {
            // 如果是 HTML 文件，开始处理
            processHtmlFile(fullPath);
        }
    });
}

// 执行主程序
console.log('🚀 开始批量将 HTML 中的本地图片转为 Base64...');
traverseDirectory(TARGET_DIR);
console.log('\n✨ 所有文件处理完毕！');
