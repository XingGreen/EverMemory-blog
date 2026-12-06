# 免费音乐 API 实现提取（可直接移植）

> 从 EverMemory-blog 提取，去掉了属于该项目的 i18n、Astro 组件与站点配置耦合。
> 项目**没有引入任何音乐库**（无 APlayer / Meting 包 / howler），全部为手写实现，
> 因此下面每一段都可以直接复制到别的项目。

---

## 一、原理总览

整条链路分两层，**关键设计是把第三方请求挡在服务端**：

```
浏览器 ──(1 次)──> 你的后端接口 ──(N+1 次)──> 第三方公共 API
                        │
                        └─ KV / 文件缓存（TTL 10 分钟）
```

### 为什么需要中间层

直接把第三方 API 暴露给浏览器有两个问题：

1. **请求数放大**：一个歌单列表页要先拉列表、再逐条拉详情，N 个歌单 = N+1 次请求。
   访客一多，第三方会限流，甚至把你的站点当成刷接口。
2. **可用性不可控**：公共免费 API 随时会挂，直接连会让页面白屏。

所以后端做三件事：**聚合请求**、**缓存结果**、**失败兜底**。

---

## 二、可用的免费音源

### 2.1 Meting API（最通用）

Meting 是一个把多家音乐平台统一成同一份 JSON 的转接层。请求模板：

```
https://<any-meting-instance>/api?server=:server&type=:type&id=:id
```

| 参数 | 取值 |
| :--- | :--- |
| `server` | `netease`（网易云）、`tencent`（QQ）、`kugou`（酷狗）、`baidu` |
| `type` | `song` 单曲、`playlist` 歌单、`album` 专辑、`search` 搜索、`artist` 艺术家 |
| `id` | 对应资源的 ID，或搜索关键词 |

公开实例（本项目实测写入配置的）：

```js
api: "https://api.i-meto.com/meting/api?server=:server&type=:type&id=:id&r=:r",
fallbackApis: [
  "https://api.injahow.cn/meting/?server=:server&type=:type&id=:id",
  "https://api.moeyao.cn/meting/?server=:server&type=:type&id=:id",
]
```

> `:r` 是随机数，用于绕过缓存。**这些是第三方公共服务，随时可能失效或限流**，
> 生产环境建议自建 Meting 实例，或用下面的直连方案。

### 2.2 网易云直连（免 Meting）

```
https://music.163.com/api/user/playlist/?uid=<用户ID>
https://apis.netstart.cn/music/user/playlist?uid=<用户ID>
```

直连需要伪造 `Referer` 与 `User-Agent`，否则会 403：

```js
const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: "https://music.163.com/",
};
```

---

## 三、后端：聚合 + 缓存接口

下面是可直接移植的完整实现（框架无关，稍作改写即可用于 Express / Next / Hono）。

```ts
const CACHE_TTL_SECONDS = 600;   // 10 分钟
const FETCH_TIMEOUT_MS = 10_000; // 单次回源超时
const DETAIL_CONCURRENCY = 4;    // 详情并发上限

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: "https://music.163.com/",
};

/** 带超时的 JSON 请求；任何失败都返回 null，由调用方决定降级 */
async function fetchJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
```

### 3.1 拉歌单列表（多源回退）

```ts
interface Playlist {
  id: string | number;
  name: string;
  coverImgUrl?: string;
  description?: string;
  creator?: { nickname?: string; userId?: string | number };
  trackCount?: number;
  tracks?: Array<{ id: string | number; name: string; artist: string; album: string }>;
}

/** 按创建者拆分「我创建的」与「我收藏的」 */
function splitByOwner(list: Playlist[], uid: string) {
  const mine: Playlist[] = [];
  const others: Playlist[] = [];
  for (const item of list) {
    const creatorId = item.creator?.userId?.toString();
    (creatorId === uid ? mine : others).push(item);
  }
  return { mine, others };
}

async function fetchPlaylists(uid: string) {
  const sources = [
    `https://apis.netstart.cn/music/user/playlist?uid=${uid}`,
    `https://music.163.com/api/user/playlist/?uid=${uid}`,
    `https://api.i-meto.com/meting/api?server=netease&type=playlist&id=${uid}`,
  ];

  for (const url of sources) {
    const data = (await fetchJson(url)) as any;
    if (!data) continue;

    // 形态 A：{ code: 200, playlist: [...], subscribedPlaylist?: [...] }
    if (!Array.isArray(data) && data.code === 200 && Array.isArray(data.playlist)) {
      if (Array.isArray(data.subscribedPlaylist)) {
        return { my: splitByOwner(data.playlist, uid).mine, subscribed: data.subscribedPlaylist };
      }
      const { mine, others } = splitByOwner(data.playlist, uid);
      return { my: mine, subscribed: others };
    }

    // 形态 B：直接是数组
    if (Array.isArray(data) && data.length > 0 && "name" in data[0]) {
      const { mine, others } = splitByOwner(data, uid);
      return { my: mine, subscribed: others };
    }
  }
  return null;
}
```

> **为什么要多源**：这些公共接口互有缺失（有的不返回 `subscribedPlaylist`，
> 有的字段名不同），逐个尝试、任一成功即用，是这类免费源唯一可靠的用法。

### 3.2 补歌单详情（限并发）

列表接口通常不含曲目，需要逐条补。**必须限并发**，否则 N 个歌单同时打过去会被封。

```ts
async function fetchPlaylistDetail(id: string | number): Promise<Playlist | null> {
  const url = `https://api.i-meto.com/meting/api?server=netease&type=playlist&id=${id}&limit=300`;
  const data = (await fetchJson(url)) as any;
  if (!data) return null;
  if (!Array.isArray(data)) {
    if (data.playlist) return data.playlist;
    if (data.tracks) return data;
    return null;
  }
  if (data.length > 0 && data[0].tracks) return data[0];
  return null;
}

