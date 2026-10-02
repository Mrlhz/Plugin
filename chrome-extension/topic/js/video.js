import { setupOffscreenDocument, pathParse, sleep, safeFileName, slug, parseQuery } from '../js/utils.js'
import { pathExists, notice } from '../js/pathExists.js'
import { AsyncQueue } from '../downloads/AsyncQueue.js';
import { createDownloadTask } from '../downloads/createDownloadTask.js';

export const videoDownloadQueue = new AsyncQueue({ concurrency: 2 });

function getVideoInfo() {
  const author = document.querySelector("#videodetails-content span.title-yakov span.title")?.innerText.trim() || 'unknown';
  const video = document.querySelector('#player_one_html5_api source');
  const title = document.querySelector('.login_register_header').innerText?.trim();
  const params = new URLSearchParams(window.location.search);
  return {
    author,
    videoUrl: video ? video.src : null,
    title: title || document.title,
    viewkey: params.get('viewkey') || '',
  }
}

export function getVideoSource(tab) {
  return chrome.scripting.executeScript({ target: { tabId: tab.id }, func: getVideoInfo })
    .then((results) => {
      return results;
    });
}
export async function downloadVideo(info = {}) {
  const { videoUrl, title, viewkey, author } = info;
  if (!videoUrl) {
    console.log('No video URL provided.');
    return;
  }
  const options = {
    url: videoUrl,
    // filename: `videos/${viewkey}_${safeFileName(title)}.mp4`,
    filename: `videos/${safeFileName(author)}_${viewkey}_${safeFileName(title)}.mp4`,
    saveAs: false
  };

  const [video] = await pathExists([{ ...options }]);
  if (!video) {
    console.log('Path does not exist or could not be created.');
    return;
  }

  // await chrome.downloads.download(options);
  videoDownloadQueue.push(createDownloadTask(options)).then(() => {
    console.log(`Download completed: ${options.filename}`);
  }).catch((error) => {
    console.log(`Download failed: ${options.filename}`, error);
  });
}

export async function downloadVideos(tabs = []) {
  if (!Array.isArray(tabs) || tabs.length === 0) {
    console.log('No tabs provided for video download.');
    return;
  }
  for (const tab of tabs) {
    const [{ result }] = await getVideoSource(tab);
    console.log('视频信息：', result);
    await downloadVideo(result);
    // await sleep(2000); // 等待2秒，避免下载请求过于频繁
  }
}



export async function downloadVideo2(videoUrl, title) {
  const response = await fetch(videoUrl);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);

  chrome.downloads.download({
    url: url,
    filename: `${title}.mp4`,
    saveAs: true
  }, (downloadId) => {
    console.log('Download started with ID:', downloadId);
    // Revoke the object URL after a short delay to ensure the download has started
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 10000);
  });
}


let creating = null

export async function ensureOffscreenDocument() {
  // check if offscreen document already exists
  const docs = await chrome.offscreen.hasDocument();
  if (docs) {
    return;
  }

  // create offscreen document
  if (creating) {
    await creating;
  } else {
    creating = chrome.offscreen.createDocument({
      url: '../offscreen.html',
      reasons: [chrome.offscreen.Reason.VIDEO_PROCESSING],
      justification: 'Process video data in the background',
    });
    await creating;
    creating = null;
  }
}

export async function processVideoInOffscreen(tab) {
  await ensureOffscreenDocument();

  const results = await getVideoSource(tab);
  const videoSrc = results[0].result;

  if (videoSrc) {
    // Send message to offscreen document to process the video
    chrome.runtime.sendMessage({
      type: 'PROCESS_VIDEO',
      videoUrl: videoSrc,
      tabId: tab.id
    });
  } else {
    console.log('No video found on the page.');
  }
}