/** 固定 worker 数量的并发池：cursor 自增，天然做到「谁空谁取」 */
async function enrichWithDetails(list: Playlist[]): Promise<Playlist[]> {
  const results: Playlist[] = new Array(list.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < list.length) {
      const index = cursor++;
      const base = list[index];
      const detail = await fetchPlaylistDetail(base.id);
      results[index] = detail
        ? {
            ...base,
            ...detail,
            trackCount: base.trackCount || detail.trackCount || detail.tracks?.length || 0,
          }
        : base;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(DETAIL_CONCURRENCY, list.length) }, worker),
  );
  return results;
}
```

### 3.3 主流程（缓存 → 回源 → 过期兜底）

```ts
// getStore() 换成你项目里的 KV（Redis / Cloudflare KV / 本地文件都行）
// 接口只需三个方法：get(key) / set(key, value, ttlSeconds)

export async function handleMusicPlaylists(uid: string) {
  if (!uid) return { success: false, message: "未配置用户 ID" };

  const key = `music:playlists:${uid}`;

  /* 1. 命中缓存直接返回，不碰第三方 */
  let cached: { data: any; savedAt: number } | null = null;
  try {
    cached = await store.get(key);
  } catch {
    cached = null;
  }
  if (cached && Date.now() - cached.savedAt < CACHE_TTL_SECONDS * 1000) {
    return { success: true, ...cached.data, updatedAt: cached.savedAt, cached: true };
  }

  /* 2. 回源 */
  const raw = await fetchPlaylists(uid);
  if (!raw) {
    /* 有旧缓存就继续用，标记 stale，页面不至于白屏 */
    if (cached) {
      return { success: true, ...cached.data, updatedAt: cached.savedAt, cached: true, stale: true };
    }
    return { success: false, message: "歌单数据获取失败" };
  }

  const [my, subscribed] = await Promise.all([
    raw.my.length > 0 ? enrichWithDetails(raw.my) : Promise.resolve([]),
    raw.subscribed.length > 0 ? enrichWithDetails(raw.subscribed) : Promise.resolve([]),
  ]);

  const record = { data: { my, subscribed }, savedAt: Date.now() };
  try {
    // TTL 给 6 倍：让数据在过期后还能作为 stale 兜底活一段时间
    await store.set(key, record, CACHE_TTL_SECONDS * 6);
  } catch (e) {
    // 缓存写失败不影响本次返回
    console.warn("[Music API] 写入缓存失败:", e);
  }

  return { success: true, my, subscribed, updatedAt: record.savedAt, cached: false };
}
```

**这套流程把源站压力从「访客数 × 歌单数」降到「每 10 分钟一轮」。**

---

## 四、前端：播放器内核

播放器不依赖任何库，用一个隐藏的 `<audio>` 元素 + 事件总线。

### 4.1 单例与状态

```js
(function () {
  if (window.__musicPlayer) return;   // Swup / SPA 重复注入时的单例守卫

  const audio = document.createElement("audio");
  audio.crossOrigin = "anonymous";
  audio.style.display = "none";
  document.body.appendChild(audio);

  const state = {
    playlist: [],
    currentIndex: 0,
    isPlaying: false,
    playMode: 0,              // 0 列表循环 1 单曲 2 随机
    volume: parseFloat(localStorage.getItem("music-volume") ?? "0.7"),
    lyrics: [],
    currentLrcIndex: -1,
    initialized: false,
  };

  function emit(name, detail = {}) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
```

### 4.2 关键坑：loadVersion 丢弃过期 play()

快速切歌时，前一首的 `audio.play()` Promise 可能在后一首加载后才 resolve，
把 `isPlaying` 状态改错。用一个自增版本号丢弃过期结果：

```js
let loadVersion = 0;

function loadTrack(index, autoPlay) {
  if (index < 0 || index >= state.playlist.length) return;
  state.currentIndex = index;
  const track = state.playlist[index];
  const ver = ++loadVersion;

  audio.src = track.url;
  emit("fm:track", { index, track, autoPlay: !!autoPlay });

  if (autoPlay) {
    audio.play()
      .then(() => {
        if (ver !== loadVersion) return;   // 已被新加载取代，丢弃
        state.isPlaying = true;
        emit("fm:play-state", { isPlaying: true });
      })
      .catch((e) => {
        if (ver !== loadVersion) return;
        if (e.name === "AbortError") return;  // 被新加载打断，属正常
        console.warn("Autoplay blocked:", e);
      });
  } else {
    state.isPlaying = false;
    emit("fm:play-state", { isPlaying: false });
  }
}
```

### 4.3 LRC 歌词解析

```js
function parseLRC(lrc) {
  if (!lrc) return [];
  const timeReg = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/g;
  const result = [];

  for (const line of lrc.split("\n")) {
    const matches = Array.from(line.matchAll(timeReg));
    if (matches.length === 0) continue;

    const text = line.replace(timeReg, "").trim();
    if (!text) continue;

    for (const m of matches) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      // 毫秒位可能是 2 位（百分秒）或 3 位（毫秒），要分开换算
      const frac = parseInt(m[3], 10) / (m[3].length === 3 ? 1000 : 100);
      result.push({ time: min * 60 + sec + frac, text });
    }
  }
  return result.sort((a, b) => a.time - b.time);
}
```

> 一行可能有多个时间标签（`[00:12.00][01:30.00]歌词`），所以要遍历 `matches`，
> 不能只取第一个。

### 4.4 歌词自动滚动

```js
audio.addEventListener("timeupdate", () => {
  if (isNaN(audio.duration)) return;

  const ct = audio.currentTime;
  emit("fm:time", {
    currentTime: ct,
    duration: audio.duration,
    progress: (ct / audio.duration) * 100,
  });

  if (state.lyrics.length === 0) return;

  // 找「最后一个 time <= 当前时间」的那一行
  let idx = -1;
  for (let i = 0; i < state.lyrics.length; i++) {
    if (ct >= state.lyrics[i].time) idx = i;
    else break;
  }
  if (idx !== state.currentLrcIndex) {
    state.currentLrcIndex = idx;
    emit("fm:lrc-index", { index: idx });
  }
});

audio.addEventListener("ended", () => playNext(true));
```

### 4.5 播放模式

```js
function playNext(auto) {
  // 单曲循环：不换曲，直接重播
  if (state.playMode === 1 && auto) {
    audio.currentTime = 0;
    audio.play();
    return;
  }
  const nextIndex = state.playMode === 2
    ? Math.floor(Math.random() * state.playlist.length)
    : (state.currentIndex + 1) % state.playlist.length;
  loadTrack(nextIndex, true);
}

function playPrev() {
  const prevIndex = state.playMode === 2
    ? Math.floor(Math.random() * state.playlist.length)
    : (state.currentIndex - 1 + state.playlist.length) % state.playlist.length;
  loadTrack(prevIndex, true);
}
```

### 4.6 从 Meting 载入播放列表

```js
async function fetchMetingData() {
  const apis = [config.meting.api, ...(config.meting.fallbackApis || [])];

  for (const baseApi of apis) {
    if (!baseApi) continue;
    try {
      const fetchUrl = baseApi
        .replace(":server", config.meting.server)
        .replace(":type", config.meting.type)
        .replace(":id", config.meting.id)
        .replace(":r", Math.random());          // 绕过代理缓存

      const res = await fetch(fetchUrl);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();

      if (Array.isArray(data) && data.length > 0) {
        state.playlist = data.map((item) => ({
          name: item.title || item.name || "Unknown",
          artist: item.author || item.artist || "Unknown",
          url: item.url,
          pic: item.pic || item.cover || "",
          lrc: item.lrc,
        }));
        return;
      }
    } catch (e) {
      console.warn("Meting API failed:", baseApi, e);
    }
  }
  throw new Error("All Meting APIs failed");
}
```

**Meting 返回的字段名不统一**（`title`/`name`、`author`/`artist`、`pic`/`cover`），
必须两种都读，否则换个源就取不到歌名。

### 4.7 对外 API（供 UI 调用）

```js
window.__musicPlayer = {
  init,
  getState: () => ({
    playlist: state.playlist,
    currentIndex: state.currentIndex,
    track: state.playlist[state.currentIndex] || null,
    isPlaying: state.isPlaying,
    playMode: state.playMode,
    volume: state.volume,
    currentTime: audio.currentTime,
    duration: audio.duration || 0,
    progress: audio.duration ? (audio.currentTime / audio.duration) * 100 : 0,
    lyrics: state.lyrics,
    currentLrcIndex: state.currentLrcIndex,
  }),
  togglePlay() {
    if (audio.paused) audio.play().then(() => { state.isPlaying = true; emit("fm:play-state", { isPlaying: true }); });
    else { audio.pause(); state.isPlaying = false; emit("fm:play-state", { isPlaying: false }); }
  },
  playNext: () => playNext(false),
  playPrev,
  cyclePlayMode() { state.playMode = (state.playMode + 1) % 3; emit("fm:mode", { playMode: state.playMode }); },
  setVolume(val) {
    val = Math.max(0, Math.min(1, val));
    state.volume = val;
    audio.volume = val;
    localStorage.setItem("music-volume", String(val));
    emit("fm:volume", { volume: val });
  },
  seek(percent) {
    if (audio.duration) audio.currentTime = Math.max(0, Math.min(1, percent)) * audio.duration;
  },
  playTrackByIndex(index) {
    if (index === state.currentIndex && !audio.paused) this.togglePlay();
    else loadTrack(index, true);
  },
};
```

---

## 五、移植清单

### 必做

1. **自建或选定 Meting 实例** —— 公开免费实例随时失效，生产环境不要直接依赖。
2. **实现 KV 抽象** —— 只需 `get` / `set(key, value, ttlSeconds)` 三个方法。
   Cloudflare 用 KV，Vercel 用 Upstash Redis，单机直接用文件。
3. **把第三方请求放服务端** —— 浏览器只打你自己的接口，否则请求数会放大 N 倍。
4. **详情补全必须限并发** —— 示例用 4，超过容易触发第三方限流。

### 容易踩的坑

| 坑 | 表现 | 解法 |
| :--- | :--- | :--- |
| 快速切歌状态错乱 | 明明暂停了却显示播放中 | `loadVersion` 版本号丢弃过期 Promise |
| Meting 字段名不统一 | 歌名显示 Unknown | `item.title \|\| item.name` 双读 |
| 网易云直连 403 | 请求失败 | 伪造 `Referer` + `User-Agent` |
| 一行多个时间标签 | 歌词只显示最后一句 | 遍历所有 `matchAll` 结果 |
| LRC 毫秒位 2 位/3 位混用 | 歌词整体偏移 | 按位数分别除以 100 / 1000 |
| 第三方挂了页面白屏 | 空列表 | 过期缓存 + `stale` 标记兜底 |
| SPA 重复注入 | 多个 audio 同时响 | `window.__musicPlayer` 单例守卫 |

### 可选增强

- **封面图**：Meting 的 `pic` 字段直接可用，可再套一层自己的图片代理避免防盗链。
- **歌词来源**：`lrc` 字段可能是 URL 也可能是歌词正文，用下面的判据区分：

```js
const isLrcUrl = /^(https?:)?\/\//.test(lrc)
  || lrc.startsWith("/")
  || /\.(lrc|txt)(\?|#|$)/i.test(lrc);
```

- **音量持久化**：写 `localStorage`，刷新后恢复。

---

## 六、本项目里的文件位置

| 文件 | 作用 |
| :--- | :--- |
| `src/pages/api/music/playlists.ts` | 后端聚合 + KV 缓存接口（第三节全文） |
| `src/components/features/MusicManager.astro` | 播放器内核（第四节全文） |
| `src/config/musicConfig.ts` | 配置：模式、Meting 源、本地歌单 |
| `src/types/musicConfig.ts` | 配置类型定义 |
| `src/pages/music/index.astro` | 歌单展示页，调用上述接口 |

### 两种模式的选择

```ts
mode: "meting"   // 走第三方 API，无需自己托管音频文件
mode: "local"    // 自有 mp3 + 封面 + lrc，完全可控，但要有存储与版权
```

`local` 模式下每条记录形如：

```ts
{
  name: "歌名",
  artist: "艺术家",
  url: "/assets/music/song.mp3",   // 相对 public 目录
  cover: "/assets/music/cover.webp",
  lrc: "",                          // 可为 URL 或歌词正文
}
```

---

## 七、法律与可用性提醒

- **版权**：歌词、音频的版权归属各平台，第三方 API 只是转接。公开站点大规模使用
  有风险，个人站点风险较低但不为零。`local` 模式同样需要你自行确认授权。
- **可用性**：上面列出的公共实例都是**非官方、无 SLA** 的服务，随时可能下线。
  这是「免费音乐 API」的固有代价，不是实现问题。
- **不要写进生产前端的密钥**：若你自建 Meting 需要 token，只放服务端环境变量。
